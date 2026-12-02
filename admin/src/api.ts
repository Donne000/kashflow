/** Client de l'API KASHFLOW pour le dashboard admin. */
export const API_URL: string = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:3000/v1';

const KEY = 'kashflow.admin.session';

type Session = { accessToken: string; refreshToken: string };

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function load(): Session | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}
let session: Session | null = load();

export function setSession(s: Session | null) {
  session = s;
  try {
    if (s) sessionStorage.setItem(KEY, JSON.stringify(s));
    else sessionStorage.removeItem(KEY);
  } catch {
    // stockage indisponible : la session reste en mémoire
  }
}
export const hasSession = () => !!session;

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  if (!session) return false;
  refreshing ??= fetch(`${API_URL}/auth/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: session.refreshToken }),
  })
    .then(async (r) => {
      if (!r.ok) throw new Error();
      const s = await r.json();
      setSession({ accessToken: s.accessToken, refreshToken: s.refreshToken });
      return true;
    })
    .catch(() => {
      setSession(null);
      return false;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}, retry = true): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers: {
        'content-type': 'application/json',
        ...(session ? { authorization: `Bearer ${session.accessToken}` } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Serveur injoignable. Il peut mettre ~50 s à se réveiller (offre gratuite) : réessayez.');
  }
  if (res.status === 401 && retry && session && (await refresh())) return api<T>(path, init, false);
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const m = body?.message;
    throw new ApiError(res.status, Array.isArray(m) ? m[0] : m ?? `Erreur ${res.status}`);
  }
  return body as T;
}

// ---------- Types ----------

export type Me = { id: string; firstName: string; lastName: string; email: string; phone: string; isAdmin: boolean };
export type Stats = {
  users: number;
  kycPending: number;
  toPayout: number;
  withdrawalsPending: number;
  supportUnread: number;
  last30: { transfers: number; volume: number; fees: number };
  today: { transfers: number; volume: number };
  byStatus: { status: string; n: number }[];
  daily: { day: string; volume: number; transfers: number }[];
};
export type KycRow = {
  id: string;
  userId: string;
  legalLastName: string;
  firstNames: string;
  birthDate: string;
  nationality: string;
  city: string;
  docType: 'PASSPORT' | 'ID_CARD' | 'RESIDENCE_PERMIT';
  status: string;
  rejectReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  email: string;
  phone: string;
};
export type KycDetail = KycRow & {
  address: string;
  postalCode: string;
  frontImage: string;
  backImage: string | null;
  selfieImage: string;
  accountFirstName: string;
  accountLastName: string;
};
export type AdminTransfer = {
  id: string;
  reference: string;
  status: 'AWAITING_PAYMENT' | 'PAID' | 'PAYOUT_PENDING' | 'DELIVERED' | 'FAILED' | 'CANCELLED';
  sendAmount: number;
  fee: number;
  commission?: number;
  processingFee?: number;
  total: number;
  receiveAmount: number;
  receiveCurrency: string;
  fundingMethod: string | null;
  failureReason: string | null;
  createdAt: string;
  paidAt: string | null;
  deliveredAt: string | null;
  senderEmail: string;
  senderName: string;
  beneficiarySnapshot: {
    firstName: string;
    lastName: string;
    country: string;
    method: 'MOBILE_MONEY' | 'BANK' | 'CASH';
    operator: string | null;
    phone: string | null;
    bankName: string | null;
    accountNumber: string | null;
  };
};
export type AdminUser = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  country: string;
  kycStatus: string;
  phoneVerified: boolean;
  isAdmin: boolean;
  createdAt: string;
};

export type FeeSettings = { commissionPct: number; commissionMinCents: number; europePct: number; europeEnabled: boolean };
type Period = { transfers: number; sales: number; commission: number; transferCommission: number; salesCommission: number; volume: number };
export type Earnings = {
  today: Period;
  month: Period;
  allTime: Period;
  owedToBeneficiaries: { transfers: number; amount: number };
  clientBalances: number;
  owedWithdrawals: { count: number; amount: number };
  settings: FeeSettings;
};

export type AdminWithdrawal = {
  id: string;
  name: string;
  email: string;
  amount: number;
  localAmount: number;
  localCurrency: string;
  phone: string;
  operator: string;
  status: 'PENDING' | 'DONE' | 'REJECTED';
  adminNote: string | null;
  createdAt: string;
  processedAt: string | null;
};
export type AdminPaymentRequest = {
  id: string;
  merchant: string;
  description: string;
  amount: number;
  commission: number;
  status: 'OPEN' | 'PAID' | 'CANCELLED';
  payerName: string | null;
  payerEmail: string | null;
  paidAt: string | null;
  createdAt: string;
};

export type AdminCollection = {
  id: string;
  kind: 'TRANSFER' | 'WALLET_TOPUP' | 'PAYMENT_REQUEST';
  method: string;
  status: 'PENDING' | 'FAILED';
  failureReason: string | null;
  amount: number;
  credit: number | null;
  currency: string;
  name: string;
  email: string;
  providerStatus: string | null;
  createdAt: string;
};

export type SupportConversation = {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  lastBody: string;
  lastFromAdmin: boolean;
  lastAt: string;
  unread: number;
};
export type SupportThread = {
  user: { id: string; firstName: string; lastName: string; email: string; phone: string; kycStatus: string };
  messages: { id: string; fromAdmin: boolean; body: string; createdAt: string }[];
};
