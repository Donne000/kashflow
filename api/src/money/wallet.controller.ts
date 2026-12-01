import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { desc, eq } from 'drizzle-orm';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/jwt.guard';
import { Db, InjectDb } from '../db/db.module';
import { walletEntries } from '../db/schema';
import { PaymentsService, publicPayment } from '../payments/payments.service';
import { countryFromPhone, MAX_CENTS, MIN_CENTS, processingCents, toEuroCents } from '../rates/rates.module';
import { users } from '../db/schema';
import { BadRequestException } from '@nestjs/common';
import { TopupDto } from './dto';

@Controller()
@UseGuards(JwtAuthGuard)
export class WalletController {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly paymentsService: PaymentsService,
  ) {}

  @Get('wallet')
  async wallet(@CurrentUser() u: AuthUser) {
    // Avant d'afficher le solde, on vérifie auprès du prestataire les dépôts encore en attente.
    await Promise.race([
      this.paymentsService.reconcileRecent(u.sub).catch(() => false),
      new Promise((r) => setTimeout(r, 6_000)),
    ]);
    const pending = await this.paymentsService.pendingTopups(u.sub);
    const balanceCents = await this.paymentsService.balanceCents(u.sub);
    const entries = await this.db
      .select()
      .from(walletEntries)
      .where(eq(walletEntries.userId, u.sub))
      .orderBy(desc(walletEntries.createdAt))
      .limit(50);
    return {
      balance: balanceCents / 100,
      currency: 'EUR',
      entries: entries.map((e) => ({ ...e, amount: e.amountCents / 100 })),
      pending: pending.map((p) => ({ id: p.id, amount: (p.creditCents ?? 0) / 100, method: p.method, createdAt: p.createdAt })),
    };
  }

  @Post('wallet/topup')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async topup(@CurrentUser() u: AuthUser, @Body() dto: TopupDto) {
    const cents = toEuroCents(dto.amount);
    if (cents < MIN_CENTS || cents > MAX_CENTS) {
      throw new BadRequestException(`Montant entre ${MIN_CENTS / 100} € et ${MAX_CENTS / 100} €`);
    }
    // Le client paie la recharge + les frais du moyen de paiement ; le wallet est crédité du montant demandé.
    const [user] = await this.db.select().from(users).where(eq(users.id, u.sub));
    const payerCountry = dto.method === 'MOBILE_MONEY' ? countryFromPhone(dto.phone) : user?.country;
    const fee = processingCents(cents, dto.method, payerCountry);
    const p = await this.paymentsService.startCollection({
      userId: u.sub,
      kind: 'WALLET_TOPUP',
      amountCents: cents + fee,
      creditCents: cents,
      method: dto.method,
      phone: dto.phone,
      operator: dto.operator,
      description: 'Recharge wallet KASHFLOW',
    });
    return publicPayment(p);
  }

  /** Frais d'une recharge avant paiement. */
  @Get('wallet/topup-quote')
  async topupQuote(@CurrentUser() u: AuthUser, @Query('amount') amount: string, @Query('method') method = 'MOBILE_MONEY', @Query('phone') phone?: string) {
    const cents = toEuroCents(Number(amount));
    const m = method === 'CARD' ? 'CARD' : 'MOBILE_MONEY';
    const [user] = await this.db.select().from(users).where(eq(users.id, u.sub));
    const fee = processingCents(cents, m, m === 'MOBILE_MONEY' ? countryFromPhone(phone) ?? user?.country : user?.country);
    return { amount: cents / 100, fee: fee / 100, total: (cents + fee) / 100 };
  }

  @Get('payments/:id')
  payment(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.paymentsService.getPaymentForUser(id, u.sub);
  }
}
