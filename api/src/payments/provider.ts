/**
 * Interface commune aux prestataires de paiement.
 * - « sandbox » : prestataire simulé intégré (démo, tests, développement).
 * - « ikeepay » : encaissement réel via l'API iKeePay.
 * Le choix se fait avec la variable PAYMENT_PROVIDER.
 */

export type CollectionMethod = 'MOBILE_MONEY' | 'CARD';

export interface CollectionRequest {
  paymentId: string; // notre identifiant, renvoyé par le prestataire dans le webhook
  amount: number; // centimes pour EUR, unités pour XOF
  currency: string;
  method: CollectionMethod;
  phone?: string; // Mobile Money : numéro E.164 du payeur
  operator?: string; // MTN, MOOV, ORANGE, WAVE…
  customer: { firstName: string; lastName: string; email: string; phone: string };
  description: string;
}

export interface StatusQuery {
  kind: 'TRANSFER' | 'WALLET_TOPUP' | 'PAYOUT' | 'PAYMENT_REQUEST';
  method: string;
  providerRef: string;
}

export interface CollectionResult {
  providerRef: string | null;
  /** PENDING : en attente de validation (USSD ou page de paiement) */
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  checkoutUrl?: string | null;
  raw?: unknown;
}

export interface PayoutRequest {
  paymentId: string;
  amount: number; // unités de la devise de réception (XOF)
  currency: string;
  phone: string;
  operator: string;
  country: string;
  recipientName: string;
}

export interface WebhookEvent {
  paymentId?: string; // notre identifiant si le prestataire le renvoie
  providerRef?: string;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  reason?: string;
  raw: unknown;
}

export interface PaymentProvider {
  readonly name: string;
  readonly supportsPayouts: boolean;
  createCollection(req: CollectionRequest): Promise<CollectionResult>;
  createPayout(req: PayoutRequest): Promise<CollectionResult>;
  /** Vérifie l'authenticité du webhook et en extrait l'événement. Lève une erreur si invalide. */
  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): Promise<WebhookEvent>;
  /** Interroge le prestataire sur l'état réel d'une opération (filet de sécurité si un webhook se perd). */
  fetchStatus?(
    q: StatusQuery,
  ): Promise<{ status: WebhookEvent['status']; transactionId?: string | null; reason?: string; rawStatus?: string }>;
}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
