import {
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { and, desc, eq, gte, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/jwt.guard';
import { toPublicUser } from '../auth/auth.service';
import { Db, InjectDb } from '../db/db.module';
import { kycSubmissions, paymentRequests, supportMessages, transfers, users, walletEntries, withdrawals } from '../db/schema';
import { publicTransfer } from '../money/transfers.controller';
import { MoneyModule } from '../money/money.module';
import { NotificationsService } from '../notifications/notifications.module';
import { eurCentsToXof, SettingsService } from '../rates/rates.module';
import { PaymentsService } from '../payments/payments.service';

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@InjectDb() private readonly db: Db) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    // Il faut une session admin (mot de passe + code e-mail) ET un compte toujours administrateur.
    if (!req.user?.adm) throw new ForbiddenException('Accès réservé aux administrateurs');
    const [u] = await this.db.select({ isAdmin: users.isAdmin }).from(users).where(eq(users.id, req.user?.sub));
    if (!u?.isAdmin) throw new ForbiddenException('Accès réservé aux administrateurs');
    return true;
  }
}

const kycListColumns = {
  id: kycSubmissions.id,
  userId: kycSubmissions.userId,
  legalLastName: kycSubmissions.legalLastName,
  firstNames: kycSubmissions.firstNames,
  birthDate: kycSubmissions.birthDate,
  nationality: kycSubmissions.nationality,
  city: kycSubmissions.city,
  docType: kycSubmissions.docType,
  status: kycSubmissions.status,
  rejectReason: kycSubmissions.rejectReason,
  createdAt: kycSubmissions.createdAt,
  reviewedAt: kycSubmissions.reviewedAt,
  email: users.email,
  phone: users.phone,
};

/** Page « 06 — Admin Dashboard » : pilotage, vérifications d'identité, versements manuels. */
@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminController {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly payments: PaymentsService,
    private readonly notifier: NotificationsService,
    private readonly settingsService: SettingsService,
  ) {}

  // ---------- Commission et gains ----------

  @Get('settings')
  getSettings() {
    return this.settingsService.fees();
  }

  @Put('settings')
  async putSettings(
    @Body() body: { commissionPct?: number; commissionMinCents?: number; europePct?: number; europeEnabled?: boolean },
  ) {
    const cur = await this.settingsService.fees();
    const pct = Number(body?.commissionPct);
    const min = Number(body?.commissionMinCents);
    const europe = body?.europePct == null ? cur.europePct : Number(body.europePct);
    const europeEnabled = typeof body?.europeEnabled === 'boolean' ? body.europeEnabled : cur.europeEnabled;
    if (!Number.isFinite(pct) || pct < 0 || pct > 15) throw new BadRequestException('Commission entre 0 et 15 %');
    if (!Number.isFinite(europe) || europe < 0 || europe > 15) throw new BadRequestException('Commission Europe entre 0 et 15 %');
    if (!Number.isInteger(min) || min < 0 || min > 2000) throw new BadRequestException('Minimum entre 0 et 20 €');
    return this.settingsService.setFees({ commissionPct: pct, commissionMinCents: min, europePct: europe, europeEnabled });
  }

  /** Ce que KASHFLOW a gagné (commissions des transferts payés), par période. */
  @Get('earnings')
  async earnings() {
    const done = ['PAID', 'PAYOUT_PENDING', 'DELIVERED'] as const;
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(startOfDay.getFullYear(), startOfDay.getMonth(), 1);
    const sum = (since?: Date) =>
      this.db
        .select({
          n: sql<number>`count(*)::int`,
          commission: sql<number>`coalesce(sum(${transfers.commissionCents}),0)::int`,
          volume: sql<number>`coalesce(sum(${transfers.sendCents}),0)::int`,
        })
        .from(transfers)
        .where(since ? and(inArray(transfers.status, [...done]), gte(transfers.paidAt, since)) : inArray(transfers.status, [...done]));
    const sales = (since?: Date) =>
      this.db
        .select({
          n: sql<number>`count(*)::int`,
          commission: sql<number>`coalesce(sum(${paymentRequests.commissionCents}),0)::int`,
          volume: sql<number>`coalesce(sum(${paymentRequests.amountCents}),0)::int`,
        })
        .from(paymentRequests)
        .where(since ? and(eq(paymentRequests.status, 'PAID'), gte(paymentRequests.paidAt, since)) : eq(paymentRequests.status, 'PAID'));
    const [[sToday], [sMonth], [sAll], [owedW]] = await Promise.all([
      sales(startOfDay),
      sales(startOfMonth),
      sales(),
      this.db
        .select({ n: sql<number>`count(*)::int`, amount: sql<number>`coalesce(sum(${withdrawals.amountCents}),0)::int` })
        .from(withdrawals)
        .where(eq(withdrawals.status, 'PENDING')),
    ]);
    const [[today], [month], [all], [toPay]] = await Promise.all([
      sum(startOfDay),
      sum(startOfMonth),
      sum(),
      this.db
        .select({ n: sql<number>`count(*)::int`, volume: sql<number>`coalesce(sum(${transfers.sendCents}),0)::int` })
        .from(transfers)
        .where(eq(transfers.status, 'PAID')),
    ]);
    const f = (r: { n: number; commission: number; volume: number }, s: { n: number; commission: number; volume: number }) => ({
      transfers: r.n,
      sales: s.n,
      commission: (r.commission + s.commission) / 100,
      transferCommission: r.commission / 100,
      salesCommission: s.commission / 100,
      volume: (r.volume + s.volume) / 100,
    });
    const [[balances]] = await Promise.all([
      this.db.select({ total: sql<number>`coalesce(sum(${walletEntries.amountCents}),0)::int` }).from(walletEntries),
    ]);
    return {
      today: f(today, sToday),
      month: f(month, sMonth),
      allTime: f(all, sAll),
      // Argent des clients (soldes KASHFLOW + retraits à verser) : à ne pas retirer.
      clientBalances: balances.total / 100,
      owedWithdrawals: { count: owedW.n, amount: owedW.amount / 100 },
      // Argent encore dû aux bénéficiaires (versements manuels à faire) : à ne pas retirer.
      owedToBeneficiaries: { transfers: toPay.n, amount: toPay.volume / 100 },
      settings: await this.settingsService.fees(),
    };
  }

  @Get('stats')
  async stats() {
    const since30 = new Date(Date.now() - 30 * 24 * 3600 * 1000);
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const done = ['PAID', 'PAYOUT_PENDING', 'DELIVERED'] as const;
    const [[u], [k], [m], [d], [q], byStatus, daily] = await Promise.all([
      this.db.select({ n: sql<number>`count(*)::int` }).from(users),
      this.db.select({ n: sql<number>`count(*)::int` }).from(users).where(eq(users.kycStatus, 'PENDING')),
      this.db
        .select({
          n: sql<number>`count(*)::int`,
          volume: sql<number>`coalesce(sum(${transfers.sendCents}),0)::int`,
          fees: sql<number>`coalesce(sum(${transfers.commissionCents}),0)::int`,
        })
        .from(transfers)
        .where(and(inArray(transfers.status, [...done]), gte(transfers.createdAt, since30))),
      this.db
        .select({ n: sql<number>`count(*)::int`, volume: sql<number>`coalesce(sum(${transfers.sendCents}),0)::int` })
        .from(transfers)
        .where(and(inArray(transfers.status, [...done]), gte(transfers.createdAt, startOfDay))),
      this.db.select({ n: sql<number>`count(*)::int` }).from(transfers).where(eq(transfers.status, 'PAID')),
      this.db
        .select({ status: transfers.status, n: sql<number>`count(*)::int` })
        .from(transfers)
        .where(gte(transfers.createdAt, since30))
        .groupBy(transfers.status),
      this.db
        .select({
          day: sql<string>`to_char(date_trunc('day', ${transfers.createdAt}), 'YYYY-MM-DD')`,
          volume: sql<number>`coalesce(sum(${transfers.sendCents}),0)::int`,
          n: sql<number>`count(*)::int`,
        })
        .from(transfers)
        .where(and(inArray(transfers.status, [...done]), gte(transfers.createdAt, since30)))
        .groupBy(sql`1`)
        .orderBy(sql`1`),
    ]);
    const [wp] = await this.db.select({ n: sql<number>`count(*)::int` }).from(withdrawals).where(eq(withdrawals.status, 'PENDING'));
    const [su] = await this.db
      .select({ n: sql<number>`count(distinct ${supportMessages.userId})::int` })
      .from(supportMessages)
      .where(and(eq(supportMessages.fromAdmin, false), isNull(supportMessages.readAt)));
    return {
      users: u.n,
      kycPending: k.n,
      toPayout: q.n,
      withdrawalsPending: wp.n,
      supportUnread: su.n,
      last30: { transfers: m.n, volume: m.volume / 100, fees: m.fees / 100 },
      today: { transfers: d.n, volume: d.volume / 100 },
      byStatus,
      daily: daily.map((r) => ({ day: r.day, volume: r.volume / 100, transfers: r.n })),
    };
  }

  // ---------- Utilisateurs ----------

  @Get('users')
  async users(@Query('q') q?: string) {
    const where = q
      ? or(ilike(users.email, `%${q}%`), ilike(users.phone, `%${q}%`), ilike(users.lastName, `%${q}%`), ilike(users.firstName, `%${q}%`))
      : undefined;
    const rows = await this.db.select().from(users).where(where).orderBy(desc(users.createdAt)).limit(100);
    return rows.map((r) => ({ ...toPublicUser(r), avatar: undefined, hasAvatar: !!r.avatar }));
  }

  // ---------- Vérifications d'identité ----------

  @Get('kyc')
  kycList(@Query('status') status = 'PENDING') {
    return this.db
      .select(kycListColumns)
      .from(kycSubmissions)
      .innerJoin(users, eq(users.id, kycSubmissions.userId))
      .where(eq(kycSubmissions.status, status as any))
      .orderBy(kycSubmissions.createdAt)
      .limit(100);
  }

  @Get('kyc/:id')
  async kycDetail(@Param('id') id: string) {
    const [row] = await this.db
      .select({ ...kycListColumns, address: kycSubmissions.address, postalCode: kycSubmissions.postalCode, frontImage: kycSubmissions.frontImage, backImage: kycSubmissions.backImage, selfieImage: kycSubmissions.selfieImage, accountFirstName: users.firstName, accountLastName: users.lastName })
      .from(kycSubmissions)
      .innerJoin(users, eq(users.id, kycSubmissions.userId))
      .where(eq(kycSubmissions.id, id));
    if (!row) throw new NotFoundException();
    return row;
  }

  private async decideKyc(id: string, adminId: string, approve: boolean, reason?: string) {
    const [sub] = await this.db
      .update(kycSubmissions)
      .set({ status: approve ? 'VERIFIED' : 'REJECTED', rejectReason: approve ? null : reason, reviewedBy: adminId, reviewedAt: new Date() })
      .where(and(eq(kycSubmissions.id, id), eq(kycSubmissions.status, 'PENDING')))
      .returning();
    if (!sub) throw new BadRequestException('Dossier introuvable ou déjà traité');
    await this.db.update(users).set({ kycStatus: approve ? 'VERIFIED' : 'REJECTED' }).where(eq(users.id, sub.userId));
    await this.notifier.notify(
      sub.userId,
      'KYC',
      approve ? 'Identité vérifiée' : 'Vérification refusée',
      approve ? 'Votre compte est actif. Vous pouvez envoyer jusqu’à 2 000 € par transfert.' : `Motif : ${reason}. Vous pouvez soumettre un nouveau dossier.`,
    );
    return { ok: true };
  }

  @Post('kyc/:id/approve')
  @HttpCode(200)
  approve(@Param('id') id: string, @CurrentUser() a: AuthUser) {
    return this.decideKyc(id, a.sub, true);
  }

  @Post('kyc/:id/reject')
  @HttpCode(200)
  reject(@Param('id') id: string, @CurrentUser() a: AuthUser, @Body() body: { reason?: string }) {
    const reason = String(body?.reason ?? '').trim();
    if (reason.length < 3) throw new BadRequestException('Indiquez le motif du refus');
    return this.decideKyc(id, a.sub, false, reason.slice(0, 200));
  }

  // ---------- Transferts ----------

  // ---------- Assistance : conversations avec les utilisateurs ----------

  @Get('support')
  async supportList() {
    const rows = await this.db.execute(sql`
      select u.id as "userId", u.first_name as "firstName", u.last_name as "lastName", u.email,
             m.body as "lastBody", m.from_admin as "lastFromAdmin", m.created_at as "lastAt",
             (select count(*)::int from support_messages x where x.user_id = u.id and x.from_admin = false and x.read_at is null) as unread
      from users u
      join lateral (select body, from_admin, created_at from support_messages s where s.user_id = u.id order by created_at desc limit 1) m on true
      order by m.created_at desc
      limit 100`);
    return (rows as any).rows ?? rows;
  }

  @Get('support/:userId')
  async supportThread(@Param('userId') userId: string) {
    const [u] = await this.db
      .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email, phone: users.phone, kycStatus: users.kycStatus })
      .from(users)
      .where(eq(users.id, userId));
    if (!u) throw new NotFoundException();
    const messages = await this.db
      .select()
      .from(supportMessages)
      .where(eq(supportMessages.userId, userId))
      .orderBy(supportMessages.createdAt)
      .limit(500);
    await this.db
      .update(supportMessages)
      .set({ readAt: new Date() })
      .where(and(eq(supportMessages.userId, userId), eq(supportMessages.fromAdmin, false), isNull(supportMessages.readAt)));
    return { user: u, messages };
  }

  @Post('support/:userId')
  async supportReply(@Param('userId') userId: string, @Body() body: { body?: string }) {
    const text = String(body?.body ?? '').trim().slice(0, 2000);
    if (!text) throw new BadRequestException('Message vide');
    const [u] = await this.db.select({ id: users.id }).from(users).where(eq(users.id, userId));
    if (!u) throw new NotFoundException();
    const [m] = await this.db.insert(supportMessages).values({ userId, body: text, fromAdmin: true }).returning();
    await this.notifier.notify(userId, 'SUPPORT', 'Réponse du support KASHFLOW 💬', text.length > 120 ? `${text.slice(0, 117)}…` : text);
    return m;
  }

  // ---------- Encaissements en attente (dépôts, ventes) : contrôle et confirmation manuelle ----------

  @Get('collections')
  collections() {
    return this.payments.adminCollections();
  }

  @Post('collections/:id/confirm')
  @HttpCode(200)
  confirmCollection(@Param('id') id: string) {
    return this.payments.adminConfirmCollection(id);
  }

  // ---------- Retraits des vendeurs (versement Mobile Money à faire à la main) ----------

  @Get('withdrawals')
  async listWithdrawals(@Query('status') status?: string) {
    const st = status === 'DONE' || status === 'REJECTED' ? status : 'PENDING';
    const rows = await this.db
      .select({ w: withdrawals, firstName: users.firstName, lastName: users.lastName, email: users.email })
      .from(withdrawals)
      .innerJoin(users, eq(users.id, withdrawals.userId))
      .where(eq(withdrawals.status, st))
      .orderBy(desc(withdrawals.createdAt))
      .limit(200);
    return rows.map(({ w, ...u }) => ({
      ...w,
      amount: w.amountCents / 100,
      localAmount: eurCentsToXof(w.amountCents),
      localCurrency: w.country === 'CM' ? 'XAF' : 'XOF',
      name: `${u.firstName} ${u.lastName}`,
      email: u.email,
    }));
  }

  @Post('withdrawals/:id/done')
  @HttpCode(200)
  async withdrawalDone(@Param('id') id: string) {
    const [w] = await this.db
      .update(withdrawals)
      .set({ status: 'DONE', processedAt: new Date() })
      .where(and(eq(withdrawals.id, id), eq(withdrawals.status, 'PENDING')))
      .returning();
    if (!w) throw new BadRequestException('Retrait déjà traité ou introuvable');
    await this.notifier.notify(w.userId, 'WALLET', 'Retrait versé ✅', `${(w.amountCents / 100).toFixed(2)} € ont été envoyés sur ${w.phone}.`);
    return { ok: true };
  }

  @Post('withdrawals/:id/reject')
  @HttpCode(200)
  async withdrawalReject(@Param('id') id: string, @Body() body: { reason?: string }) {
    const reason = String(body?.reason ?? '').slice(0, 200) || 'Numéro Mobile Money injoignable';
    const w = await this.db.transaction(async (tx) => {
      const [w] = await tx
        .update(withdrawals)
        .set({ status: 'REJECTED', processedAt: new Date(), adminNote: reason })
        .where(and(eq(withdrawals.id, id), eq(withdrawals.status, 'PENDING')))
        .returning();
      if (!w) return null;
      await tx
        .insert(walletEntries)
        .values({ userId: w.userId, amountCents: w.amountCents, type: 'WITHDRAWAL_REFUND', sourceId: w.id })
        .onConflictDoNothing();
      return w;
    });
    if (!w) throw new BadRequestException('Retrait déjà traité ou introuvable');
    await this.notifier.notify(w.userId, 'WALLET', 'Retrait non versé', `${reason}. Le montant est revenu sur votre solde.`);
    return { ok: true };
  }

  /** Liens de paiement des vendeurs (les 200 derniers). */
  @Get('payment-requests')
  async listRequests() {
    const rows = await this.db
      .select({ r: paymentRequests, firstName: users.firstName, lastName: users.lastName })
      .from(paymentRequests)
      .innerJoin(users, eq(users.id, paymentRequests.merchantId))
      .orderBy(desc(paymentRequests.createdAt))
      .limit(200);
    return rows.map(({ r, ...u }) => ({
      id: r.id,
      merchant: `${u.firstName} ${u.lastName}`,
      description: r.description,
      amount: r.amountCents / 100,
      commission: r.commissionCents / 100,
      status: r.status,
      payerName: r.payerName,
      payerEmail: r.payerEmail,
      paidAt: r.paidAt,
      createdAt: r.createdAt,
    }));
  }

  @Get('transfers')
  async transfers(@Query('status') status?: string) {
    const rows = await this.db
      .select({ t: transfers, email: users.email, sender: sql<string>`${users.firstName} || ' ' || ${users.lastName}` })
      .from(transfers)
      .innerJoin(users, eq(users.id, transfers.userId))
      .where(status ? eq(transfers.status, status as any) : undefined)
      .orderBy(desc(transfers.createdAt))
      .limit(200);
    return rows.map((r) => ({ ...publicTransfer(r.t), senderEmail: r.email, senderName: r.sender }));
  }

  /** Versement effectué à la main (virement, retrait, ou prestataire sans API de versement). */
  @Post('transfers/:id/delivered')
  @HttpCode(200)
  delivered(@Param('id') id: string, @CurrentUser() a: AuthUser) {
    return this.payments.settleManually(id, true, a.sub);
  }

  /** Versement impossible : le transfert échoue et l'expéditeur est remboursé sur son wallet. */
  @Post('transfers/:id/failed')
  @HttpCode(200)
  failed(@Param('id') id: string, @CurrentUser() a: AuthUser, @Body() body: { reason?: string }) {
    const reason = String(body?.reason ?? '').trim();
    if (reason.length < 3) throw new BadRequestException('Indiquez le motif');
    return this.payments.settleManually(id, false, a.sub, reason.slice(0, 200));
  }
}

@Module({ imports: [MoneyModule], controllers: [AdminController], providers: [AdminGuard] })
export class AdminModule {}
