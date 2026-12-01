import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { and, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { Db, InjectDb } from '../db/db.module';
import { Payment, paymentRequests, payments, transfers, users, walletEntries } from '../db/schema';
import { NotificationsService } from '../notifications/notifications.module';
import { countryFromPhone, eurCentsToXof, MOBILE_MONEY } from '../rates/rates.module';
import { IkeepayProvider } from './ikeepay.provider';
import { CollectionMethod, PaymentProvider } from './provider';
import { SandboxProvider } from './sandbox.provider';
import { SaspayProvider } from './saspay.provider';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Montant d'un versement en unités stockées : unités pour XOF/XAF, centimes pour les autres devises. */
function minorUnits(amount: string | number, currency: string) {
  const n = Number(amount);
  return currency === 'XOF' || currency === 'XAF' ? Math.round(n) : Math.round(n * 100);
}

export type CollectionInput = {
  userId: string;
  kind: 'TRANSFER' | 'WALLET_TOPUP' | 'PAYMENT_REQUEST';
  transferId?: string;
  /** Lien de paiement : userId est alors le vendeur, le payeur n'a pas de compte. */
  requestId?: string;
  /** Coordonnées transmises au prestataire (par défaut celles de l'utilisateur). */
  customer?: { firstName: string; lastName: string; email: string; phone: string };
  amountCents: number; // toujours exprimé en centimes d'euro
  method: CollectionMethod;
  phone?: string;
  operator?: string;
  description: string;
  /** Recharge : montant crédité sur le wallet (hors frais de paiement). */
  creditCents?: number;
};

/**
 * Cœur des mouvements d'argent :
 *  encaissement (expéditeur → KASHFLOW), versement (KASHFLOW → bénéficiaire),
 *  écritures du wallet. Chaque changement d'état passe par une transaction SQL
 *  avec verrou de ligne, et chaque étape est idempotente (un webhook reçu deux fois
 *  ne crédite jamais deux fois).
 */
@Injectable()
export class PaymentsService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private readonly logger = new Logger('Payments');
  readonly provider: PaymentProvider;
  readonly publicApiUrl = (
    process.env.PUBLIC_API_URL ||
    // Render fournit l'adresse publique du service automatiquement.
    (process.env.RENDER_EXTERNAL_URL ? `${process.env.RENDER_EXTERNAL_URL}/v1` : 'http://localhost:3000/v1')
  ).replace(/\/$/, '');

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly notifier: NotificationsService,
  ) {
    const name = process.env.PAYMENT_PROVIDER || 'sandbox';
    // Garde-fou : en production, le mode simulé permettrait de « payer » sans argent réel.
    if (name === 'sandbox' && process.env.NODE_ENV === 'production' && process.env.ALLOW_SANDBOX !== 'true') {
      throw new Error('PAYMENT_PROVIDER=sandbox refusé en production (paiements simulés). Mettre PAYMENT_PROVIDER=saspay.');
    }
    if (name === 'saspay') this.provider = new SaspayProvider(`${this.publicApiUrl}/payment-return`);
    else if (name === 'ikeepay') this.provider = new IkeepayProvider(this.publicApiUrl);
    else if (name === 'sandbox') {
      this.provider = new SandboxProvider(this.publicApiUrl, (id, ok) =>
        this.settlePayout(id, ok, ok ? undefined : 'Numéro du bénéficiaire injoignable'),
      );
    } else throw new Error(`PAYMENT_PROVIDER inconnu : ${name}`);
    this.logger.log(`Prestataire de paiement : ${this.provider.name}`);
  }

  // ---------------- Wallet ----------------

  async balanceCents(userId: string, tx: Db | Tx = this.db) {
    const [row] = await tx
      .select({ total: sql<string>`coalesce(sum(${walletEntries.amountCents}), 0)` })
      .from(walletEntries)
      .where(eq(walletEntries.userId, userId));
    return Number(row.total);
  }

  /** Verrou transactionnel par utilisateur : sérialise les débits du wallet. */
  async lockUser(tx: Tx, userId: string) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'wallet:' + userId}))`);
  }

  // ---------------- Encaissement ----------------

  async startCollection(input: CollectionInput) {
    const [user] = await this.db.select().from(users).where(eq(users.id, input.userId));
    if (!user) throw new NotFoundException();
    if (input.method === 'MOBILE_MONEY' && (!input.phone || !input.operator)) {
      throw new BadRequestException('Numéro et opérateur Mobile Money requis');
    }
    // Mobile Money : en franc CFA du pays du payeur (XAF au Cameroun, XOF ailleurs).
    // Carte : en euros, sauf chez SasPay qui encaisse en monnaie locale.
    let local = 'XOF';
    if (input.method === 'MOBILE_MONEY') {
      const c = countryFromPhone(input.phone);
      if (!c || !MOBILE_MONEY[c]) throw new BadRequestException('Mobile Money indisponible pour ce numéro. Choisissez la carte bancaire.');
      if (!MOBILE_MONEY[c].operators.includes(input.operator!)) throw new BadRequestException('Opérateur indisponible pour ce pays');
      if (c === 'CM') local = 'XAF';
    }
    const inEur = input.method === 'CARD' && this.provider.name !== 'saspay';
    const currency = inEur ? 'EUR' : local;
    const amount = inEur ? input.amountCents : eurCentsToXof(input.amountCents);

    const [payment] = await this.db
      .insert(payments)
      .values({
        userId: input.userId,
        transferId: input.transferId,
        requestId: input.requestId,
        kind: input.kind,
        provider: this.provider.name,
        method: input.method,
        amount,
        currency,
        creditCents: input.creditCents ?? null,
      })
      .returning();

    try {
      const res = await this.provider.createCollection({
        paymentId: payment.id,
        amount,
        currency,
        method: input.method,
        phone: input.phone,
        operator: input.operator,
        customer: input.customer ?? { firstName: user.firstName, lastName: user.lastName, email: user.email, phone: user.phone },
        description: input.description,
      });
      const [updated] = await this.db
        .update(payments)
        .set({ providerRef: res.providerRef, checkoutUrl: res.checkoutUrl ?? null, raw: res.raw ?? null })
        .where(eq(payments.id, payment.id))
        .returning();
      if (res.status !== 'PENDING') {
        await this.settleCollection(payment.id, res.status === 'SUCCEEDED');
      }
      return this.getPayment(updated.id);
    } catch (e: any) {
      await this.db
        .update(payments)
        .set({ status: 'FAILED', failureReason: String(e?.message ?? e) })
        .where(eq(payments.id, payment.id));
      this.logger.error(`Encaissement ${payment.id} refusé par ${this.provider.name} : ${e?.message}`);
      throw new BadGatewayException('Le paiement n’a pas pu être lancé. Réessayez dans un instant.');
    }
  }

  async getPayment(id: string) {
    const [p] = await this.db.select().from(payments).where(eq(payments.id, id));
    if (!p) throw new NotFoundException('Paiement introuvable');
    return p;
  }

  async getPaymentForUser(id: string, userId: string) {
    let p = await this.getPayment(id);
    if (p.userId !== userId) throw new NotFoundException('Paiement introuvable');
    if (await this.reconcile(p)) p = await this.getPayment(id);
    return publicPayment(p);
  }

  /**
   * Filet de sécurité : si un paiement est en attente depuis plus de 15 s, on demande son état réel
   * au prestataire (un webhook peut se perdre). Au plus une vérification toutes les 15 s par paiement.
   * Renvoie true si l'état a changé.
   */
  async reconcile(p: Payment): Promise<boolean> {
    if (p.status !== 'PENDING' || !p.providerRef || !this.provider.fetchStatus) return false;
    if (Date.now() - p.updatedAt.getTime() < 15_000) return false;
    await this.db.update(payments).set({ updatedAt: new Date() }).where(eq(payments.id, p.id));
    try {
      const r = await this.provider.fetchStatus({ kind: p.kind, method: p.method, providerRef: p.providerRef });
      if (r.status === 'PENDING') return false;
      if (p.kind === 'PAYOUT') await this.settlePayout(p.id, r.status === 'SUCCEEDED', r.reason);
      else await this.settleCollection(p.id, r.status === 'SUCCEEDED', r.reason);
      return true;
    } catch (e: any) {
      this.logger.warn(`Vérification ${p.id} impossible : ${e?.message}`);
      return false;
    }
  }

  /**
   * Vérification automatique : toutes les minutes, on demande au prestataire l'état des encaissements
   * encore en attente (48 dernières heures). Un dépôt payé est ainsi crédité même si le webhook s'est perdu.
   */
  onModuleInit() {
    if (this.provider.name === 'sandbox' || !this.provider.fetchStatus) return;
    this.timer = setInterval(() => void this.reconcileRecent().catch(() => undefined), 60_000);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async reconcileRecent(userId?: string) {
    const since = new Date(Date.now() - 48 * 3600_000);
    const pending = await this.db
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.status, 'PENDING'),
          ne(payments.kind, 'PAYOUT'),
          gte(payments.createdAt, since),
          userId ? eq(payments.userId, userId) : undefined,
        ),
      )
      .orderBy(desc(payments.createdAt))
      .limit(30);
    let changed = false;
    for (const p of pending) changed = (await this.reconcile(p)) || changed;
    return changed;
  }

  /** Dépôts du client encore en attente de confirmation (affichés dans l'app). */
  async pendingTopups(userId: string) {
    const since = new Date(Date.now() - 48 * 3600_000);
    return this.db
      .select({ id: payments.id, creditCents: payments.creditCents, method: payments.method, createdAt: payments.createdAt })
      .from(payments)
      .where(and(eq(payments.userId, userId), eq(payments.kind, 'WALLET_TOPUP'), eq(payments.status, 'PENDING'), gte(payments.createdAt, since)))
      .orderBy(desc(payments.createdAt));
  }

  /** Admin : encaissements récents en attente ou refusés, avec l'état actuel chez le prestataire. */
  async adminCollections() {
    const since = new Date(Date.now() - 7 * 24 * 3600_000);
    const rows = await this.db
      .select({ p: payments, firstName: users.firstName, lastName: users.lastName, email: users.email })
      .from(payments)
      .innerJoin(users, eq(users.id, payments.userId))
      .where(and(inArray(payments.status, ['PENDING', 'FAILED']), ne(payments.kind, 'PAYOUT'), gte(payments.createdAt, since)))
      .orderBy(desc(payments.createdAt))
      .limit(40);
    return Promise.all(
      rows.map(async ({ p, ...u }) => {
        let providerStatus: string | null = null;
        if (p.providerRef && this.provider.fetchStatus && rows.length <= 40) {
          const r = await this.provider
            .fetchStatus({ kind: p.kind, method: p.method, providerRef: p.providerRef })
            .catch((e) => ({ status: 'ERREUR', rawStatus: String(e?.message ?? e).slice(0, 80) }) as any);
          providerStatus = r.rawStatus ?? r.status;
        }
        return {
          id: p.id,
          kind: p.kind,
          method: p.method,
          status: p.status,
          failureReason: p.failureReason,
          amount: p.currency === 'EUR' ? p.amount / 100 : p.amount,
          credit: p.creditCents != null ? p.creditCents / 100 : null,
          currency: p.currency,
          name: `${u.firstName} ${u.lastName}`,
          email: u.email,
          providerStatus,
          createdAt: p.createdAt,
        };
      }),
    );
  }

  /** Admin : confirme à la main un encaissement que l'admin a vu arriver chez le prestataire. */
  async adminConfirmCollection(id: string) {
    const p = await this.getPayment(id);
    if (p.kind === 'PAYOUT' || p.status === 'SUCCEEDED') throw new BadRequestException('Déjà confirmé ou non applicable');
    if (p.status === 'FAILED') {
      if (p.kind === 'TRANSFER') throw new BadRequestException('Envoi déjà annulé : demandez au client de le refaire');
      await this.db.update(payments).set({ status: 'PENDING' }).where(and(eq(payments.id, id), eq(payments.status, 'FAILED')));
    }
    await this.settleCollection(id, true, undefined, { manualConfirmation: true, at: new Date().toISOString() });
    return { ok: true };
  }

  async reconcileTransfer(transferId: string) {
    const pending = await this.db
      .select()
      .from(payments)
      .where(and(eq(payments.transferId, transferId), eq(payments.status, 'PENDING')));
    let changed = false;
    for (const p of pending) changed = (await this.reconcile(p)) || changed;
    return changed;
  }

  /** Résultat d'un encaissement (webhook, page sandbox ou réponse immédiate). Idempotent. */
  async settleCollection(paymentId: string, ok: boolean, reason?: string, raw?: unknown) {
    let payoutTransferId: string | null = null;
    let notice: [string, 'TRANSFER' | 'WALLET', string, string, string?] | null = null;
    await this.db.transaction(async (tx) => {
      const [p] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for('update');
      if (!p) throw new NotFoundException('Paiement introuvable');
      if (p.status !== 'PENDING' || p.kind === 'PAYOUT') return; // déjà traité
      await tx
        .update(payments)
        .set({ status: ok ? 'SUCCEEDED' : 'FAILED', failureReason: ok ? null : reason ?? 'Paiement refusé', ...(raw ? { raw } : {}) })
        .where(eq(payments.id, p.id));
      if (!ok && p.kind === 'PAYMENT_REQUEST') return; // le client du vendeur peut réessayer depuis la page
      if (!ok) {
        notice = [p.userId, p.kind === 'WALLET_TOPUP' ? 'WALLET' : 'TRANSFER', 'Paiement refusé', reason ?? 'Votre paiement n’a pas abouti. Vous pouvez réessayer.', p.transferId ?? undefined];
        return; // le transfert reste en attente : l'utilisateur peut réessayer
      }

      if (p.kind === 'PAYMENT_REQUEST') {
        const [r] = await tx.select().from(paymentRequests).where(eq(paymentRequests.id, p.requestId!)).for('update');
        if (r.status === 'OPEN') {
          await tx.update(paymentRequests).set({ status: 'PAID', paidAt: new Date() }).where(eq(paymentRequests.id, r.id));
        }
        // Même si le lien était déjà payé ou annulé, l'argent reçu revient au vendeur (rien ne se perd).
        await tx
          .insert(walletEntries)
          .values({ userId: r.merchantId, amountCents: r.amountCents - r.commissionCents, type: 'SALE', sourceId: p.id })
          .onConflictDoNothing();
        const net = ((r.amountCents - r.commissionCents) / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
        notice = [r.merchantId, 'WALLET', 'Paiement reçu 💰', `${r.payerName ?? 'Votre client'} a payé « ${r.description} ». ${net} ajoutés à votre solde.`];
        return;
      }

      if (p.kind === 'WALLET_TOPUP') {
        await tx
          .insert(walletEntries)
          .values({ userId: p.userId, amountCents: p.creditCents ?? (p.currency === 'EUR' ? p.amount : Math.floor((p.amount * 100) / 655.957)), type: 'TOPUP', sourceId: p.id })
          .onConflictDoNothing();
        notice = [p.userId, 'WALLET', 'Wallet rechargé', 'Votre recharge a bien été créditée.'];
        return;
      }

      const [t] = await tx.select().from(transfers).where(eq(transfers.id, p.transferId!)).for('update');
      if (t.status === 'AWAITING_PAYMENT') {
        await tx
          .update(transfers)
          .set({ status: 'PAID', paidAt: new Date(), fundingMethod: p.method as any })
          .where(eq(transfers.id, t.id));
        payoutTransferId = t.id;
        notice = [p.userId, 'TRANSFER', 'Paiement reçu', `Votre envoi ${t.reference} est en route.`, t.id];
      } else {
        // Paiement arrivé sur un transfert annulé ou déjà payé : on crédite le wallet pour ne rien perdre.
        await tx
          .insert(walletEntries)
          .values({ userId: p.userId, amountCents: t.totalCents, type: 'REFUND', sourceId: p.id })
          .onConflictDoNothing();
      }
    });
    if (notice) await this.notifier.notify(...(notice as [string, 'TRANSFER', string, string, string?]));
    if (payoutTransferId) await this.startPayout(payoutTransferId);
  }

  // ---------------- Versement au bénéficiaire ----------------

  async startPayout(transferId: string) {
    const [t] = await this.db.select().from(transfers).where(eq(transfers.id, transferId));
    if (!t || t.status !== 'PAID') return;
    const b = t.beneficiarySnapshot as any;

    if (b.method !== 'MOBILE_MONEY' || !this.provider.supportsPayouts) {
      // Virement bancaire / retrait en espèces / prestataire sans API de versement :
      // le transfert reste « PAID » et apparaît dans la file de traitement manuel (dashboard admin).
      this.logger.warn(`Transfert ${t.reference} : versement manuel requis (${b.method})`);
      return;
    }

    const [payout] = await this.db
      .insert(payments)
      .values({
        userId: t.userId,
        transferId: t.id,
        kind: 'PAYOUT',
        provider: this.provider.name,
        method: 'MOBILE_MONEY',
        amount: minorUnits(t.receiveAmount, t.receiveCurrency),
        currency: t.receiveCurrency,
      })
      .returning();
    await this.db.update(transfers).set({ status: 'PAYOUT_PENDING' }).where(eq(transfers.id, t.id));

    try {
      const res = await this.provider.createPayout({
        paymentId: payout.id,
        amount: minorUnits(t.receiveAmount, t.receiveCurrency),
        currency: t.receiveCurrency,
        phone: b.phone,
        operator: b.operator,
        country: b.country,
        recipientName: `${b.firstName} ${b.lastName}`,
      });
      await this.db.update(payments).set({ providerRef: res.providerRef, raw: res.raw ?? null }).where(eq(payments.id, payout.id));
      if (res.status !== 'PENDING') await this.settlePayout(payout.id, res.status === 'SUCCEEDED');
    } catch (e: any) {
      // La demande n'a pas été acceptée par le prestataire (ex. IP non autorisée) : aucun argent n'est parti.
      // On ne rembourse pas : le transfert revient dans la file de versement manuel de l'admin.
      this.logger.error(`Versement ${t.reference} refusé par le prestataire, passage en manuel : ${e?.message}`);
      await this.db
        .update(payments)
        .set({ status: 'FAILED', failureReason: String(e?.message ?? 'Demande refusée').slice(0, 300) })
        .where(eq(payments.id, payout.id));
      await this.db.update(transfers).set({ status: 'PAID' }).where(eq(transfers.id, t.id));
    }
  }

  /** Résultat d'un versement. En cas d'échec, l'expéditeur est remboursé sur son wallet. */
  async settlePayout(paymentId: string, ok: boolean, reason?: string, raw?: unknown) {
    let done: { userId: string; transferId: string; reference: string; name: string } | null = null;
    await this.db.transaction(async (tx) => {
      const [p] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for('update');
      if (!p || p.kind !== 'PAYOUT' || p.status !== 'PENDING') return;
      await tx
        .update(payments)
        .set({ status: ok ? 'SUCCEEDED' : 'FAILED', failureReason: ok ? null : reason ?? 'Versement échoué', ...(raw ? { raw } : {}) })
        .where(eq(payments.id, p.id));
      const [t] = await tx.select().from(transfers).where(eq(transfers.id, p.transferId!)).for('update');
      done = { userId: t.userId, transferId: t.id, reference: t.reference, name: (t.beneficiarySnapshot as any).firstName };
      if (ok) {
        await tx.update(transfers).set({ status: 'DELIVERED', deliveredAt: new Date() }).where(eq(transfers.id, t.id));
      } else {
        await tx
          .update(transfers)
          .set({ status: 'FAILED', failureReason: reason ?? 'Versement échoué' })
          .where(eq(transfers.id, t.id));
        await tx
          .insert(walletEntries)
          .values({ userId: t.userId, amountCents: t.totalCents, type: 'REFUND', sourceId: t.id })
          .onConflictDoNothing();
      }
    });
    if (done) {
      const d = done as { userId: string; transferId: string; reference: string; name: string };
      await this.notifier.notify(
        d.userId,
        'TRANSFER',
        ok ? `${d.name} a reçu l'argent` : 'Transfert échoué',
        ok ? `Le transfert ${d.reference} est livré.` : `Le transfert ${d.reference} n'a pas pu être versé. Le montant a été remboursé sur votre wallet.`,
        d.transferId,
      );
    }
  }

  /** Clôture manuelle par un administrateur d'un transfert payé (versement fait hors API). */
  async settleManually(transferId: string, ok: boolean, adminId: string, reason?: string) {
    const [t] = await this.db.select().from(transfers).where(eq(transfers.id, transferId));
    if (!t) throw new NotFoundException('Transfert introuvable');
    if (t.status !== 'PAID') throw new BadRequestException('Seul un transfert payé et non encore versé peut être clôturé à la main');
    const [payout] = await this.db
      .insert(payments)
      .values({
        userId: t.userId,
        transferId: t.id,
        kind: 'PAYOUT',
        provider: 'manual',
        providerRef: `admin:${adminId}`,
        method: (t.beneficiarySnapshot as any).method,
        amount: minorUnits(t.receiveAmount, t.receiveCurrency),
        currency: t.receiveCurrency,
      })
      .returning();
    await this.db.update(transfers).set({ status: 'PAYOUT_PENDING' }).where(eq(transfers.id, t.id));
    await this.settlePayout(payout.id, ok, reason);
    this.logger.log(`Transfert ${t.reference} clôturé à la main (${ok ? 'livré' : 'échoué'}) par ${adminId}`);
    return { ok: true };
  }

  // ---------------- Webhooks ----------------

  async handleWebhook(providerName: string, rawBody: Buffer | undefined, headers: Record<string, any>) {
    if (providerName !== this.provider.name || !rawBody) throw new NotFoundException();
    let event;
    try {
      event = await this.provider.parseWebhook(rawBody, headers);
    } catch (e: any) {
      this.logger.warn(`Webhook ${providerName} rejeté : ${e?.message}`);
      throw new UnauthorizedException('Webhook invalide');
    }
    let p: Payment | undefined;
    if (event.paymentId) [p] = await this.db.select().from(payments).where(eq(payments.id, event.paymentId));
    if (!p && event.providerRef) {
      [p] = await this.db
        .select()
        .from(payments)
        .where(and(eq(payments.provider, providerName), eq(payments.providerRef, event.providerRef)));
    }
    if (!p && event.providerRef && this.provider.fetchStatus) {
      // Paiement par page hébergée : le webhook porte l'id de la transaction, pas celui de la session.
      const candidates = await this.db
        .select()
        .from(payments)
        .where(and(eq(payments.provider, providerName), eq(payments.status, 'PENDING'), eq(payments.method, 'CARD')))
        .limit(50);
      for (const c of candidates) {
        if (!c.providerRef) continue;
        const r = await this.provider
          .fetchStatus({ kind: c.kind, method: c.method, providerRef: c.providerRef })
          .catch(() => null);
        if (r?.transactionId === event.providerRef) {
          p = c;
          break;
        }
      }
    }
    if (!p) {
      this.logger.warn(`Webhook ${providerName} : paiement inconnu ${event.paymentId ?? event.providerRef}`);
      return { received: true };
    }
    if (event.status === 'PENDING') return { received: true };
    let ok = event.status === 'SUCCEEDED';
    // Double contrôle : avant de créditer, on redemande le statut réel au prestataire.
    // Même si le secret du webhook fuitait, un faux « paiement réussi » ne passerait pas.
    if (ok && p.providerRef && this.provider.fetchStatus) {
      const real = await this.provider.fetchStatus({ kind: p.kind, method: p.method, providerRef: p.providerRef }).catch(() => null);
      if (!real || real.status === 'PENDING') {
        this.logger.warn(`Webhook ${providerName} : succès annoncé pour ${p.id} mais non confirmé par le prestataire, ignoré`);
        return { received: true };
      }
      ok = real.status === 'SUCCEEDED';
    }
    if (p.kind === 'PAYOUT') await this.settlePayout(p.id, ok, event.reason, event.raw);
    else await this.settleCollection(p.id, ok, event.reason, event.raw);
    return { received: true };
  }
}

export function publicPayment(p: Payment) {
  const { raw, provider, providerRef, ...rest } = p;
  return rest;
}
