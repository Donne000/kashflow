/** Pays de résidence proposés à l'inscription : Afrique de l'Ouest et centrale, puis Europe. */
export const RESIDENCE_COUNTRIES = [
  // Afrique
  { code: 'BJ', name: 'Bénin', flag: '🇧🇯', dial: '+229', region: 'Afrique' },
  { code: 'CI', name: "Côte d'Ivoire", flag: '🇨🇮', dial: '+225', region: 'Afrique' },
  { code: 'SN', name: 'Sénégal', flag: '🇸🇳', dial: '+221', region: 'Afrique' },
  { code: 'TG', name: 'Togo', flag: '🇹🇬', dial: '+228', region: 'Afrique' },
  { code: 'BF', name: 'Burkina Faso', flag: '🇧🇫', dial: '+226', region: 'Afrique' },
  { code: 'ML', name: 'Mali', flag: '🇲🇱', dial: '+223', region: 'Afrique' },
  { code: 'NE', name: 'Niger', flag: '🇳🇪', dial: '+227', region: 'Afrique' },
  { code: 'GN', name: 'Guinée', flag: '🇬🇳', dial: '+224', region: 'Afrique' },
  { code: 'CM', name: 'Cameroun', flag: '🇨🇲', dial: '+237', region: 'Afrique' },
  { code: 'GA', name: 'Gabon', flag: '🇬🇦', dial: '+241', region: 'Afrique' },
  { code: 'CG', name: 'Congo', flag: '🇨🇬', dial: '+242', region: 'Afrique' },
  { code: 'CD', name: 'RD Congo', flag: '🇨🇩', dial: '+243', region: 'Afrique' },
  { code: 'NG', name: 'Nigeria', flag: '🇳🇬', dial: '+234', region: 'Afrique' },
  { code: 'GH', name: 'Ghana', flag: '🇬🇭', dial: '+233', region: 'Afrique' },
  { code: 'MA', name: 'Maroc', flag: '🇲🇦', dial: '+212', region: 'Afrique' },
  // Europe
  { code: 'FR', name: 'France', flag: '🇫🇷', dial: '+33', region: 'Europe' },
  { code: 'BE', name: 'Belgique', flag: '🇧🇪', dial: '+32', region: 'Europe' },
  { code: 'IT', name: 'Italie', flag: '🇮🇹', dial: '+39', region: 'Europe' },
  { code: 'ES', name: 'Espagne', flag: '🇪🇸', dial: '+34', region: 'Europe' },
  { code: 'DE', name: 'Allemagne', flag: '🇩🇪', dial: '+49', region: 'Europe' },
  { code: 'CH', name: 'Suisse', flag: '🇨🇭', dial: '+41', region: 'Europe' },
  { code: 'LU', name: 'Luxembourg', flag: '🇱🇺', dial: '+352', region: 'Europe' },
  { code: 'NL', name: 'Pays-Bas', flag: '🇳🇱', dial: '+31', region: 'Europe' },
  { code: 'PT', name: 'Portugal', flag: '🇵🇹', dial: '+351', region: 'Europe' },
  { code: 'GB', name: 'Royaume-Uni', flag: '🇬🇧', dial: '+44', region: 'Europe' },
] as const;

export type ResidenceCountry = (typeof RESIDENCE_COUNTRIES)[number];

/**
 * Construit un numéro E.164.
 * « 06 12 34 56 21 » + « +33 » → « +33612345621 »
 * Au Bénin et en Côte d'Ivoire, les numéros à 10 chiffres gardent leur 0 initial :
 * « 01 46 97 25 65 » + « +229 » → « +2290146972565 »
 */
const KEEP_LEADING_ZERO = ['+229', '+225'];
export function toE164(local: string, dial: string): string {
  const digits = local.replace(/\D/g, '');
  if (local.trim().startsWith('+')) return '+' + digits;
  if (KEEP_LEADING_ZERO.includes(dial) && digits.length === 10) return dial + digits;
  return dial + digits.replace(/^0+/, '');
}
