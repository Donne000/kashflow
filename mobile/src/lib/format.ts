import { colors } from '../theme';
import type { Beneficiary, TransferStatus } from './api';

export const eur = (n: number) =>
  n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
export const fcfa = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} F CFA`;
export const amountIn = (n: number, currency: string) => (currency === 'EUR' ? eur(n) : currency === 'XOF' ? fcfa(n) : `${n.toLocaleString('fr-FR')} ${currency}`);

export const FLAGS: Record<string, string> = {
  BJ: '🇧🇯', CI: '🇨🇮', SN: '🇸🇳', TG: '🇹🇬', NG: '🇳🇬', FR: '🇫🇷', BE: '🇧🇪', IT: '🇮🇹', ES: '🇪🇸', DE: '🇩🇪', CH: '🇨🇭', LU: '🇱🇺', NL: '🇳🇱', PT: '🇵🇹', GB: '🇬🇧',
};

export const OPERATOR_LABEL: Record<string, string> = {
  MTN: 'MTN MoMo', MOOV: 'Moov Money', CELTIIS: 'Celtiis Cash', ORANGE: 'Orange Money', WAVE: 'Wave', FREE: 'Free Money', TMONEY: 'T-Money',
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

