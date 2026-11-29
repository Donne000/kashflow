import { randomBytes } from 'crypto';

/** Identifiant court, triable dans le temps : horodatage base36 + 10 caractères aléatoires. */
export function createId(): string {
  return Date.now().toString(36) + randomBytes(8).toString('base64url').slice(0, 10);
}
