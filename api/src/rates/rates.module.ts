import { BadRequestException, Controller, Get, Module, Query } from '@nestjs/common';

/**
 * Corridors et taux de change.
 * Le franc CFA (XOF) est arrimé à l'euro : 1 EUR = 655,957 XOF (taux fixe officiel).
 * Pour NGN/GHS, brancher plus tard un fournisseur de taux en temps réel.
 */
export const CORRIDORS = [
  { country: 'BJ', name: 'Bénin', currency: 'XOF', methods: ['MOBILE_MONEY', 'BANK'], operators: ['MTN', 'MOOV', 'CELTIIS'] },
  { country: 'CI', name: "Côte d'Ivoire", currency: 'XOF', methods: ['MOBILE_MONEY', 'BANK'], operators: ['ORANGE', 'MTN', 'MOOV', 'WAVE'] },
  { country: 'SN', name: 'Sénégal', currency: 'XOF', methods: ['MOBILE_MONEY', 'CASH'], operators: ['ORANGE', 'WAVE', 'FREE'] },
  { country: 'TG', name: 'Togo', currency: 'XOF', methods: ['MOBILE_MONEY'], operators: ['TMONEY', 'MOOV'] },
  { country: 'NG', name: 'Nigeria', currency: 'NGN', methods: ['BANK'], operators: [] },
] as const;

const FIXED_RATES: Record<string, number> = { XOF: 655.957 };
const FEE_EUR = 1.99;
export const MIN_EUR = 10;
export const MAX_EUR = 2000;

export function quote(amountEur: number, currency: string) {
  const rate = FIXED_RATES[currency];
  if (!rate) throw new BadRequestException(`Devise ${currency} pas encore disponible`);
  if (!(amountEur >= MIN_EUR && amountEur <= MAX_EUR)) {
    throw new BadRequestException(`Montant entre ${MIN_EUR} € et ${MAX_EUR} €`);
  }
  const received = Math.round(amountEur * rate); // le XOF n'a pas de centimes
  return {
    sendAmount: amountEur,
    sendCurrency: 'EUR',
    receiveAmount: received,
    receiveCurrency: currency,
    rate,
    fee: FEE_EUR,
    totalDebited: Math.round((amountEur + FEE_EUR) * 100) / 100,
    estimatedDelivery: 'Quelques minutes',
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
