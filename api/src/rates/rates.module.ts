import { BadRequestException, Controller, Get, Module, Query } from '@nestjs/common';

/**
 * Corridors et taux de change.
 * Le franc CFA (XOF) est arrimé à l'euro : 1 EUR = 655,957 XOF (taux fixe officiel).
 * Pour NGN, brancher plus tard un fournisseur de taux en temps réel.
 */
export const CORRIDORS = [
  { country: 'BJ', name: 'Bénin', currency: 'XOF', dial: '+229', methods: ['MOBILE_MONEY', 'BANK', 'CASH'], operators: ['MTN', 'MOOV', 'CELTIIS'] },
  { country: 'CI', name: "Côte d'Ivoire", currency: 'XOF', dial: '+225', methods: ['MOBILE_MONEY', 'BANK'], operators: ['ORANGE', 'MTN', 'MOOV', 'WAVE'] },
  { country: 'SN', name: 'Sénégal', currency: 'XOF', dial: '+221', methods: ['MOBILE_MONEY', 'CASH'], operators: ['ORANGE', 'WAVE', 'FREE'] },
  { country: 'TG', name: 'Togo', currency: 'XOF', dial: '+228', methods: ['MOBILE_MONEY'], operators: ['TMONEY', 'MOOV'] },
  { country: 'NG', name: 'Nigeria', currency: 'NGN', dial: '+234', methods: ['BANK'], operators: [] },
] as const;

export const XOF_PER_EUR = 655.957;
const FIXED_RATES: Record<string, number> = { XOF: XOF_PER_EUR };
export const FEE_CENTS = 199;
export const MIN_CENTS = 1_000;
export const MAX_CENTS = 200_000;
export const MONTHLY_LIMIT_CENTS = 1_000_000;

export function corridorFor(country: string) {
  return CORRIDORS.find((c) => c.country === country);
}

/** Devis en centimes d'euro (aucun calcul monétaire en virgule flottante côté stockage). */
export function quoteCents(sendCents: number, currency: string) {
  const rate = FIXED_RATES[currency];
  if (!rate) throw new BadRequestException(`Devise ${currency} pas encore disponible`);
  if (!Number.isInteger(sendCents) || sendCents < MIN_CENTS || sendCents > MAX_CENTS) {
    throw new BadRequestException(`Montant entre ${MIN_CENTS / 100} € et ${MAX_CENTS / 100} €`);
  }
  return {
    sendCents,
    feeCents: FEE_CENTS,
    totalCents: sendCents + FEE_CENTS,
    rate,
    // Le XOF n'a pas de centimes : arrondi à l'unité.
    receiveAmount: Math.round((sendCents * rate) / 100),
    receiveCurrency: currency,
  };
}

/** Conversion d'un montant en centimes d'euro vers des francs CFA (paiement Mobile Money). */
export function eurCentsToXof(cents: number) {
  return Math.ceil((cents * XOF_PER_EUR) / 100);
}

export function toEuroCents(amount: number) {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    throw new BadRequestException('Montant invalide');
  }
  return Math.round(amount * 100);
}

export function quote(amountEur: number, currency: string) {
  const q = quoteCents(toEuroCents(amountEur), currency);
  return {
    sendAmount: q.sendCents / 100,
    sendCurrency: 'EUR',
    receiveAmount: q.receiveAmount,
    receiveCurrency: q.receiveCurrency,
    rate: q.rate,
    fee: q.feeCents / 100,
    totalDebited: q.totalCents / 100,
    estimatedDelivery: 'Quelques minutes',
    limits: { min: MIN_CENTS / 100, max: MAX_CENTS / 100 },
  };
}

@Controller()
export class RatesController {
  @Get('corridors')
  corridors() {
    return CORRIDORS;
  }

  @Get('quote')
  getQuote(@Query('amount') amount: string, @Query('currency') currency = 'XOF') {
    return quote(Number(amount), currency.toUpperCase());
  }
}

@Module({ controllers: [RatesController] })
export class RatesModule {}
