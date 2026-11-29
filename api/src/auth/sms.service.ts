import { Injectable, Logger } from '@nestjs/common';

/**
 * Envoi des SMS (codes OTP).
 * - SMS_PROVIDER=console (par défaut) : le code est affiché dans les logs du serveur (développement).
 * - Brancher ici un vrai fournisseur (Twilio, Africa's Talking, Orange SMS API…) pour la production.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger('SMS');

  async send(to: string, message: string): Promise<void> {
    const provider = process.env.SMS_PROVIDER ?? 'console';
    if (provider === 'console') {
      this.logger.log(`[DEV] SMS vers ${to} : ${message}`);
      return;
    }
    throw new Error(`Fournisseur SMS "${provider}" non configuré`);
  }
}
