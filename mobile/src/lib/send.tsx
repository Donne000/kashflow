import React, { createContext, useContext, useMemo, useState } from 'react';
import type { Beneficiary, Corridor, FundingMethod, Transfer } from './api';

/** État du parcours d'envoi (écrans 05 → 12), partagé entre les écrans. */
type SendState = {
  corridor: Corridor | null;
  amount: number; // euros envoyés
  beneficiary: Beneficiary | null;
  funding: FundingMethod;
  /** Numéro Mobile Money du payeur (sans indicatif) et son pays. */
  payerPhone: string;
  payerCountry: string;
  payerOperator: string;
  transfer: Transfer | null;
};

type Ctx = SendState & {
  set: (patch: Partial<SendState>) => void;
  reset: () => void;
};

const initial: SendState = {
  corridor: null,
  amount: 100,
  beneficiary: null,
  funding: 'CARD',
  payerPhone: '',
  payerCountry: '',
  payerOperator: '',
  transfer: null,
};

const SendCtx = createContext<Ctx | null>(null);

export function SendProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<SendState>(initial);
  const value = useMemo<Ctx>(
    () => ({
      ...state,
      set: (patch) => setState((s) => ({ ...s, ...patch })),
      reset: () => setState(initial),
    }),
    [state],
  );
  return <SendCtx.Provider value={value}>{children}</SendCtx.Provider>;
}

export function useSend() {
  const v = useContext(SendCtx);
  if (!v) throw new Error('useSend hors de SendProvider');
  return v;
}
