import { colors } from '../theme';
import type { Beneficiary, TransferStatus } from './api';
import { ALL_COUNTRIES } from './all-countries';

export const eur = (n: number) =>
  n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
export const fcfa = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} F CFA`;
/** Montant dans n'importe quelle devise : « 65 596 F CFA », « 120,50 $US », « 98,20 £GB »… */
export function amountIn(n: number, currency: string) {
  if (currency === 'XOF' || currency === 'XAF') return fcfa(n);
  try {
    return n.toLocaleString('fr-FR', { style: 'currency', currency });
  } catch {
    return `${n.toLocaleString('fr-FR')} ${currency}`;
  }
}
/** Nom court de la devise pour les taux : « F CFA », « $ », « € »… */
export const currencyLabel = (c: string) => (c === 'XOF' || c === 'XAF' ? 'F CFA' : c);
export function rateLabel(rate: number, currency: string) {
  const digits = rate >= 100 ? 2 : 4;
  return `1 € = ${rate.toLocaleString('fr-FR', { maximumFractionDigits: digits })} ${currencyLabel(currency)}`;
}

/** Drapeau de chaque pays du monde. */
export const FLAGS: Record<string, string> = Object.fromEntries(ALL_COUNTRIES.map((c) => [c.code, c.flag]));

export const OPERATOR_LABEL: Record<string, string> = {
  MTN: 'MTN MoMo', MOOV: 'Moov Money', CELTIIS: 'Celtiis Cash', ORANGE: 'Orange Money', WAVE: 'Wave', FREE: 'Free Money / Yas', TMONEY: 'T-Money / Mixx',
};

export const METHOD_LABEL = { MOBILE_MONEY: 'Mobile Money', BANK: 'Virement bancaire', CASH: 'Retrait en espèces' } as const;

export const STATUS: Record<TransferStatus, { label: string; color: string; bg: string }> = {
  AWAITING_PAYMENT: { label: 'En attente', color: colors.warning, bg: colors.warningSoft },
  PAID: { label: 'En cours', color: colors.warning, bg: colors.warningSoft },
  PAYOUT_PENDING: { label: 'En cours', color: colors.warning, bg: colors.warningSoft },
  DELIVERED: { label: 'Livré', color: colors.success, bg: colors.successSoft },
  FAILED: { label: 'Échoué', color: colors.error, bg: colors.errorSoft },
  CANCELLED: { label: 'Annulé', color: colors.muted, bg: colors.border },
};

const AVATAR_COLORS = ['#C2410C', '#16585A', '#7C3AED', '#1F9D55', '#2F6FDE', '#B7791F'];
export function avatarColor(seed: string) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}
export const initials = (f: string, l: string) => (f[0] + (l[0] ?? '')).toUpperCase();

export function maskPhone(p: string | null) {
  if (!p) return '';
  return `${p.slice(0, 4)} •• •• ${p.slice(-4, -2)} ${p.slice(-2)}`;
}

export function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return "Aujourd'hui";
  if (d.toDateString() === y.toDateString()) return 'Hier';
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

export function beneficiarySubtitle(b: Pick<Beneficiary, 'method' | 'operator' | 'phone' | 'bankName' | 'accountNumber'>) {
  if (b.method === 'MOBILE_MONEY') return `${OPERATOR_LABEL[b.operator ?? ''] ?? b.operator} · ${maskPhone(b.phone)}`;
  if (b.method === 'BANK') return `${b.bankName} · •••• ${b.accountNumber?.slice(-4)}`;
  return `${METHOD_LABEL.CASH} · ${maskPhone(b.phone)}`;
}

