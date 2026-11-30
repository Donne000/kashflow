import type { ReactNode } from 'react';

export const eur = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
export const fcfa = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} F CFA`;
/** Montant dans n'importe quelle devise (F CFA, €, $, £…). */
export function money(n: number, currency: string) {
  if (currency === 'XOF' || currency === 'XAF') return fcfa(n);
  try {
    return Number(n).toLocaleString('fr-FR', { style: 'currency', currency });
  } catch {
    return `${n} ${currency}`;
  }
}
export const dateTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

export const TRANSFER_STATUS: Record<string, { label: string; cls: string }> = {
  AWAITING_PAYMENT: { label: 'Attente paiement', cls: 'b-muted' },
  PAID: { label: 'À verser', cls: 'b-warning' },
  PAYOUT_PENDING: { label: 'Versement en cours', cls: 'b-info' },
  DELIVERED: { label: 'Livré', cls: 'b-success' },
  FAILED: { label: 'Échoué', cls: 'b-error' },
  CANCELLED: { label: 'Annulé', cls: 'b-muted' },
};
export const KYC_STATUS: Record<string, { label: string; cls: string }> = {
  NONE: { label: 'Non vérifié', cls: 'b-muted' },
  PENDING: { label: 'À examiner', cls: 'b-warning' },
  VERIFIED: { label: 'Vérifié', cls: 'b-success' },
  REJECTED: { label: 'Refusé', cls: 'b-error' },
};
export const DOC: Record<string, string> = { PASSPORT: 'Passeport', ID_CARD: "Carte d'identité", RESIDENCE_PERMIT: 'Titre de séjour' };
export const METHOD: Record<string, string> = { MOBILE_MONEY: 'Mobile Money', BANK: 'Virement', CASH: 'Espèces' };

export function Badge({ map, value }: { map: Record<string, { label: string; cls: string }>; value: string }) {
  const s = map[value] ?? { label: value, cls: 'b-muted' };
  return <span className={`badge ${s.cls}`}>{s.label}</span>;
}

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <rect width="48" height="48" rx="12" fill="#16585A" />
      <path d="M15 12v24" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      <path d="M17 26l12 10" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      <path d="M18 24L32 13" stroke="#F5B841" strokeWidth="5" strokeLinecap="round" />
      <path d="M24 12h9v9" stroke="#F5B841" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

export function Modal({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="modal-bg" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
