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
};

export type Session = { accessToken: string; refreshToken: string; user: User };

export type Quote = {
  sendAmount: number;
  sendCurrency: string;
  receiveAmount: number;
  receiveCurrency: string;
  rate: number;
  fee: number;
  totalDebited: number;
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
};

export const RatesApi = {
  quote: (amount: number, currency = 'XOF') =>
    api<Quote>(`/quote?amount=${amount}&currency=${currency}`),
};
