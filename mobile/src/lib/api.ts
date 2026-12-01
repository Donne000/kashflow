import Constants from 'expo-constants';

/** URL de l'API : EXPO_PUBLIC_API_URL (prioritaire) ou app.json → extra.apiUrl */
export const API_URL: string =
  process.env.EXPO_PUBLIC_API_URL ??
  (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ??
  'http://localhost:3000/v1';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export type User = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  country: string;
  phoneVerified: boolean;
  kycStatus: 'NONE' | 'PENDING' | 'VERIFIED' | 'REJECTED';
  hasPin: boolean;
  /** Photo de profil (data URL) */
  avatar?: string | null;
};

export type Session = { accessToken: string; refreshToken: string; user: User };

export type Quote = {
  sendAmount: number;
  sendCurrency: string;
  receiveAmount: number;
  receiveCurrency: string;
  rate: number;
  fee: number;
  /** Part KASHFLOW et frais du moyen de paiement (inclus dans fee). */
  commission: number;
  processingFee: number;
  totalDebited: number;
  funding: FundingMethod;
  estimatedDelivery: string;
};

type TokenHooks = {
  getAccess: () => string | null;
  refresh: () => Promise<string | null>;
};
let hooks: TokenHooks = { getAccess: () => null, refresh: async () => null };
export function setTokenHooks(h: TokenHooks) {
  hooks = h;
}

function messageFrom(body: any, status: number): string {
  const m = body?.message;
  if (Array.isArray(m)) return m[0];
  if (typeof m === 'string') return m;
  if (status === 0) return 'Connexion impossible. Vérifiez votre réseau.';
  return 'Une erreur est survenue. Réessayez.';
}

export async function api<T>(
  path: string,
  opts: { method?: string; body?: unknown; auth?: boolean } = {},
  retried = false,
): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const token = opts.auth ? hooks.getAccess() : null;
  if (token) headers.authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: opts.method ?? (opts.body ? 'POST' : 'GET'),
      headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, messageFrom(null, 0));
  }
  if (res.status === 401 && opts.auth && !retried) {
    const fresh = await hooks.refresh();
    if (fresh) return api<T>(path, opts, true);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, messageFrom(body, res.status));
  return body as T;
}

export const AuthApi = {
  register: (b: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    country: string;
    password: string;
  }) => api<{ userId: string; phoneMasked: string }>('/auth/register', { body: b }),
  verifyPhone: (userId: string, code: string) =>
    api<Session>('/auth/verify-phone', { body: { userId, code } }),
  resendOtp: (userId: string) => api<{ phoneMasked: string }>('/auth/resend-otp', { body: { userId } }),
  login: (identifier: string, password: string) =>
    api<
      | ({ status: 'OK' } & Session)
      | { status: 'PHONE_NOT_VERIFIED'; userId: string; phoneMasked: string }
    >('/auth/login', { body: { identifier, password } }),
  forgotPassword: (identifier: string) =>
    api<{ ok: true }>('/auth/forgot-password', { body: { identifier } }),
  resetPassword: (identifier: string, code: string, newPassword: string) =>
    api<{ ok: true }>('/auth/reset-password', { body: { identifier, code, newPassword } }),
  refresh: (refreshToken: string) => api<Session>('/auth/refresh', { body: { refreshToken } }),
  logout: (refreshToken: string) => api<{ ok: true }>('/auth/logout', { body: { refreshToken } }),
  me: () => api<User>('/me', { auth: true }),
  setPin: (pin: string) => api<{ ok: true }>('/auth/pin', { body: { pin }, auth: true }),
  verifyPin: (pin: string) => api<{ ok: true }>('/auth/pin/verify', { body: { pin }, auth: true }),
  setAvatar: (image: string) => api<User>('/me/avatar', { method: 'PUT', body: { image }, auth: true }),
  deleteAvatar: () => api<User>('/me/avatar', { method: 'DELETE', auth: true }),
};

export const RatesApi = {
  quote: (amount: number, currency = 'XOF', funding: FundingMethod = 'MOBILE_MONEY', payerCountry?: string) =>
    api<Quote>(`/quote?amount=${amount}&currency=${currency}&funding=${funding}${payerCountry ? `&payerCountry=${payerCountry}` : ''}`),
  /** Moyens de paiement disponibles pour un payeur selon son pays. */
  paymentMethods: (country: string) =>
    api<{ country: string; mobileMoney: { operators: string[]; feePct: number } | null; card: { feePct: number } }>(
      `/payment-methods?country=${country}`,
    ),
};

// ---------------- Étape 2 : envois, bénéficiaires, wallet ----------------

export type PayoutMethod = 'MOBILE_MONEY' | 'BANK' | 'CASH';
export type FundingMethod = 'MOBILE_MONEY' | 'CARD' | 'WALLET';

export type Corridor = {
  country: string;
  name: string;
  flag: string;
  currency: string;
  dial: string;
  methods: PayoutMethod[];
  operators: string[];
  /** Versement automatique en quelques minutes (Mobile Money). */
  instant: boolean;
};

export type Beneficiary = {
  id: string;
  firstName: string;
  lastName: string;
  country: string;
  method: PayoutMethod;
  operator: string | null;
  phone: string | null;
  bankName: string | null;
  accountNumber: string | null;
  favorite: boolean;
};

export type TransferStatus = 'AWAITING_PAYMENT' | 'PAID' | 'PAYOUT_PENDING' | 'DELIVERED' | 'FAILED' | 'CANCELLED';

export type Payment = {
  id: string;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  method: string;
  amount: number;
  currency: string;
  checkoutUrl: string | null;
  failureReason: string | null;
};

export type Transfer = {
  id: string;
  reference: string;
  beneficiaryId: string;
  beneficiarySnapshot: Omit<Beneficiary, 'id' | 'favorite'>;
  sendAmount: number;
  fee: number;
  commission: number;
  processingFee: number;
  total: number;
  rate: number;
  receiveAmount: number;
  receiveCurrency: string;
  fundingMethod: FundingMethod | null;
  status: TransferStatus;
  failureReason: string | null;
  paidAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  lastPayment?: Payment | null;
};

export type WalletEntry = {
  id: string;
  amount: number;
  type: 'TOPUP' | 'TRANSFER_DEBIT' | 'REFUND' | 'SALE' | 'WITHDRAWAL' | 'WITHDRAWAL_REFUND';
  createdAt: string;
};

export type PendingTopup = { id: string; amount: number; method: string; createdAt: string };

export const MoneyApi = {
  corridors: () => api<Corridor[]>('/corridors'),
  beneficiaries: (country?: string) =>
    api<Beneficiary[]>(`/beneficiaries${country ? `?country=${country}` : ''}`, { auth: true }),
  createBeneficiary: (b: {
    firstName: string;
    lastName: string;
    country: string;
    method: PayoutMethod;
    operator?: string;
    phone?: string;
    bankName?: string;
    accountNumber?: string;
    favorite?: boolean;
  }) => api<Beneficiary>('/beneficiaries', { body: b, auth: true }),
  deleteBeneficiary: (id: string) => api<{ ok: true }>(`/beneficiaries/${id}`, { method: 'DELETE', auth: true }),
  transfers: (status?: 'IN_PROGRESS' | 'DELIVERED' | 'FAILED', limit = 20) =>
    api<Transfer[]>(`/transfers?limit=${limit}${status ? `&status=${status}` : ''}`, { auth: true }),
  transfer: (id: string) => api<Transfer>(`/transfers/${id}`, { auth: true }),
  createTransfer: (beneficiaryId: string, sendAmount: number, fundingMethod: FundingMethod, payerPhone?: string) =>
    api<Transfer>('/transfers', { body: { beneficiaryId, sendAmount, fundingMethod, payerPhone: payerPhone || undefined }, auth: true }),
  confirmTransfer: (
    id: string,
    body: { pin: string; fundingMethod: FundingMethod; payerPhone?: string; payerOperator?: string },
  ) => api<{ transfer: Transfer; payment: Payment | null }>(`/transfers/${id}/confirm`, { body, auth: true }),
  cancelTransfer: (id: string) => api<Transfer>(`/transfers/${id}/cancel`, { method: 'POST', auth: true }),
  wallet: () =>
    api<{ balance: number; currency: string; entries: WalletEntry[]; pending?: PendingTopup[] }>('/wallet', { auth: true }),
  topup: (body: { amount: number; method: 'CARD' | 'MOBILE_MONEY'; phone?: string; operator?: string }) =>
    api<Payment>('/wallet/topup', { body, auth: true }),
  payment: (id: string) => api<Payment>(`/payments/${id}`, { auth: true }),
  topupQuote: (amount: number, method: 'CARD' | 'MOBILE_MONEY', phone?: string) =>
    api<{ amount: number; fee: number; total: number }>(
      `/wallet/topup-quote?amount=${amount}&method=${method}${phone ? `&phone=${encodeURIComponent(phone)}` : ''}`,
      { auth: true },
    ),
};

// ---------------- Vendeurs : liens de paiement et retraits ----------------

export type PaymentRequest = {
  id: string;
  amount: number;
  commission: number;
  net: number;
  description: string;
  status: 'OPEN' | 'PAID' | 'CANCELLED';
  payerName: string | null;
  paidAt: string | null;
  createdAt: string;
  url: string;
};

export type Withdrawal = {
  id: string;
  amount: number;
  localAmount: number;
  localCurrency: string;
  phone: string;
  operator: string;
  status: 'PENDING' | 'DONE' | 'REJECTED';
  note: string | null;
  createdAt: string;
  processedAt: string | null;
};

export const MerchantApi = {
  quote: (amount: number) => api<{ amount: number; commission: number; net: number }>(`/payment-requests/quote?amount=${amount}`, { auth: true }),
  create: (amount: number, description: string) => api<PaymentRequest>('/payment-requests', { body: { amount, description }, auth: true }),
  list: () => api<PaymentRequest[]>('/payment-requests', { auth: true }),
  cancel: (id: string) => api<PaymentRequest>(`/payment-requests/${id}/cancel`, { method: 'POST', auth: true }),
  withdraw: (body: { amount: number; phone: string; operator: string; pin: string }) =>
    api<Withdrawal>('/wallet/withdraw', { body, auth: true }),
  withdrawals: () => api<Withdrawal[]>('/wallet/withdrawals', { auth: true }),
};

// ---------------- Étape 3 : identité, notifications ----------------

export type KycDocType = 'PASSPORT' | 'ID_CARD' | 'RESIDENCE_PERMIT';
export type KycPayload = {
  legalLastName: string;
  firstNames: string;
  birthDate: string; // AAAA-MM-JJ
  nationality: string;
  address: string;
  postalCode?: string;
  city: string;
  docType: KycDocType;
  frontImage: string;
  backImage?: string;
  selfieImage: string;
};

export type AppNotification = {
  id: string;
  kind: 'TRANSFER' | 'WALLET' | 'KYC' | 'SECURITY';
  title: string;
  body: string;
  transferId: string | null;
  readAt: string | null;
  createdAt: string;
};

export const KycApi = {
  status: () =>
    api<{ status: User['kycStatus']; lastSubmission: { status: string; rejectReason: string | null; createdAt: string } | null }>(
      '/kyc',
      { auth: true },
    ),
  submit: (p: KycPayload) => api<{ status: 'PENDING' }>('/kyc', { body: p, auth: true }),
};

export const NotificationsApi = {
  list: () => api<{ unread: number; items: AppNotification[] }>('/notifications', { auth: true }),
  readAll: () => api<{ ok: true }>('/notifications/read-all', { method: 'POST', auth: true }),
};
