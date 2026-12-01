import { Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import {
  CollectionRequest,
  CollectionResult,
  PaymentProvider,
  PayoutRequest,
  StatusQuery,
  WebhookEvent,
} from './provider';

/**
 * Prestataire SasPay — https://docs.saspay.me
 *
 * - Mobile Money : POST /payments/softpay/ (push sur le téléphone, ou checkout_url pour Wave/Orange…)
 * - Carte : POST /checkout-sessions/ (page de paiement hébergée)
 * - Versement au bénéficiaire : POST /payouts/initialize/
 * - Statut : /payments/{id}/verify/, /checkout-sessions/{id}/status/, /payouts/{id}/verify/
 * - Webhooks : HMAC-SHA256 hex de « timestamp.corps_brut », en-têtes X-Webhook-Signature / X-Webhook-Timestamp
 *
 * Toutes les réponses sont enveloppées : { success, data, code }.
 */

const DIAL_TO_COUNTRY: Record<string, string> = {
  '229': 'BJ', '225': 'CI', '221': 'SN', '228': 'TG', '226': 'BF', '223': 'ML', '227': 'NE', '237': 'CM', '234': 'NG',
};
const COUNTRY_DIAL: Record<string, string> = Object.fromEntries(
  Object.entries(DIAL_TO_COUNTRY).map(([d, c]) => [c, d]),
);

export function countryFromPhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  for (const dial of Object.keys(DIAL_TO_COUNTRY)) if (digits.startsWith(dial)) return DIAL_TO_COUNTRY[dial];
  return null;
}

/** Code réseau SasPay : « opérateur_pays » (ex. mtn_bj). Surchargeable via SASPAY_NETWORK_MAP (JSON). */
export function networkCode(operator: string, country: string): string {
  const overrides: Record<string, string> = JSON.parse(process.env.SASPAY_NETWORK_MAP || '{}');
  const key = `${operator}_${country}`.toUpperCase();
  return overrides[key] ?? `${operator}_${country}`.toLowerCase();
}

/** Numéro local attendu pour recipient.msisdn (sans indicatif) : +2290197454512 → 0197454512 */
export function localMsisdn(phone: string, country: string): string {
  const digits = phone.replace(/\D/g, '');
  const dial = COUNTRY_DIAL[country];
  return dial && digits.startsWith(dial) ? digits.slice(dial.length) : digits;
}

export function mapSaspayStatus(s: unknown): WebhookEvent['status'] {
  const v = String(s ?? '').toUpperCase();
  if (['SUCCESS', 'SUCCESSFUL', 'PAID', 'COMPLETED', 'COMPLETE', 'SUCCEEDED', 'APPROVED', 'CONFIRMED', 'VALIDATED'].includes(v)) return 'SUCCEEDED';
  if (['FAILED', 'FAILURE', 'CANCELLED', 'CANCELED', 'EXPIRED', 'REJECTED', 'DECLINED', 'ERROR'].includes(v)) return 'FAILED';
  return 'PENDING';
}

const money = (n: number) => n.toFixed(2);

export class SaspayProvider implements PaymentProvider {
  readonly name = 'saspay';
  readonly supportsPayouts = process.env.SASPAY_PAYOUTS_ENABLED !== 'false';
  private readonly logger = new Logger('SaspayProvider');
  private readonly key = process.env.SASPAY_SECRET_KEY ?? '';
  private readonly webhookSecret = process.env.SASPAY_WEBHOOK_SECRET ?? '';
  private readonly baseUrl: string;

  constructor(
    private readonly appReturnUrl: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    if (!/^sk_(test|live)_/.test(this.key)) throw new Error('SASPAY_SECRET_KEY manquant ou invalide (sk_test_… ou sk_live_…)');
    this.baseUrl = (
      process.env.SASPAY_BASE_URL ||
      (this.key.startsWith('sk_test_') ? 'https://sandbox-api.saspay.me/api/v1' : 'https://api.saspay.me/api/v1')
    ).replace(/\/$/, '');
  }

  private async request(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<any> {
    const res = await this.fetchImpl(this.baseUrl + path, {
      method,
      headers: {
        authorization: `Bearer ${this.key}`,
        accept: 'application/json',
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(25_000),
    });
    const json: any = await res.json().catch(() => null);
    if (!res.ok || json?.success === false) {
      const code = json?.data?.code ?? json?.code ?? res.status;
      const msg = json?.data?.detail ?? json?.data?.message ?? json?.message ?? `HTTP ${res.status}`;
      this.logger.warn(`SasPay ${method} ${path} → ${res.status} ${JSON.stringify(json)}`);
      throw new Error(`SasPay ${code} : ${msg}`);
    }
    return json?.data ?? json;
  }

  async createCollection(req: CollectionRequest): Promise<CollectionResult> {
    // SasPay encaisse en monnaie locale : on facture en F CFA.
    const amount = req.currency === 'EUR' ? req.amount / 100 : req.amount;

    if (req.method === 'MOBILE_MONEY') {
      const country = countryFromPhone(req.phone!);
      if (!country) throw new Error('Pays du numéro Mobile Money non pris en charge');
      const data = await this.request(
        'POST',
        '/payments/softpay/',
        {
          amount: money(amount),
          currency: req.currency,
          country,
          network: networkCode(req.operator!, country),
          description: req.description,
          customer: {
            email: req.customer.email,
            first_name: req.customer.firstName,
            last_name: req.customer.lastName,
            phone: req.phone,
          },
          metadata: { kashflow_payment_id: req.paymentId },
          return_url: this.appReturnUrl,
          fee_charge_mode: process.env.SASPAY_PAYIN_FEE_MODE || undefined,
        },
        req.paymentId,
      );
      return {
        providerRef: data.id,
        status: mapSaspayStatus(data.status),
        checkoutUrl: data.checkout_url || null,
        raw: data,
      };
    }

    // Carte (et tout autre moyen) : page de paiement hébergée, le client choisit sur place.
    const data = await this.request('POST', '/checkout-sessions/', {
      amount: money(amount),
      currency: req.currency,
      description: req.description,
      customer_email: req.customer.email,
      customer_name: `${req.customer.firstName} ${req.customer.lastName}`,
      return_url: this.appReturnUrl,
    });
    return { providerRef: data.id, status: mapSaspayStatus(data.status), checkoutUrl: data.checkout_url, raw: data };
  }

  async createPayout(req: PayoutRequest): Promise<CollectionResult> {
    const data = await this.request(
      'POST',
      '/payouts/initialize/',
      {
        amount: money(req.amount),
        currency: req.currency,
        country: req.country,
        method: networkCode(req.operator, req.country),
        recipient: { msisdn: localMsisdn(req.phone, req.country) },
        customer: { phone: req.phone, first_name: req.recipientName.split(' ')[0], last_name: req.recipientName.split(' ').slice(1).join(' ') || undefined },
        description: `KASHFLOW ${req.paymentId}`,
        metadata: { kashflow_payment_id: req.paymentId },
        // Le bénéficiaire reçoit le montant exact annoncé : les frais du versement sont à la charge de KASHFLOW.
        fee_charge_mode: process.env.SASPAY_PAYOUT_FEE_MODE || 'ADD_ON',
      },
      req.paymentId,
    );
    return { providerRef: data.id, status: mapSaspayStatus(data.status ?? 'PENDING'), raw: data };
  }

  async fetchStatus(q: StatusQuery) {
    // Le statut peut être à la racine ou dans un sous-objet selon l'endpoint : on cherche partout.
    const pick = (d: any, ...keys: string[]) => {
      for (const k of keys) {
        const v = d?.[k] ?? d?.transaction?.[k] ?? d?.payment?.[k] ?? d?.payout?.[k];
        if (v != null && v !== '') return String(v);
      }
      return '';
    };
    if (q.kind === 'PAYOUT') {
      const d = await this.request('GET', `/payouts/${q.providerRef}/verify/`);
      const raw = pick(d, 'status', 'payout_status', 'state');
      return { status: mapSaspayStatus(raw), rawStatus: raw };
    }
    if (q.method === 'CARD') {
      const d = await this.request('GET', `/checkout-sessions/${q.providerRef}/status/`);
      const raw = pick(d, 'transaction_status', 'payment_status', 'status', 'state');
      return { status: mapSaspayStatus(raw), rawStatus: raw, transactionId: d.transaction_id ?? d.transaction?.id ?? null };
    }
    const d = await this.request('GET', `/payments/${q.providerRef}/verify/`);
    const raw = pick(d, 'status', 'payment_status', 'transaction_status', 'state');
    return { status: mapSaspayStatus(raw), rawStatus: raw };
  }

  async parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): Promise<WebhookEvent> {
    if (!this.webhookSecret) throw new Error('SASPAY_WEBHOOK_SECRET manquant');
    const sig = String(headers['x-webhook-signature'] ?? '');
    const ts = String(headers['x-webhook-timestamp'] ?? '');
    if (!/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300) throw new Error('Horodatage invalide ou expiré');
    const expected = createHmac('sha256', this.webhookSecret).update(`${ts}.`).update(rawBody).digest('hex');
    const a = Buffer.from(sig.toLowerCase(), 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new Error('Signature invalide');

    const payload = JSON.parse(rawBody.toString('utf8'));
    const event = String(payload.event ?? '');
    const data = payload.data ?? {};
    if (!event.startsWith('transaction.')) return { status: 'PENDING', raw: payload }; // autres événements ignorés
    return {
      providerRef: data.id,
      paymentId: data.metadata?.kashflow_payment_id,
      status: mapSaspayStatus(data.status),
      reason: data.status_message ?? data.message ?? undefined,
      raw: payload,
    };
  }
}
