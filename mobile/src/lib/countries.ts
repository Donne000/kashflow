import { ALL_COUNTRIES } from './all-countries';

export type Country = { code: string; name: string; flag: string; dial: string };

/** Pays proposés en tête de liste à l'inscription. */
const SUGGESTED = ['BJ', 'CI', 'SN', 'TG', 'FR', 'BE', 'CM', 'US', 'CA', 'GB'];

/** Tous les pays du monde (noms en français), suggestions en premier. */
export const RESIDENCE_COUNTRIES: (Country & { region: string })[] = [
  ...SUGGESTED.map((c) => ({ ...(ALL_COUNTRIES.find((x) => x.code === c) as Country), region: 'Suggestions' })),
  ...ALL_COUNTRIES.filter((c) => !SUGGESTED.includes(c.code)).map((c) => ({ ...c, region: 'Tous les pays' })),
];

export function countryByCode(code: string): Country | undefined {
  return ALL_COUNTRIES.find((c) => c.code === code);
}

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
