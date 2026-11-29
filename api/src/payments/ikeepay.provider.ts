import { Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import {
  CollectionRequest,
  CollectionResult,
  PaymentProvider,
  PayoutRequest,
  WebhookEvent,
} from './provider';

/**
 * Prestataire iKeePay.
 *
 * Construit à partir de l'exemple publié sur ikeepay.com :
 *   POST /api/v1/payments   Authorization: Bearer <API_KEY>
 *   { amount, currency, payment_method, provider, phone, callback_url }
 *
 * ⚠️ À VALIDER avec la documentation développeur du tableau de bord iKeePay :
 *   - noms exacts des champs de la réponse (id, statut, lien de paiement) ;
 *   - endpoint de consultation du statut ;
 *   - en-tête et méthode de signature des webhooks ;
 *   - existence d'une API de versement (payout).
 * Tout ce qui est incertain est isolé dans ce fichier et paramétrable par variables d'environnement.
 */
export class IkeepayProvider implements PaymentProvider {
  readonly name = 'ikeepay';
  readonly supportsPayouts = process.env.IKEEPAY_PAYOUTS_ENABLED === 'true';
  private readonly logger = new Logger('IkeepayProvider');
  private readonly baseUrl = (process.env.IKEEPAY_BASE_URL || 'https://ikeepay.com').replace(/\/$/, '');
  private readonly apiKey = process.env.IKEEPAY_API_KEY ?? '';
  private readonly webhookSecret = process.env.IKEEPAY_WEBHOOK_SECRET ?? '';
  private readonly signatureHeader = (process.env.IKEEPAY_SIGNATURE_HEADER || 'x-ikeepay-signature').toLowerCase();

  constructor(private readonly publicApiUrl: string) {
    if (!this.apiKey) throw new Error('IKEEPAY_API_KEY manquant');
  }

  private async request(path: string, init: { method: string; body?: unknown }) {
    const res = await fetch(this.baseUrl + path, {
      method: init.method,
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    const body: any = await res.json().catch(() => null);
    if (!res.ok) {
      this.logger.warn(`iKeePay ${init.method} ${path} → ${res.status} ${JSON.stringify(body)}`);
      throw new Error(body?.message ?? `iKeePay a répondu ${res.status}`);
    }
    return body;
  }

  private static pick(obj: any, ...keys: string[]) {
    const src = obj?.data ?? obj;
    for (const k of keys) if (src?.[k] != null) return src[k];
    return null;
  }

  static mapStatus(s: unknown): WebhookEvent['status'] {
    const v = String(s ?? '').toLowerCase();
    if (['success', 'successful', 'succeeded', 'completed', 'paid', 'approved'].includes(v)) return 'SUCCEEDED';
    if (['failed', 'failure', 'cancelled', 'canceled', 'rejected', 'expired', 'declined'].includes(v)) return 'FAILED';
    return 'PENDING';
  }

  async createCollection(req: CollectionRequest): Promise<CollectionResult> {
    const body = await this.request('/api/v1/payments', {
      method: 'POST',
      body: {
        amount: req.currency === 'EUR' ? req.amount / 100 : req.amount,
        currency: req.currency,
        payment_method: req.method === 'CARD' ? 'card' : 'mobile_money',
        provider: req.operator,
        phone: req.phone?.replace('+', ''),
        reference: req.paymentId,
        description: req.description,
        customer: req.customer,
        callback_url: `${this.publicApiUrl}/webhooks/ikeepay`,
      },
    });
    return {
      providerRef: IkeepayProvider.pick(body, 'id', 'transaction_id', 'reference', 'token'),
      status: IkeepayProvider.mapStatus(IkeepayProvider.pick(body, 'status', 'payment_status')),
      checkoutUrl: IkeepayProvider.pick(body, 'payment_url', 'checkout_url', 'redirect_url', 'url'),
      raw: body,
    };
  }

  async createPayout(req: PayoutRequest): Promise<CollectionResult> {
    if (!this.supportsPayouts) throw new Error('Versements iKeePay non activés');
    const body = await this.request(process.env.IKEEPAY_PAYOUT_PATH || '/api/v1/payouts', {
      method: 'POST',
      body: {
        amount: req.amount,
        currency: req.currency,
        payment_method: 'mobile_money',
        provider: req.operator,
        phone: req.phone.replace('+', ''),
        country: req.country,
        reference: req.paymentId,
        beneficiary_name: req.recipientName,
        callback_url: `${this.publicApiUrl}/webhooks/ikeepay`,
      },
    });
    return {
      providerRef: IkeepayProvider.pick(body, 'id', 'transaction_id', 'reference'),
      status: IkeepayProvider.mapStatus(IkeepayProvider.pick(body, 'status')),
      raw: body,
    };
  }

  async parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>) {
    if (!this.webhookSecret) throw new Error('IKEEPAY_WEBHOOK_SECRET manquant');
    const received = String(headers[this.signatureHeader] ?? '').replace(/^sha256=/, '');
    const expected = createHmac('sha256', this.webhookSecret).update(rawBody).digest('hex');
    const a = Buffer.from(received, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new Error('Signature de webhook invalide');

    const payload = JSON.parse(rawBody.toString('utf8'));
    return {
      paymentId: IkeepayProvider.pick(payload, 'reference', 'merchant_reference', 'merchant_transaction_id') ?? undefined,
      providerRef: IkeepayProvider.pick(payload, 'id', 'transaction_id', 'token') ?? undefined,
      status: IkeepayProvider.mapStatus(IkeepayProvider.pick(payload, 'status', 'payment_status', 'transfer_status')),
      reason: IkeepayProvider.pick(payload, 'message', 'status_message', 'reason') ?? undefined,
      raw: payload,
    };
  }
}
