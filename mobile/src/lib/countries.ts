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

/**
 * Pays correspondant à un numéro tapé au format international (« +229… », « 00229… »).
 * Prend l'indicatif le plus long qui correspond ; +1 → États-Unis par défaut.
 */
export function countryFromDial(input: string): Country | undefined {
  const t = input.trim();
  if (!t.startsWith('+') && !t.startsWith('00')) return undefined;
  const digits = '+' + t.replace(/^00/, '').replace(/\D/g, '');
  let best: Country | undefined;
  for (const c of ALL_COUNTRIES) {
    if (digits.startsWith(c.dial) && (!best || c.dial.length > best.dial.length)) best = c;
  }
  if (best?.dial === '+1') return ALL_COUNTRIES.find((c) => c.code === 'US');
  return best;
}

/** Enlève l'indicatif d'un numéro international pour l'afficher à côté du sélecteur de pays. */
export function stripDial(input: string, dial: string): string {
  const t = input.trim().replace(/^00/, '+');
  const compact = t.replace(/[\s.-]/g, '');
  return compact.startsWith(dial) ? compact.slice(dial.length) : input;
}

/** Pays où l'on peut payer ou recevoir en Mobile Money (doit suivre l'API). */
export const MOBILE_MONEY_COUNTRIES = ['BJ', 'CI', 'SN', 'TG', 'CM', 'BF'];

/** Numéro Mobile Money complet du payeur à partir du numéro saisi et de son pays. */
export function payerE164(local: string, countryCode: string) {
  const c = countryByCode(countryCode);
  return c ? toE164(local, c.dial) : local;
}
