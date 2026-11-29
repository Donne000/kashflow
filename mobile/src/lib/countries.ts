/** Pays de résidence proposés à l'inscription (côté envoi, Europe). */
export const RESIDENCE_COUNTRIES = [
  { code: 'FR', name: 'France', flag: '🇫🇷', dial: '+33' },
  { code: 'BE', name: 'Belgique', flag: '🇧🇪', dial: '+32' },
  { code: 'IT', name: 'Italie', flag: '🇮🇹', dial: '+39' },
  { code: 'ES', name: 'Espagne', flag: '🇪🇸', dial: '+34' },
  { code: 'DE', name: 'Allemagne', flag: '🇩🇪', dial: '+49' },
  { code: 'CH', name: 'Suisse', flag: '🇨🇭', dial: '+41' },
  { code: 'LU', name: 'Luxembourg', flag: '🇱🇺', dial: '+352' },
  { code: 'NL', name: 'Pays-Bas', flag: '🇳🇱', dial: '+31' },
  { code: 'PT', name: 'Portugal', flag: '🇵🇹', dial: '+351' },
  { code: 'GB', name: 'Royaume-Uni', flag: '🇬🇧', dial: '+44' },
] as const;

export type ResidenceCountry = (typeof RESIDENCE_COUNTRIES)[number];

/** Construit un numéro E.164 : « 06 12 34 56 21 » + « +33 » → « +33612345621 » */
export function toE164(local: string, dial: string): string {
  const digits = local.replace(/\D/g, '');
  if (local.trim().startsWith('+')) return '+' + digits;
  return dial + digits.replace(/^0+/, '');
}
