import { BadRequestException, Controller, Get, Global, Injectable, Logger, Module, Query } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { Db, InjectDb } from '../db/db.module';
import { settings } from '../db/schema';
import { WORLD } from './world';

/**
 * Pays, moyens de paiement, taux de change et frais.
 *
 * - Envoi possible vers tous les pays du monde.
 * - Réception Mobile Money là où SasPay la propose ; virement bancaire partout (versé à la main par l'admin
 *   quand le prestataire ne sait pas le faire).
 * - Frais = commission KASHFLOW (réglable dans l'admin) + frais réels du moyen de paiement choisi,
 *   pour que la commission arrive nette sur le compte.
 */

/** Pays où le Mobile Money est disponible (encaissement et versement via SasPay) et frais d'encaissement SasPay. */
export const MOBILE_MONEY: Record<string, { operators: string[]; payinPct: number }> = {
  BJ: { operators: ['MTN', 'MOOV', 'CELTIIS'], payinPct: 2.2 },
  CI: { operators: ['ORANGE', 'MTN', 'MOOV', 'WAVE'], payinPct: 1.8 },
  SN: { operators: ['ORANGE', 'WAVE', 'FREE'], payinPct: 2.25 },
  TG: { operators: ['TMONEY', 'MOOV'], payinPct: 2.25 },
  CM: { operators: ['MTN', 'ORANGE'], payinPct: 1.75 },
  BF: { operators: ['ORANGE', 'MOOV'], payinPct: 3 },
};
/** Retrait en espèces chez un agent partenaire (versé à la main). */
const CASH_COUNTRIES = ['BJ', 'SN'];

/** Frais du prestataire : Mobile Money = % du pays + ~100 F CFA fixes ; carte = 5 %. */
const MOMO_FIXED_CENTS = 20;
const CARD_PCT = 5;
const DEFAULT_MOMO_PCT = 3;

export const XOF_PER_EUR = 655.957;
/** Monnaies arrimées à l'euro (taux fixes officiels). */
const PEGGED: Record<string, number> = { EUR: 1, XOF: XOF_PER_EUR, XAF: XOF_PER_EUR, KMF: 491.96775, CVE: 110.265 };
/** Devises sans centimes : montant reçu arrondi à l'unité. */
const ZERO_DECIMALS = new Set(['XOF', 'XAF', 'KMF', 'GNF', 'RWF', 'UGX', 'JPY', 'KRW', 'VND', 'CLP', 'PYG', 'BIF', 'DJF', 'MGA', 'VUV', 'XPF', 'ISK', 'IDR', 'HUF', 'KZT']);

export const MIN_CENTS = 500;
export const MAX_CENTS = 200_000;
export const MONTHLY_LIMIT_CENTS = 1_000_000;

export type Corridor = {
  country: string;
  name: string;
  flag: string;
  dial: string;
  currency: string;
  methods: ('MOBILE_MONEY' | 'BANK' | 'CASH')[];
  operators: string[];
  /** true si le versement part automatiquement (Mobile Money via SasPay). */
  instant: boolean;
};

export const CORRIDORS: Corridor[] = WORLD.filter((c) => c.code !== 'AC' && c.code !== 'TA').map((c) => {
  const mm = MOBILE_MONEY[c.code];
  return {
    country: c.code,
    name: c.name,
    flag: c.flag,
    dial: c.dial,
    currency: c.currency,
    methods: [...(mm ? (['MOBILE_MONEY'] as const) : []), 'BANK', ...(CASH_COUNTRIES.includes(c.code) ? (['CASH'] as const) : [])],
    operators: mm?.operators ?? [],
    instant: !!mm,
  };
});

export function corridorFor(country: string) {
  return CORRIDORS.find((c) => c.country === country?.toUpperCase());
}

/** Pays d'un numéro E.164 (indicatif le plus long qui correspond). */
export function countryFromPhone(phone?: string | null): string | undefined {
  if (!phone) return undefined;
  const digits = '+' + phone.replace(/\D/g, '');
  let best: { code: string; len: number } | undefined;
  for (const c of WORLD) {
    if (digits.startsWith(c.dial) && (!best || c.dial.length > best.len)) best = { code: c.code, len: c.dial.length };
  }
  // +1 : États-Unis par défaut
  if (best && WORLD.find((c) => c.code === best!.code)?.dial === '+1') return 'US';
  return best?.code;
}

export function toEuroCents(amount: number) {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) throw new BadRequestException('Montant invalide');
  return Math.round(amount * 100);
}

/** Conversion d'un montant en centimes d'euro vers des francs CFA (paiement Mobile Money). */
export function eurCentsToXof(cents: number) {
  return Math.ceil((cents * XOF_PER_EUR) / 100);
}

export type Funding = 'MOBILE_MONEY' | 'CARD' | 'WALLET';

/** Frais du moyen de paiement pour encaisser `baseCents` net (le client paie base + frais). */
export function processingCents(baseCents: number, funding: Funding, payerCountry?: string) {
  if (funding === 'WALLET') return 0;
  const pct = funding === 'CARD' ? CARD_PCT : MOBILE_MONEY[payerCountry ?? '']?.payinPct ?? DEFAULT_MOMO_PCT;
  const fixed = funding === 'MOBILE_MONEY' ? MOMO_FIXED_CENTS : 0;
  const gross = Math.ceil((baseCents + fixed) / (1 - pct / 100));
  return gross - baseCents;
}

// ---------------- Réglages (commission) ----------------

export type FeeSettings = { commissionPct: number; commissionMinCents: number; europePct: number; europeEnabled: boolean };
const DEFAULT_SETTINGS: FeeSettings = { commissionPct: 2.5, commissionMinCents: 50, europePct: 4, europeEnabled: false };

/**
 * Devises des pays d'Europe : le versement au bénéficiaire passe par un virement bancaire
 * (service tiers Mobile Money → IBAN), plus coûteux. Une commission dédiée s'applique.
 */
export const EUROPE_CURRENCIES = new Set(['EUR', 'GBP', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'BGN', 'ISK']);

@Injectable()
export class SettingsService {
  private cache: { at: number; v: FeeSettings } | null = null;
  constructor(@InjectDb() private readonly db: Db) {}

  async fees(): Promise<FeeSettings> {
    if (this.cache && Date.now() - this.cache.at < 30_000) return this.cache.v;
    const rows = await this.db.select().from(settings);
    const get = (k: string, d: number) => {
      const r = rows.find((x) => x.key === k);
      const n = r ? Number(r.value) : NaN;
      return Number.isFinite(n) ? n : d;
    };
    const v = {
      commissionPct: get('commission_pct', DEFAULT_SETTINGS.commissionPct),
      commissionMinCents: get('commission_min_cents', DEFAULT_SETTINGS.commissionMinCents),
      europePct: get('commission_europe_pct', DEFAULT_SETTINGS.europePct),
      // Envois vers l'Europe : en pause tant qu'aucun moyen de verser des euros n'est en place.
      europeEnabled: get('europe_enabled', DEFAULT_SETTINGS.europeEnabled ? 1 : 0) === 1,
    };
    this.cache = { at: Date.now(), v };
    return v;
  }

  async setFees(v: FeeSettings) {
    for (const [key, value] of [
      ['commission_pct', v.commissionPct],
      ['commission_min_cents', v.commissionMinCents],
      ['commission_europe_pct', v.europePct],
      ['europe_enabled', v.europeEnabled ? 1 : 0],
    ] as const) {
      await this.db
        .insert(settings)
        .values({ key, value: String(value) })
        .onConflictDoUpdate({ target: settings.key, set: { value: String(value), updatedAt: new Date() } });
    }
    this.cache = null;
    return this.fees();
  }
}

// ---------------- Taux de change ----------------

@Injectable()
export class FxService {
  private readonly logger = new Logger('Taux');
  private rates: Record<string, number> | null = null;
  private fetchedAt = 0;
  private inflight: Promise<void> | null = null;

  private async refresh() {
    const url = process.env.FX_API_URL || 'https://open.er-api.com/v6/latest/EUR';
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: any = await res.json();
    if (!data?.rates || typeof data.rates !== 'object') throw new Error('réponse invalide');
    this.rates = data.rates;
    this.fetchedAt = Date.now();
    this.logger.log(`Taux mis à jour (${Object.keys(data.rates).length} devises)`);
  }

  /** Combien d'unités de `currency` pour 1 €. Mis à jour toutes les 6 h. */
  async rate(currency: string): Promise<number> {
    const c = currency.toUpperCase();
    if (PEGGED[c]) return PEGGED[c];
    if (!this.rates || Date.now() - this.fetchedAt > 6 * 3600_000) {
      this.inflight ??= this.refresh()
        .catch((e) => this.logger.warn(`Mise à jour des taux impossible : ${e?.message}`))
        .finally(() => (this.inflight = null));
      await this.inflight;
    }
    const r = this.rates?.[c];
    if (!r) throw new BadRequestException(`Taux de change indisponible pour ${c}, réessayez plus tard`);
    return r;
  }
}

// ---------------- Devis ----------------

@Injectable()
export class QuoteService {
  constructor(
    private readonly fx: FxService,
    private readonly settingsService: SettingsService,
  ) {}

  /** Devis en centimes d'euro (aucun calcul monétaire en virgule flottante côté stockage). */
  async quoteCents(sendCents: number, currency: string, funding: Funding = 'MOBILE_MONEY', payerCountry?: string) {
    if (!Number.isInteger(sendCents) || sendCents < MIN_CENTS || sendCents > MAX_CENTS) {
      throw new BadRequestException(`Montant entre ${MIN_CENTS / 100} € et ${MAX_CENTS / 100} €`);
    }
    const s0 = await this.settingsService.fees();
    if (EUROPE_CURRENCIES.has(currency) && !s0.europeEnabled) {
      throw new BadRequestException('Les envois vers l’Europe arrivent bientôt. Ils ne sont pas encore disponibles.');
    }
    const [rate, s] = await Promise.all([this.fx.rate(currency), Promise.resolve(s0)]);
    const pct = EUROPE_CURRENCIES.has(currency) ? s.europePct : s.commissionPct;
    const commissionCents = Math.max(Math.round((sendCents * pct) / 100), s.commissionMinCents);
    const processing = processingCents(sendCents + commissionCents, funding, payerCountry);
    const feeCents = commissionCents + processing;
    const raw = (sendCents / 100) * rate;
    const receiveAmount = ZERO_DECIMALS.has(currency) ? Math.round(raw) : Math.round(raw * 100) / 100;
    return {
      sendCents,
      commissionCents,
      processingCents: processing,
      feeCents,
      totalCents: sendCents + feeCents,
      rate,
      receiveAmount,
      receiveCurrency: currency,
      funding,
    };
  }

  async quote(amountEur: number, currency: string, funding: Funding, payerCountry?: string) {
    const q = await this.quoteCents(toEuroCents(amountEur), currency, funding, payerCountry);
    return {
      sendAmount: q.sendCents / 100,
      sendCurrency: 'EUR',
      receiveAmount: q.receiveAmount,
      receiveCurrency: q.receiveCurrency,
      rate: q.rate,
      fee: q.feeCents / 100,
      commission: q.commissionCents / 100,
      processingFee: q.processingCents / 100,
      totalDebited: q.totalCents / 100,
      funding: q.funding,
      estimatedDelivery: 'En général le jour même (Mobile Money), 1 à 2 jours ouvrés (virement)',
      limits: { min: MIN_CENTS / 100, max: MAX_CENTS / 100 },
    };
  }
}

const FUNDINGS = ['MOBILE_MONEY', 'CARD', 'WALLET'];

@Controller()
export class RatesController {
  constructor(
    private readonly quotes: QuoteService,
    private readonly settingsService: SettingsService,
  ) {}

  @Get('corridors')
  async corridors() {
    const s = await this.settingsService.fees();
    return s.europeEnabled ? CORRIDORS : CORRIDORS.filter((c) => !EUROPE_CURRENCIES.has(c.currency));
  }

  /** Moyens de paiement proposés à un payeur selon son pays. */
  @Get('payment-methods')
  paymentMethods(@Query('country') country = '') {
    const mm = MOBILE_MONEY[country.toUpperCase()];
    return {
      country: country.toUpperCase(),
      mobileMoney: mm ? { operators: mm.operators, feePct: mm.payinPct } : null,
      card: { feePct: CARD_PCT },
    };
  }

  @Get('quote')
  getQuote(
    @Query('amount') amount: string,
    @Query('currency') currency = 'XOF',
    @Query('funding') funding = 'MOBILE_MONEY',
    @Query('payerCountry') payerCountry?: string,
  ) {
    const f = (FUNDINGS.includes(funding.toUpperCase()) ? funding.toUpperCase() : 'MOBILE_MONEY') as Funding;
    return this.quotes.quote(Number(amount), currency.toUpperCase(), f, payerCountry?.toUpperCase());
  }
}

@Global()
@Module({
  controllers: [RatesController],
  providers: [FxService, SettingsService, QuoteService],
  exports: [FxService, SettingsService, QuoteService],
})
export class RatesModule {}
