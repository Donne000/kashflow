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
import { IsEmail, IsNotEmpty, IsNumber, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { and, desc, eq } from 'drizzle-orm';
import { AuthService } from '../auth/auth.service';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/jwt.guard';
import { Db, InjectDb } from '../db/db.module';
import { PaymentRequest, paymentRequests, users, walletEntries, withdrawals } from '../db/schema';
import { NotificationsService } from '../notifications/notifications.module';
import { PaymentsService } from '../payments/payments.service';
import {
  countryFromPhone,
  eurCentsToXof,
  MAX_CENTS,
  MIN_CENTS,
  MOBILE_MONEY,
  processingCents,
  SettingsService,
  toEuroCents,
} from '../rates/rates.module';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const phone = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.replace(/[\s.-]/g, '') : value);

export class CreatePaymentRequestDto {
  /** Prix en euros (ex. 45 ou 45.5) */
  @IsNumber({ maxDecimalPlaces: 2 }) amount: number;
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(120) description: string;
}

export class CheckoutDto {
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(80) name: string;
  @Transform(trim) @IsEmail({}, { message: 'E-mail invalide' }) @MaxLength(120) email: string;
}

export class WithdrawDto {
  @IsNumber({ maxDecimalPlaces: 2 }) amount: number;
  @Transform(phone) @Matches(/^\+[1-9]\d{7,14}$/, { message: 'Numéro Mobile Money invalide' }) phone: string;
  @Transform(upper) @IsString() @IsNotEmpty() operator: string;
  @Matches(/^\d{4}$/) pin: string;
}

const WITHDRAW_MIN_CENTS = 500;

const eur = (cents: number) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// ---------------- Vendeur : liens de paiement ----------------

@Controller('payment-requests')
@UseGuards(JwtAuthGuard)
export class PaymentRequestsController {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly paymentsService: PaymentsService,
    private readonly settings: SettingsService,
  ) {}

  private async commission(cents: number) {
    const s = await this.settings.fees();
    return Math.max(Math.round((cents * s.commissionPct) / 100), s.commissionMinCents);
  }

  private view(r: PaymentRequest) {
    return {
      id: r.id,
      amount: r.amountCents / 100,
      commission: r.commissionCents / 100,
      net: (r.amountCents - r.commissionCents) / 100,
      description: r.description,
      status: r.status,
      payerName: r.payerName,
      paidAt: r.paidAt,
      createdAt: r.createdAt,
      url: `${this.paymentsService.publicApiUrl}/pay/${r.id}`,
    };
  }

  /** Ce que le vendeur touchera pour un prix donné. */
  @Get('quote')
  async quote(@Query('amount') amount: string) {
    const cents = toEuroCents(Number(amount) || 0);
    const commission = await this.commission(cents);
    return { amount: cents / 100, commission: commission / 100, net: Math.max(cents - commission, 0) / 100 };
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async create(@CurrentUser() u: AuthUser, @Body() dto: CreatePaymentRequestDto) {
    const [user] = await this.db.select().from(users).where(eq(users.id, u.sub));
    if (!user) throw new NotFoundException();
    if (user.kycStatus !== 'VERIFIED') {
      throw new ForbiddenException('Vérifiez votre identité pour recevoir des paiements.');
    }
    const cents = toEuroCents(dto.amount);
    if (cents < MIN_CENTS || cents > MAX_CENTS) {
      throw new BadRequestException(`Montant entre ${MIN_CENTS / 100} € et ${MAX_CENTS / 100} €`);
    }
    const [r] = await this.db
      .insert(paymentRequests)
      .values({ merchantId: u.sub, amountCents: cents, commissionCents: await this.commission(cents), description: dto.description })
      .returning();
    return this.view(r);
  }

  @Get()
  async list(@CurrentUser() u: AuthUser) {
    const rows = await this.db
      .select()
      .from(paymentRequests)
      .where(eq(paymentRequests.merchantId, u.sub))
      .orderBy(desc(paymentRequests.createdAt))
      .limit(100);
    return rows.map((r) => this.view(r));
  }

  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const [r] = await this.db
      .update(paymentRequests)
      .set({ status: 'CANCELLED' })
      .where(and(eq(paymentRequests.id, id), eq(paymentRequests.merchantId, u.sub), eq(paymentRequests.status, 'OPEN')))
      .returning();
    if (!r) throw new BadRequestException('Ce lien ne peut plus être annulé');
    return this.view(r);
  }
}

// ---------------- Client du vendeur : page de paiement publique ----------------

@Controller('pay')
export class PayPageController {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly paymentsService: PaymentsService,
  ) {}

  private async load(id: string) {
    if (!/^[A-Za-z0-9_-]{10,40}$/.test(id)) throw new NotFoundException('Lien introuvable');
    const [row] = await this.db
      .select({ r: paymentRequests, firstName: users.firstName, lastName: users.lastName, phone: users.phone, email: users.email })
      .from(paymentRequests)
      .innerJoin(users, eq(users.id, paymentRequests.merchantId))
      .where(eq(paymentRequests.id, id));
    if (!row) throw new NotFoundException('Lien introuvable');
    return row;
  }

  @Get(':id')
  @SkipThrottle()
  @Header('content-type', 'text/html; charset=utf-8')
  @Header('cache-control', 'no-store')
  async page(@Param('id') id: string) {
    let row;
    try {
      row = await this.load(id);
    } catch {
      return shell('Lien introuvable', '<h1>Lien introuvable</h1><p class="muted">Vérifiez le lien envoyé par le vendeur.</p>');
    }
    const { r } = row;
    const merchant = esc(`${row.firstName} ${row.lastName.charAt(0)}.`);
    const fee = processingCents(r.amountCents, 'CARD');
    const total = r.amountCents + fee;
    const head = `<p class="muted">Paiement à</p><h2>${merchant}</h2><p class="desc">${esc(r.description)}</p>`;
    if (r.status === 'PAID') {
      return shell('Déjà payé', `${head}<div class="ok">✅ Ce paiement a bien été reçu. Merci !</div>`);
    }
    if (r.status === 'CANCELLED') {
      return shell('Lien annulé', `${head}<div class="ko">Ce lien a été annulé par le vendeur.</div>`);
    }
    return shell(
      `Payer ${merchant}`,
      `${head}
<div class="rows">
  <div><span>Prix</span><b>${eur(r.amountCents)}</b></div>
  <div><span>Frais de paiement par carte</span><b>${eur(fee)}</b></div>
  <div class="total"><span>Total</span><b>${eur(total)}</b></div>
</div>
<p class="muted small">Votre banque débitera l'équivalent en francs CFA (≈ ${eurCentsToXof(total).toLocaleString('fr-FR')} F CFA) : c'est normal.</p>
<form id="f">
  <label>Nom complet<input name="name" required minlength="2" maxlength="80" autocomplete="name"></label>
  <label>E-mail (pour votre reçu)<input name="email" type="email" required maxlength="120" autocomplete="email"></label>
  <button id="b" type="submit">Payer ${eur(total)} par carte</button>
  <p id="e" class="err"></p>
</form>
<p class="muted small">🔒 Paiement sécurisé. KASHFLOW ne voit jamais votre numéro de carte.</p>
<script>
document.getElementById('f').addEventListener('submit', async function (ev) {
  ev.preventDefault();
  var b = document.getElementById('b'), e = document.getElementById('e');
  b.disabled = true; b.textContent = 'Redirection vers le paiement…'; e.textContent = '';
  try {
    var res = await fetch(location.pathname.replace(/\\/$/, '') + '/checkout', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: this.name.value, email: this.email.value })
    });
    var data = await res.json();
    if (!res.ok || !data.checkoutUrl) throw new Error(Array.isArray(data.message) ? data.message[0] : data.message);
    location.href = data.checkoutUrl;
  } catch (err) {
    e.textContent = (err && err.message) || 'Le paiement n’a pas pu démarrer. Réessayez.';
    b.disabled = false; b.textContent = 'Payer ${eur(total)} par carte';
  }
});
</script>`,
    );
  }

  @Post(':id/checkout')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async checkout(@Param('id') id: string, @Body() dto: CheckoutDto) {
    const row = await this.load(id);
    const { r } = row;
    if (r.status !== 'OPEN') throw new BadRequestException('Ce lien n’est plus payable');
    await this.db.update(paymentRequests).set({ payerName: dto.name, payerEmail: dto.email }).where(eq(paymentRequests.id, r.id));
    const [first, ...rest] = dto.name.split(/\s+/);
    const p = await this.paymentsService.startCollection({
      userId: r.merchantId,
      kind: 'PAYMENT_REQUEST',
      requestId: r.id,
      amountCents: r.amountCents + processingCents(r.amountCents, 'CARD'),
      method: 'CARD',
      customer: { firstName: first, lastName: rest.join(' ') || first, email: dto.email, phone: row.phone },
      description: `KASHFLOW — ${r.description}`.slice(0, 120),
    });
    if (!p.checkoutUrl) throw new BadRequestException('Le paiement n’a pas pu démarrer. Réessayez.');
    return { checkoutUrl: p.checkoutUrl };
  }
}

function shell(title: string, body: string) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${title} — KASHFLOW</title>
<style>
*{box-sizing:border-box}body{font-family:system-ui,-apple-system,sans-serif;background:#F5F6F2;color:#0B1B1C;margin:0;padding:20px;display:flex;justify-content:center}
.card{background:#fff;border:1px solid #E2E6E1;border-radius:20px;padding:24px;max-width:420px;width:100%}
.brand{font-weight:800;letter-spacing:.5px;color:#0F3D3E;margin-bottom:18px}
h1,h2{margin:4px 0}.desc{font-size:17px;margin:8px 0 16px}.muted{color:#5E6B6C;margin:0}.small{font-size:13px;margin-top:12px}
.rows div{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #EEF0EC}.rows .total{border:0;font-size:18px}
label{display:block;font-size:14px;color:#5E6B6C;margin-top:14px}input{display:block;width:100%;height:48px;border:1.5px solid #E2E6E1;border-radius:12px;padding:0 14px;font-size:16px;margin-top:6px;color:#0B1B1C}
button{width:100%;height:54px;border-radius:14px;border:0;background:#0F3D3E;color:#fff;font-size:17px;font-weight:700;margin-top:18px;cursor:pointer}button:disabled{opacity:.6}
.err{color:#D64545;min-height:1em}.ok{background:#E6F4EC;color:#1F7A4D;padding:14px;border-radius:12px;font-weight:600}.ko{background:#FBEAEA;color:#D64545;padding:14px;border-radius:12px;font-weight:600}
</style></head><body><div class="card"><div class="brand">KASHFLOW</div>${body}</div></body></html>`;
}

// ---------------- Retrait du solde vers Mobile Money ----------------

@Controller('wallet')
@UseGuards(JwtAuthGuard)
export class WithdrawalsController {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly paymentsService: PaymentsService,
    private readonly auth: AuthService,
    private readonly notifier: NotificationsService,
  ) {}

  @Post('withdraw')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async withdraw(@CurrentUser() u: AuthUser, @Body() dto: WithdrawDto) {
    const [user] = await this.db.select().from(users).where(eq(users.id, u.sub));
    if (!user) throw new NotFoundException();
    if (user.kycStatus !== 'VERIFIED') throw new ForbiddenException('Vérifiez votre identité pour retirer.');
    const country = countryFromPhone(dto.phone);
    if (!country || !MOBILE_MONEY[country]) throw new BadRequestException('Retrait Mobile Money indisponible pour ce numéro');
    if (!MOBILE_MONEY[country].operators.includes(dto.operator)) throw new BadRequestException('Opérateur indisponible pour ce pays');
    const cents = toEuroCents(dto.amount);
    if (cents < WITHDRAW_MIN_CENTS) throw new BadRequestException(`Retrait minimum ${WITHDRAW_MIN_CENTS / 100} €`);
    await this.auth.verifyPin(u.sub, dto.pin);

    const w = await this.db.transaction(async (tx) => {
      await this.paymentsService.lockUser(tx, u.sub);
      const balance = await this.paymentsService.balanceCents(u.sub, tx);
      if (balance < cents) throw new BadRequestException('Solde insuffisant');
      const [w] = await tx
        .insert(withdrawals)
        .values({ userId: u.sub, amountCents: cents, phone: dto.phone, operator: dto.operator, country })
        .returning();
      await tx.insert(walletEntries).values({ userId: u.sub, amountCents: -cents, type: 'WITHDRAWAL', sourceId: w.id });
      return w;
    });
    await this.notifier.notify(u.sub, 'WALLET', 'Retrait demandé', `${eur(cents)} vers ${dto.phone} : en général versé le jour même.`);
    return this.view(w);
  }

  @Get('withdrawals')
  async list(@CurrentUser() u: AuthUser) {
    const rows = await this.db
      .select()
      .from(withdrawals)
      .where(eq(withdrawals.userId, u.sub))
      .orderBy(desc(withdrawals.createdAt))
      .limit(50);
    return rows.map((w) => this.view(w));
  }

  private view(w: typeof withdrawals.$inferSelect) {
    const local = w.country === 'CM' ? 'XAF' : 'XOF';
    return {
      id: w.id,
      amount: w.amountCents / 100,
      localAmount: eurCentsToXof(w.amountCents),
      localCurrency: local,
      phone: w.phone,
      operator: w.operator,
      status: w.status,
      note: w.adminNote,
      createdAt: w.createdAt,
      processedAt: w.processedAt,
    };
  }
}
