import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { randomBytes } from 'crypto';
import { and, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import { AuthService } from '../auth/auth.service';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/jwt.guard';
import { Db, InjectDb } from '../db/db.module';
import { beneficiaries, payments, Transfer, transfers, users, walletEntries } from '../db/schema';
import { PaymentsService, publicPayment } from '../payments/payments.service';
import { corridorFor, countryFromPhone, MONTHLY_LIMIT_CENTS, QuoteService, toEuroCents } from '../rates/rates.module';
import { ConfirmTransferDto, CreateTransferDto } from './dto';

function newReference() {
  const d = new Date();
  const ymd = `${d.getUTCFullYear() % 100}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rnd = Array.from(randomBytes(6), (b) => alphabet[b % alphabet.length]).join('');
  return `KF-${ymd}-${rnd}`;
}

export function publicTransfer(t: Transfer) {
  return {
    ...t,
    sendAmount: t.sendCents / 100,
    fee: t.feeCents / 100,
    total: t.totalCents / 100,
    rate: Number(t.rate),
    receiveAmount: Number(t.receiveAmount),
    commission: t.commissionCents / 100,
    processingFee: t.processingCents / 100,
  };
}

@Controller('transfers')
@UseGuards(JwtAuthGuard)
export class TransfersController {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly paymentsService: PaymentsService,
    private readonly auth: AuthService,
    private readonly quotes: QuoteService,
  ) {}

  private async owned(userId: string, id: string) {
    const [t] = await this.db
      .select()
      .from(transfers)
      .where(and(eq(transfers.id, id), eq(transfers.userId, userId)));
    if (!t) throw new NotFoundException('Transfert introuvable');
    return t;
  }

  @Get()
  async list(
    @CurrentUser() u: AuthUser,
    @Query('limit') limitQ?: string,
    @Query('before') before?: string,
    @Query('status') status?: string,
    @Query('days') days?: string,
    @Query('country') country?: string,
    @Query('beneficiaryId') beneficiaryId?: string,
  ) {
    const limit = Math.min(Math.max(Number(limitQ) || 20, 1), 100);
    const conds = [eq(transfers.userId, u.sub)];
    const d = Number(days);
    if (d > 0 && d <= 3660) conds.push(gte(transfers.createdAt, new Date(Date.now() - d * 86_400_000)));
    if (country && /^[A-Z]{2}$/.test(country)) conds.push(sql`${transfers.beneficiarySnapshot}->>'country' = ${country}`);
    if (beneficiaryId) conds.push(eq(transfers.beneficiaryId, beneficiaryId));
    if (before) conds.push(lt(transfers.createdAt, new Date(before)));
    if (status === 'IN_PROGRESS') conds.push(inArray(transfers.status, ['AWAITING_PAYMENT', 'PAID', 'PAYOUT_PENDING']));
    else if (status === 'DELIVERED') conds.push(eq(transfers.status, 'DELIVERED'));
    else if (status === 'FAILED') conds.push(inArray(transfers.status, ['FAILED', 'CANCELLED']));
    const rows = await this.db
      .select()
      .from(transfers)
      .where(and(...conds))
      .orderBy(desc(transfers.createdAt))
      .limit(limit);
    return rows.map(publicTransfer);
  }

  @Get(':id')
  async get(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    let t = await this.owned(u.sub, id);
    if (['AWAITING_PAYMENT', 'PAYOUT_PENDING'].includes(t.status) && (await this.paymentsService.reconcileTransfer(t.id))) {
      t = await this.owned(u.sub, id);
    }
    const pays = await this.db
      .select()
      .from(payments)
      .where(eq(payments.transferId, t.id))
      .orderBy(desc(payments.createdAt));
    return {
      ...publicTransfer(t),
      lastPayment: pays.find((p) => p.kind === 'TRANSFER') ? publicPayment(pays.find((p) => p.kind === 'TRANSFER')!) : null,
    };
  }

  /** Étape « Résumé » : crée le transfert avec le devis figé. */
  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async create(@CurrentUser() u: AuthUser, @Body() dto: CreateTransferDto) {
    const [user] = await this.db.select().from(users).where(eq(users.id, u.sub));
    if (process.env.REQUIRE_KYC === 'true' && user.kycStatus !== 'VERIFIED') {
      throw new ForbiddenException('Vérifiez votre identité avant votre premier envoi');
    }
    const [b] = await this.db
      .select()
      .from(beneficiaries)
      .where(and(eq(beneficiaries.id, dto.beneficiaryId), eq(beneficiaries.userId, u.sub), isNull(beneficiaries.deletedAt)));
    if (!b) throw new NotFoundException('Bénéficiaire introuvable');
    const corridor = corridorFor(b.country);
    if (!corridor) throw new BadRequestException('Pays de destination non desservi');

    const funding = dto.fundingMethod ?? 'MOBILE_MONEY';
    const payerCountry = funding === 'MOBILE_MONEY' ? countryFromPhone(dto.payerPhone) ?? user.country : user.country;
    const q = await this.quotes.quoteCents(toEuroCents(dto.sendAmount), corridor.currency, funding, payerCountry);

    // Plafond glissant sur 30 jours
    const [{ sent }] = await this.db
      .select({ sent: sql<string>`coalesce(sum(${transfers.sendCents}), 0)` })
      .from(transfers)
      .where(
        and(
          eq(transfers.userId, u.sub),
          inArray(transfers.status, ['PAID', 'PAYOUT_PENDING', 'DELIVERED']),
          gte(transfers.createdAt, new Date(Date.now() - 30 * 24 * 3600 * 1000)),
        ),
      );
    if (Number(sent) + q.sendCents > MONTHLY_LIMIT_CENTS) {
      throw new BadRequestException(`Plafond de ${MONTHLY_LIMIT_CENTS / 100} € sur 30 jours atteint`);
    }

    const { id, userId, deletedAt, createdAt, favorite, ...snapshot } = b;
    const [t] = await this.db
      .insert(transfers)
      .values({
        reference: newReference(),
        userId: u.sub,
        beneficiaryId: b.id,
        beneficiarySnapshot: snapshot,
        sendCents: q.sendCents,
        feeCents: q.feeCents,
        commissionCents: q.commissionCents,
        processingCents: q.processingCents,
        totalCents: q.totalCents,
        fundingMethod: dto.fundingMethod ?? null,
        rate: String(q.rate),
        receiveAmount: String(q.receiveAmount),
        receiveCurrency: q.receiveCurrency,
      })
      .returning();
    return publicTransfer(t);
  }

  /** Écran 11 « Confirmation sécurisée » : PIN puis paiement. */
  @Post(':id/confirm')
  @HttpCode(200)
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  async confirm(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: ConfirmTransferDto) {
    const t = await this.owned(u.sub, id);
    if (t.status !== 'AWAITING_PAYMENT') throw new BadRequestException('Ce transfert a déjà été traité');
    if (Date.now() - t.createdAt.getTime() > 30 * 60 * 1000) {
      throw new BadRequestException('Ce devis a expiré, recommencez l’envoi');
    }
    await this.auth.verifyPin(u.sub, dto.pin);
    // Les frais ont été calculés pour un moyen de paiement : on n'en change pas après coup.
    if (t.fundingMethod && t.fundingMethod !== dto.fundingMethod) {
      throw new BadRequestException('Le moyen de paiement a changé : recommencez l’envoi pour recalculer les frais');
    }

    if (dto.fundingMethod === 'WALLET') {
      let debited = false;
      await this.db.transaction(async (tx) => {
        await this.paymentsService.lockUser(tx, u.sub);
        const [fresh] = await tx.select().from(transfers).where(eq(transfers.id, t.id)).for('update');
        if (fresh.status !== 'AWAITING_PAYMENT') return;
        const balance = await this.paymentsService.balanceCents(u.sub, tx);
        if (balance < t.totalCents) throw new BadRequestException('Solde du wallet insuffisant');
        await tx
          .insert(walletEntries)
          .values({ userId: u.sub, amountCents: -t.totalCents, type: 'TRANSFER_DEBIT', sourceId: t.id });
        await tx
          .update(transfers)
          .set({ status: 'PAID', paidAt: new Date(), fundingMethod: 'WALLET' })
          .where(eq(transfers.id, t.id));
        debited = true;
      });
      if (debited) await this.paymentsService.startPayout(t.id);
      return { transfer: publicTransfer(await this.owned(u.sub, id)), payment: null };
    }

    const payment = await this.paymentsService.startCollection({
      userId: u.sub,
      kind: 'TRANSFER',
      transferId: t.id,
      amountCents: t.totalCents,
      method: dto.fundingMethod,
      phone: dto.payerPhone,
      operator: dto.payerOperator,
      description: `KASHFLOW ${t.reference}`,
    });
    return { transfer: publicTransfer(await this.owned(u.sub, id)), payment: publicPayment(payment) };
  }

  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const [t] = await this.db
      .update(transfers)
      .set({ status: 'CANCELLED' })
      .where(and(eq(transfers.id, id), eq(transfers.userId, u.sub), eq(transfers.status, 'AWAITING_PAYMENT')))
      .returning();
    if (!t) throw new BadRequestException('Ce transfert ne peut plus être annulé');
    return publicTransfer(t);
  }
}
