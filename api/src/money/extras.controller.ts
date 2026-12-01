import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsNumber, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { createHmac, timingSafeEqual } from 'crypto';
import { and, asc, desc, eq, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { AuthService } from '../auth/auth.service';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/jwt.guard';
import { Db, InjectDb } from '../db/db.module';
import { beneficiaries, supportMessages, transfers, users, walletEntries } from '../db/schema';
import { NotificationsService } from '../notifications/notifications.module';
import { PaymentsService } from '../payments/payments.service';
import { MAX_CENTS, MIN_CENTS, toEuroCents } from '../rates/rates.module';
import { publicTransfer } from './transfers.controller';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const eur = (cents: number) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const dateFr = (d: Date | string | null) =>
  d ? new Date(d).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Porto-Novo' }) : '—';

/** Statuts comptés comme « envoyés » (payés par le client). */
const SENT_STATUSES = ['PAID', 'PAYOUT_PENDING', 'DELIVERED'] as const;

export class SendToUserDto {
  @IsString() @MinLength(5) @MaxLength(40) to: string;
  @IsNumber({ maxDecimalPlaces: 2 }) amount: number;
  @Matches(/^\d{4}$/) pin: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(80) note?: string;
}

export class SupportMessageDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(1000) body: string;
}

// ---------- Liens signés (reçu, relevé) : ouverts dans le navigateur, sans session ----------

const LINK_TTL_S = 15 * 60;
function sign(payload: string) {
  return createHmac('sha256', process.env.JWT_SECRET!).update(payload).digest('base64url');
}
function checkSig(payload: string, exp: string, sig: string) {
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now() / 1000) return false;
  const a = Buffer.from(sign(`${payload}:${exp}`));
  const b = Buffer.from(String(sig ?? ''));
  return a.length === b.length && timingSafeEqual(a, b);
}

function htmlPage(title: string, body: string) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)} — KASHFLOW</title>
<style>
*{box-sizing:border-box}body{font-family:system-ui,-apple-system,sans-serif;background:#F5F6F2;color:#0B1B1C;margin:0;padding:20px;display:flex;justify-content:center}
.card{background:#fff;border:1px solid #E2E6E1;border-radius:20px;padding:24px;max-width:560px;width:100%}
.brand{display:flex;justify-content:space-between;align-items:center;font-weight:800;color:#0F3D3E;margin-bottom:18px}
.tag{font-size:12px;background:#E6F4EC;color:#1F7A4D;padding:4px 10px;border-radius:99px;font-weight:600}
.tag.ko{background:#FBEAEA;color:#D64545}.tag.wait{background:#FFF4DE;color:#B7791F}
h1{margin:4px 0 2px;font-size:30px}.muted{color:#5E6B6C;margin:0}.small{font-size:12px}
.rows div{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid #EEF0EC;font-size:14px}.rows span{color:#5E6B6C}
table{width:100%;border-collapse:collapse;font-size:13px;margin-top:12px}th,td{text-align:left;padding:8px 4px;border-bottom:1px solid #EEF0EC}th{color:#5E6B6C;font-weight:600}
button{width:100%;height:50px;border-radius:14px;border:0;background:#0F3D3E;color:#fff;font-size:16px;font-weight:700;margin-top:18px;cursor:pointer}
@media print{body{background:#fff;padding:0}.card{border:0}button,.noprint{display:none}}
</style></head><body><div class="card">${body}
<button class="noprint" onclick="window.print()">Télécharger en PDF</button>
<p class="muted small noprint" style="text-align:center;margin-top:10px">Sur téléphone : « Télécharger en PDF » puis « Enregistrer au format PDF ».</p>
</div></body></html>`;
}

const STATUS_LABEL: Record<string, [string, string]> = {
  AWAITING_PAYMENT: ['En attente de paiement', 'wait'],
  PAID: ['Payé · versement en cours', 'wait'],
  PAYOUT_PENDING: ['Versement en cours', 'wait'],
  DELIVERED: ['Livré', ''],
  FAILED: ['Échoué', 'ko'],
  CANCELLED: ['Annulé', 'ko'],
};

@Controller()
export class ExtrasController {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly paymentsService: PaymentsService,
    private readonly auth: AuthService,
    private readonly notifier: NotificationsService,
  ) {}

  // ---------------- 35 — Détail d'un bénéficiaire ----------------

  @Get('beneficiaries/:id')
  @UseGuards(JwtAuthGuard)
  async beneficiary(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const [b] = await this.db
      .select()
      .from(beneficiaries)
      .where(and(eq(beneficiaries.id, id), eq(beneficiaries.userId, u.sub)));
    if (!b) throw new NotFoundException('Bénéficiaire introuvable');
    const rows = await this.db
      .select()
      .from(transfers)
      .where(and(eq(transfers.userId, u.sub), eq(transfers.beneficiaryId, id)))
      .orderBy(desc(transfers.createdAt))
      .limit(20);
    const sent = rows.filter((t) => (SENT_STATUSES as readonly string[]).includes(t.status));
    return {
      ...b,
      stats: { transfers: sent.length, totalSent: sent.reduce((s, t) => s + t.sendCents, 0) / 100 },
      transfers: rows.map(publicTransfer),
    };
  }

  // ---------------- 39 — Reçu (PDF via le navigateur) ----------------

  @Post('transfers/:id/receipt-link')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  async receiptLink(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const [t] = await this.db.select({ id: transfers.id }).from(transfers).where(and(eq(transfers.id, id), eq(transfers.userId, u.sub)));
    if (!t) throw new NotFoundException('Transfert introuvable');
    const exp = Math.floor(Date.now() / 1000) + LINK_TTL_S;
    return { url: `${this.paymentsService.publicApiUrl}/receipts/${id}?exp=${exp}&sig=${sign(`receipt:${id}:${exp}`)}` };
  }

  @Get('receipts/:id')
  @SkipThrottle()
  @Header('content-type', 'text/html; charset=utf-8')
  @Header('cache-control', 'no-store')
  async receipt(@Param('id') id: string, @Query('exp') exp: string, @Query('sig') sig: string) {
    if (!checkSig(`receipt:${id}`, exp, sig)) return htmlPage('Lien expiré', '<h2>Lien expiré</h2><p class="muted">Rouvrez le reçu depuis l’application.</p>');
    const [row] = await this.db
      .select({ t: transfers, firstName: users.firstName, lastName: users.lastName })
      .from(transfers)
      .innerJoin(users, eq(users.id, transfers.userId))
      .where(eq(transfers.id, id));
    if (!row) throw new NotFoundException();
    const t = publicTransfer(row.t);
    const b = row.t.beneficiarySnapshot as any;
    const [label, cls] = STATUS_LABEL[t.status] ?? [t.status, ''];
    const dest =
      b.method === 'MOBILE_MONEY' ? `${esc(b.operator)} · ${esc(b.phone)}` : b.method === 'BANK' ? `Virement · ${esc(b.accountNumber)}` : 'Retrait en espèces';
    const recv = Number(t.receiveAmount).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
    return htmlPage(
      `Reçu ${t.reference}`,
      `<div class="brand"><span>KASHFLOW</span><span class="tag ${cls}">${esc(label)}</span></div>
<p class="muted">Reçu de transfert</p>
<h1>${recv} ${esc(t.receiveCurrency === 'XOF' ? 'F CFA' : t.receiveCurrency)}</h1>
<p class="muted">reçus par ${esc(b.firstName)} ${esc(b.lastName)}</p>
<div class="rows" style="margin-top:16px">
  <div><span>Référence</span><b>${esc(t.reference)}</b></div>
  <div><span>Date</span><b>${esc(dateFr(t.createdAt))}</b></div>
  <div><span>Expéditeur</span><b>${esc(row.firstName)} ${esc(row.lastName)}</b></div>
  <div><span>Bénéficiaire</span><b>${esc(b.firstName)} ${esc(b.lastName)}</b></div>
  <div><span>Réception</span><b>${dest}</b></div>
  <div><span>Montant envoyé</span><b>${eur(row.t.sendCents)}</b></div>
  <div><span>Frais KASHFLOW</span><b>${eur(row.t.commissionCents)}</b></div>
  <div><span>Frais de paiement</span><b>${eur(row.t.processingCents)}</b></div>
  <div><span>Total payé</span><b>${eur(row.t.totalCents)}</b></div>
  <div><span>Taux</span><b>1 € = ${Number(t.rate).toLocaleString('fr-FR', { maximumFractionDigits: 3 })} ${esc(t.receiveCurrency)}</b></div>
  ${t.deliveredAt ? `<div><span>Livré le</span><b>${esc(dateFr(t.deliveredAt))}</b></div>` : ''}
  ${t.failureReason ? `<div><span>Motif</span><b>${esc(t.failureReason)}</b></div>` : ''}
</div>
<p class="muted small" style="margin-top:14px">Document généré par KASHFLOW. Conservez-le comme justificatif.</p>`,
    );
  }

  // ---------------- 46 — Statistiques ----------------

  @Get('me/stats')
  @UseGuards(JwtAuthGuard)
  async stats(@CurrentUser() u: AuthUser, @Query('period') period = 'month') {
    const p = ['week', 'month', 'year'].includes(period) ? period : 'month';
    const now = new Date();
    type Bucket = { label: string; from: Date; to: Date; cents: number };
    const buckets: Bucket[] = [];
    if (p === 'week') {
      for (let i = 6; i >= 0; i--) {
        const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const to = new Date(from.getTime() + 86_400_000);
        buckets.push({ label: from.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', ''), from, to, cents: 0 });
      }
    } else if (p === 'month') {
      for (let i = 3; i >= 0; i--) {
        const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1 - i * 7);
        const from = new Date(to.getTime() - 7 * 86_400_000);
        buckets.push({ label: `S${4 - i}`, from, to, cents: 0 });
      }
    } else {
      for (let i = 11; i >= 0; i--) {
        const from = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const to = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        buckets.push({ label: from.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', ''), from, to, cents: 0 });
      }
    }
    const since = buckets[0].from;
    const rows = await this.db
      .select()
      .from(transfers)
      .where(and(eq(transfers.userId, u.sub), inArray(transfers.status, [...SENT_STATUSES]), gte(transfers.createdAt, since)));
    const top = new Map<string, { name: string; country: string; cents: number }>();
    let fees = 0;
    for (const t of rows) {
      const bk = buckets.find((b) => t.createdAt >= b.from && t.createdAt < b.to);
      if (bk) bk.cents += t.sendCents;
      fees += t.commissionCents + t.processingCents;
      const b = t.beneficiarySnapshot as any;
      const cur = top.get(t.beneficiaryId) ?? { name: `${b.firstName} ${b.lastName}`, country: b.country, cents: 0 };
      cur.cents += t.sendCents;
      top.set(t.beneficiaryId, cur);
    }
    const [recv] = await this.db
      .select({ total: sql<number>`coalesce(sum(${walletEntries.amountCents}),0)::int` })
      .from(walletEntries)
      .where(and(eq(walletEntries.userId, u.sub), inArray(walletEntries.type, ['SALE', 'P2P_IN']), gte(walletEntries.createdAt, since)));
    const total = rows.reduce((s, t) => s + t.sendCents, 0);
    return {
      period: p,
      totalSent: total / 100,
      transfers: rows.length,
      average: rows.length ? Math.round(total / rows.length) / 100 : 0,
      feesPaid: fees / 100,
      received: recv.total / 100,
      series: buckets.map((b) => ({ label: b.label, amount: b.cents / 100 })),
      topBeneficiaries: [...top.values()]
        .sort((a, b) => b.cents - a.cents)
        .slice(0, 3)
        .map((x) => ({ name: x.name, country: x.country, amount: x.cents / 100 })),
    };
  }

  @Post('me/statement-link')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  statementLink(@CurrentUser() u: AuthUser, @Body() body: { days?: number }) {
    const days = Math.min(Math.max(Number(body?.days) || 30, 1), 366);
    const exp = Math.floor(Date.now() / 1000) + LINK_TTL_S;
    return { url: `${this.paymentsService.publicApiUrl}/statements/${u.sub}?days=${days}&exp=${exp}&sig=${sign(`statement:${u.sub}:${days}:${exp}`)}` };
  }

  @Get('statements/:userId')
  @SkipThrottle()
  @Header('content-type', 'text/html; charset=utf-8')
  @Header('cache-control', 'no-store')
  async statement(@Param('userId') userId: string, @Query('days') days: string, @Query('exp') exp: string, @Query('sig') sig: string) {
    if (!checkSig(`statement:${userId}:${days}`, exp, sig)) return htmlPage('Lien expiré', '<h2>Lien expiré</h2><p class="muted">Rouvrez le relevé depuis l’application.</p>');
    const [user] = await this.db.select().from(users).where(eq(users.id, userId));
    if (!user) throw new NotFoundException();
    const since = new Date(Date.now() - Number(days) * 86_400_000);
    const rows = await this.db
      .select()
      .from(transfers)
      .where(and(eq(transfers.userId, userId), gte(transfers.createdAt, since)))
      .orderBy(desc(transfers.createdAt))
      .limit(500);
    const sent = rows.filter((t) => (SENT_STATUSES as readonly string[]).includes(t.status));
    const lines = rows
      .map((t) => {
        const b = t.beneficiarySnapshot as any;
        return `<tr><td>${esc(new Date(t.createdAt).toLocaleDateString('fr-FR'))}</td><td>${esc(b.firstName)} ${esc(b.lastName)}</td><td>${esc(
          t.reference,
        )}</td><td>${eur(t.sendCents)}</td><td>${esc((STATUS_LABEL[t.status] ?? [t.status])[0])}</td></tr>`;
      })
      .join('');
    return htmlPage(
      'Relevé',
      `<div class="brand"><span>KASHFLOW</span><span class="tag">Relevé</span></div>
<p class="muted">${esc(user.firstName)} ${esc(user.lastName)} · ${Number(days)} derniers jours</p>
<h1>${eur(sent.reduce((s, t) => s + t.sendCents, 0))}</h1><p class="muted">envoyés en ${sent.length} transfert(s)</p>
<table><thead><tr><th>Date</th><th>Bénéficiaire</th><th>Réf.</th><th>Montant</th><th>Statut</th></tr></thead><tbody>${
        lines || '<tr><td colspan="5" class="muted">Aucun transfert sur la période.</td></tr>'
      }</tbody></table>
<p class="muted small" style="margin-top:14px">Édité le ${esc(dateFr(new Date()))}.</p>`,
    );
  }

  // ---------------- 44 — Recevoir d'un autre utilisateur KASHFLOW ----------------

  /** Trouve un utilisateur par son numéro ou son identifiant (QR code) : nom abrégé seulement. */
  @Get('users/lookup')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async lookup(@CurrentUser() u: AuthUser, @Query('q') q = '') {
    const v = q.trim().replace(/[\s.-]/g, '');
    if (!v) throw new BadRequestException('Numéro ou identifiant requis');
    const [r] = await this.db
      .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, country: users.country, avatar: users.avatar })
      .from(users)
      .where(and(or(eq(users.id, v), eq(users.phone, v)), isNull(users.deletedAt), ne(users.id, u.sub)))
      .limit(1);
    if (!r) throw new NotFoundException('Aucun compte KASHFLOW avec ce numéro');
    return { id: r.id, name: `${r.firstName} ${r.lastName.charAt(0)}.`, country: r.country, avatar: r.avatar };
  }

  /** Envoi gratuit et instantané d'un solde KASHFLOW à un autre. */
  @Post('wallet/send-to-user')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async sendToUser(@CurrentUser() u: AuthUser, @Body() dto: SendToUserDto) {
    const [me] = await this.db.select().from(users).where(eq(users.id, u.sub));
    if (!me) throw new NotFoundException();
    if (me.kycStatus !== 'VERIFIED') throw new ForbiddenException('Vérifiez votre identité pour envoyer depuis votre solde.');
    const to = dto.to.trim().replace(/[\s.-]/g, '');
    const [dest] = await this.db
      .select()
      .from(users)
      .where(and(or(eq(users.id, to), eq(users.phone, to)), isNull(users.deletedAt)))
      .limit(1);
    if (!dest) throw new NotFoundException('Destinataire introuvable');
    if (dest.id === me.id) throw new BadRequestException('Vous ne pouvez pas vous envoyer de l’argent');
    const cents = toEuroCents(dto.amount);
    if (cents < MIN_CENTS || cents > MAX_CENTS) throw new BadRequestException(`Montant entre ${MIN_CENTS / 100} € et ${MAX_CENTS / 100} €`);
    await this.auth.verifyPin(u.sub, dto.pin);
    const note = dto.note?.slice(0, 80) || null;
    const ref = await this.db.transaction(async (tx) => {
      // Verrous toujours dans le même ordre pour éviter tout blocage croisé.
      for (const id of [me.id, dest.id].sort()) await this.paymentsService.lockUser(tx, id);
      const balance = await this.paymentsService.balanceCents(me.id, tx);
      if (balance < cents) throw new BadRequestException('Solde insuffisant');
      const ref = `P2P-${Date.now().toString(36).toUpperCase()}`;
      await tx.insert(walletEntries).values([
        { userId: me.id, amountCents: -cents, type: 'P2P_OUT', sourceId: `${ref}:out:${dest.id}` },
        { userId: dest.id, amountCents: cents, type: 'P2P_IN', sourceId: `${ref}:in:${me.id}` },
      ]);
      return ref;
    });
    await this.notifier.notify(
      dest.id,
      'WALLET',
      'Argent reçu 💰',
      `${me.firstName} ${me.lastName.charAt(0)}. vous a envoyé ${eur(cents)}${note ? ` : « ${note} »` : ''}.`,
    );
    await this.notifier.notify(me.id, 'WALLET', 'Envoi effectué', `${eur(cents)} envoyés à ${dest.firstName} ${dest.lastName.charAt(0)}.`);
    return { ok: true, reference: ref, amount: cents / 100, to: `${dest.firstName} ${dest.lastName.charAt(0)}.` };
  }

  /** Page ouverte en scannant le QR code d'un utilisateur avec l'appareil photo : ouvre l'app sur l'envoi. */
  @Get('u/:id')
  @SkipThrottle()
  @Header('content-type', 'text/html; charset=utf-8')
  async userPage(@Param('id') id: string) {
    if (!/^[A-Za-z0-9_-]{10,40}$/.test(id)) throw new NotFoundException();
    const [r] = await this.db
      .select({ firstName: users.firstName, lastName: users.lastName })
      .from(users)
      .where(and(eq(users.id, id), isNull(users.deletedAt)));
    if (!r) return htmlPage('Introuvable', '<h2>Compte introuvable</h2>').replace(/<button[\s\S]*?<\/p>/, '');
    const deep = `kashflow://p2p?to=${encodeURIComponent(id)}`;
    return htmlPage(
      'Envoyer de l’argent',
      `<div class="brand"><span>KASHFLOW</span></div>
<p class="muted">Envoyer de l'argent à</p><h1>${esc(r.firstName)} ${esc(r.lastName.charAt(0))}.</h1>
<a href="${deep}" style="display:block;text-align:center;margin-top:18px;background:#0F3D3E;color:#fff;padding:15px;border-radius:14px;font-weight:700;text-decoration:none">Ouvrir dans KASHFLOW</a>
<p class="muted small" style="margin-top:12px;text-align:center">Vous n'avez pas l'application ? Demandez le lien d'installation à votre contact.</p>
<script>setTimeout(function(){location.href=${JSON.stringify(deep)}},300)</script>`,
    ).replace(/<button[\s\S]*?<\/p>/, '');
  }

  // ---------------- 50 — Chat avec le support ----------------

  @Get('support/messages')
  @UseGuards(JwtAuthGuard)
  async supportMessages(@CurrentUser() u: AuthUser) {
    const rows = await this.db
      .select()
      .from(supportMessages)
      .where(eq(supportMessages.userId, u.sub))
      .orderBy(asc(supportMessages.createdAt))
      .limit(300);
    await this.db
      .update(supportMessages)
      .set({ readAt: new Date() })
      .where(and(eq(supportMessages.userId, u.sub), eq(supportMessages.fromAdmin, true), isNull(supportMessages.readAt)));
    return rows.map((m) => ({ id: m.id, fromAdmin: m.fromAdmin, body: m.body, createdAt: m.createdAt }));
  }

  @Post('support/messages')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async sendSupport(@CurrentUser() u: AuthUser, @Body() dto: SupportMessageDto) {
    const [m] = await this.db.insert(supportMessages).values({ userId: u.sub, body: dto.body }).returning();
    return { id: m.id, fromAdmin: false, body: m.body, createdAt: m.createdAt };
  }
}
