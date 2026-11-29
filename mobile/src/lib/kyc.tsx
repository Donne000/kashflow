import React, { createContext, useContext, useState } from 'react';
import type { KycDocType } from './api';

type KycDraft = {
  legalLastName: string;
  firstNames: string;
  birthDate: string; // JJ/MM/AAAA saisi par l'utilisateur
  nationality: string;
  address: string;
  postalCode: string;
  city: string;
  docType: KycDocType;
  frontImage: string | null;
  backImage: string | null;
  selfieImage: string | null;
};

const empty: KycDraft = {
  legalLastName: '',
  firstNames: '',
  birthDate: '',
  nationality: '',
  address: '',
  postalCode: '',
  city: '',
  docType: 'PASSPORT',
  frontImage: null,
  backImage: null,
  selfieImage: null,
};

export const KycCtx = createContext<{ draft: KycDraft; set: (p: Partial<KycDraft>) => void } | null>(null);

export function useKyc() {
  const v = useContext(KycCtx);
  if (!v) throw new Error('useKyc hors du parcours KYC');
  return v;
}


export function KycProvider({ children }: { children: React.ReactNode }) {
  const [draft, setDraft] = useState<KycDraft>(empty);
  return <KycCtx.Provider value={{ draft, set: (p) => setDraft((d) => ({ ...d, ...p })) }}>{children}</KycCtx.Provider>;
}

/** JJ/MM/AAAA → AAAA-MM-JJ si la date est valide, sinon null */
export function toIsoDate(v: string): string | null {
  const m = v.match(/^(\d{2})\s*\/\s*(\d{2})\s*\/\s*(\d{4})$/);
  if (!m) return null;
  const [, d, mo, y] = m;
  const date = new Date(`${y}-${mo}-${d}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.getUTCDate() !== Number(d)) return null;
  return `${y}-${mo}-${d}`;
}

