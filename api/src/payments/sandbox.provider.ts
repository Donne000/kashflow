import { Logger } from '@nestjs/common';
import {
  CollectionRequest,
  CollectionResult,
  PaymentProvider,
  PayoutRequest,
  WebhookEvent,
} from './provider';

/**
 * Prestataire simulé : aucun argent ne circule.
 * - Encaissement : renvoie une page de paiement de démonstration (/v1/sandbox/pay/:id)
 *   où l'on choisit « paiement réussi » ou « paiement refusé ».
 * - Versement : réussit automatiquement quelques secondes plus tard.
 */
export class SandboxProvider implements PaymentProvider {
  readonly name = 'sandbox';
  readonly supportsPayouts = true;
  private readonly logger = new Logger('SandboxProvider');

  constructor(
    private readonly publicApiUrl: string,
    private readonly onPayoutSettled: (paymentId: string, ok: boolean) => Promise<void>,
  ) {}

  async createCollection(req: CollectionRequest): Promise<CollectionResult> {
    return {
      providerRef: `SBX-${req.paymentId}`,
      status: 'PENDING',
      checkoutUrl: `${this.publicApiUrl}/sandbox/pay/${req.paymentId}`,
    };
  }

  async createPayout(req: PayoutRequest): Promise<CollectionResult> {
    const delay = Number(process.env.SANDBOX_PAYOUT_DELAY_MS ?? 3000);
    // Un numéro se terminant par 0000 simule un échec de versement.
    const ok = !req.phone.endsWith('0000');
    setTimeout(() => {
      this.onPayoutSettled(req.paymentId, ok).catch((e) => this.logger.error(e));
    }, delay);
    return { providerRef: `SBX-PO-${req.paymentId}`, status: 'PENDING' };
  }

  async parseWebhook(): Promise<WebhookEvent> {
    throw new Error('Le prestataire sandbox n’utilise pas de webhook externe');
  }
}
