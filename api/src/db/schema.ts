import { createId } from './id';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const kycStatus = pgEnum('kyc_status', ['NONE', 'PENDING', 'VERIFIED', 'REJECTED']);
export const otpPurpose = pgEnum('otp_purpose', ['VERIFY_PHONE', 'RESET_PASSWORD', 'ADMIN_LOGIN']);

export const users = pgTable('users', {
  id: text('id').primaryKey().$defaultFn(createId),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  email: text('email').notNull().unique(),
  phone: text('phone').notNull().unique(),
  /** Pays de résidence, ISO 3166-1 alpha-2 (FR, BE, IT…) */
  country: text('country').notNull(),
  passwordHash: text('password_hash').notNull(),
  pinHash: text('pin_hash'),
  pinFailedAttempts: integer('pin_failed_attempts').notNull().default(0),
  pinLockedUntil: timestamp('pin_locked_until', { withTimezone: true }),
  /** Anti force brute sur le mot de passe */
  loginFailedAttempts: integer('login_failed_attempts').notNull().default(0),
  loginLockedUntil: timestamp('login_locked_until', { withTimezone: true }),
  /** Photo de profil (data URL JPEG, ~512 px) */
  avatar: text('avatar'),
  /** Compte supprimé à la demande de l'utilisateur (données personnelles effacées). */
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  phoneVerified: boolean('phone_verified').notNull().default(false),
  kycStatus: kycStatus('kyc_status').notNull().default('NONE'),
  isAdmin: boolean('is_admin').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const otps = pgTable(
  'otps',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: otpPurpose('purpose').notNull(),
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ byUser: index('otps_user_purpose_idx').on(t.userId, t.purpose) }),
);

export const refreshTokens = pgTable('refresh_tokens', {
  id: text('id').primaryKey().$defaultFn(createId),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  /** Session du tableau de bord admin (ouverte après le code e-mail) */
  admin: boolean('admin').notNull().default(false),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Étape 2 : bénéficiaires, transferts, paiements, wallet ----------

export const payoutMethod = pgEnum('payout_method', ['MOBILE_MONEY', 'BANK', 'CASH']);
export const transferStatus = pgEnum('transfer_status', [
  'AWAITING_PAYMENT', // créé, en attente du paiement de l'expéditeur
  'PAID', // paiement reçu, versement à lancer
  'PAYOUT_PENDING', // versement au bénéficiaire en cours
  'DELIVERED', // reçu par le bénéficiaire
  'FAILED',
  'CANCELLED',
]);
export const fundingMethod = pgEnum('funding_method', ['MOBILE_MONEY', 'CARD', 'WALLET']);
export const paymentKind = pgEnum('payment_kind', ['TRANSFER', 'WALLET_TOPUP', 'PAYOUT', 'PAYMENT_REQUEST']);
export const paymentStatus = pgEnum('payment_status', ['PENDING', 'SUCCEEDED', 'FAILED']);
export const walletEntryType = pgEnum('wallet_entry_type', [
  'TOPUP',
  'TRANSFER_DEBIT',
  'REFUND',
  'SALE',
  'WITHDRAWAL',
  'WITHDRAWAL_REFUND',
  'P2P_OUT',
  'P2P_IN',
]);
export const requestStatus = pgEnum('request_status', ['OPEN', 'PAID', 'CANCELLED']);
export const withdrawalStatus = pgEnum('withdrawal_status', ['PENDING', 'DONE', 'REJECTED']);

export const beneficiaries = pgTable(
  'beneficiaries',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    country: text('country').notNull(),
    method: payoutMethod('method').notNull(),
    operator: text('operator'), // MTN, MOOV, CELTIIS, ORANGE, WAVE…
    phone: text('phone'), // E.164 (Mobile Money / retrait)
    bankName: text('bank_name'),
    accountNumber: text('account_number'),
    favorite: boolean('favorite').notNull().default(false),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ byUser: index('beneficiaries_user_idx').on(t.userId) }),
);

export const transfers = pgTable(
  'transfers',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    reference: text('reference').notNull().unique(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    beneficiaryId: text('beneficiary_id')
      .notNull()
      .references(() => beneficiaries.id),
    /** Copie du bénéficiaire au moment de l'envoi (le reçu ne doit pas changer). */
    beneficiarySnapshot: jsonb('beneficiary_snapshot').notNull(),
    sendCents: integer('send_cents').notNull(),
    feeCents: integer('fee_cents').notNull(),
    /** Part des frais qui revient à KASHFLOW (commission) et part estimée du prestataire de paiement. */
    commissionCents: integer('commission_cents').notNull().default(0),
    processingCents: integer('processing_cents').notNull().default(0),
    totalCents: integer('total_cents').notNull(),
    sendCurrency: text('send_currency').notNull().default('EUR'),
    rate: numeric('rate', { precision: 14, scale: 6 }).notNull(),
    receiveAmount: numeric('receive_amount', { precision: 18, scale: 2 }).notNull(),
    receiveCurrency: text('receive_currency').notNull(),
    fundingMethod: fundingMethod('funding_method'),
    status: transferStatus('status').notNull().default('AWAITING_PAYMENT'),
    failureReason: text('failure_reason'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => ({ byUser: index('transfers_user_idx').on(t.userId, t.createdAt) }),
);

export const payments = pgTable(
  'payments',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    transferId: text('transfer_id').references(() => transfers.id),
    /** Lien de paiement réglé par ce paiement (vendeur = userId). */
    requestId: text('request_id').references(() => paymentRequests.id),
    kind: paymentKind('kind').notNull(),
    provider: text('provider').notNull(),
    providerRef: text('provider_ref'),
    method: text('method').notNull(),
    amount: integer('amount').notNull(), // centimes pour EUR, unités pour XOF
    /** Recharge : montant à créditer sur le wallet (centimes d'euro), hors frais de paiement. */
    creditCents: integer('credit_cents'),
    currency: text('currency').notNull(),
    status: paymentStatus('status').notNull().default('PENDING'),
    checkoutUrl: text('checkout_url'),
    failureReason: text('failure_reason'),
    raw: jsonb('raw'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    byProviderRef: index('payments_provider_ref_idx').on(t.provider, t.providerRef),
    byTransfer: index('payments_transfer_idx').on(t.transferId),
  }),
);

/** Grand livre du wallet : le solde est la somme des écritures (jamais une colonne modifiable). */
export const walletEntries = pgTable(
  'wallet_entries',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    amountCents: integer('amount_cents').notNull(), // + crédit, − débit
    currency: text('currency').notNull().default('EUR'),
    type: walletEntryType('type').notNull(),
    /** Paiement ou transfert à l'origine de l'écriture ; unique par type → pas de double crédit. */
    sourceId: text('source_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    byUser: index('wallet_entries_user_idx').on(t.userId),
    uniqueSource: uniqueIndex('wallet_entries_source_uq').on(t.type, t.sourceId),
  }),
);

// ---------- Étape 3 : vérification d'identité, notifications ----------

export const kycDocType = pgEnum('kyc_doc_type', ['PASSPORT', 'ID_CARD', 'RESIDENCE_PERMIT']);

export const kycSubmissions = pgTable(
  'kyc_submissions',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    legalLastName: text('legal_last_name').notNull(),
    firstNames: text('first_names').notNull(),
    birthDate: text('birth_date').notNull(), // AAAA-MM-JJ
    nationality: text('nationality').notNull(),
    address: text('address').notNull(),
    postalCode: text('postal_code').notNull(),
    city: text('city').notNull(),
    docType: kycDocType('doc_type').notNull(),
    // Images en base64 (JPEG/PNG). Accès réservé aux administrateurs.
    frontImage: text('front_image').notNull(),
    backImage: text('back_image'),
    selfieImage: text('selfie_image').notNull(),
    status: kycStatus('status').notNull().default('PENDING'),
    rejectReason: text('reject_reason'),
    reviewedBy: text('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ byUser: index('kyc_user_idx').on(t.userId, t.createdAt) }),
);

export const notifications = pgTable(
  'notifications',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(), // TRANSFER, WALLET, KYC, SECURITY
    title: text('title').notNull(),
    body: text('body').notNull(),
    transferId: text('transfer_id'),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ byUser: index('notifications_user_idx').on(t.userId, t.createdAt) }),
);

export type User = typeof users.$inferSelect;
export type Beneficiary = typeof beneficiaries.$inferSelect;
export type Transfer = typeof transfers.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type OtpPurpose = (typeof otpPurpose.enumValues)[number];

// ---------- Réglages modifiables depuis l'admin (commission…) ----------

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});


/** Lien de paiement d'un vendeur : son client (sans compte) paie par carte depuis une page web. */
export const paymentRequests = pgTable(
  'payment_requests',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    merchantId: text('merchant_id')
      .notNull()
      .references(() => users.id),
    /** Prix demandé au client, en centimes d'euro (hors frais de carte, payés par le client). */
    amountCents: integer('amount_cents').notNull(),
    /** Commission KASHFLOW retenue sur le prix ; le vendeur reçoit amountCents − commissionCents. */
    commissionCents: integer('commission_cents').notNull(),
    description: text('description').notNull(),
    status: requestStatus('status').notNull().default('OPEN'),
    payerName: text('payer_name'),
    payerEmail: text('payer_email'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => ({ byMerchant: index('payment_requests_merchant_idx').on(t.merchantId, t.createdAt) }),
);

/** Retrait du solde vers Mobile Money, versé à la main par l'administrateur. */
export const withdrawals = pgTable(
  'withdrawals',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    amountCents: integer('amount_cents').notNull(),
    phone: text('phone').notNull(),
    operator: text('operator').notNull(),
    country: text('country').notNull(),
    status: withdrawalStatus('status').notNull().default('PENDING'),
    adminNote: text('admin_note'),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ byUser: index('withdrawals_user_idx').on(t.userId, t.createdAt) }),
);

export type PaymentRequest = typeof paymentRequests.$inferSelect;
export type Withdrawal = typeof withdrawals.$inferSelect;


/** Messagerie d'assistance : conversation entre un utilisateur et l'équipe KASHFLOW (admin). */
export const supportMessages = pgTable(
  'support_messages',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    fromAdmin: boolean('from_admin').notNull().default(false),
    body: text('body').notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ byUser: index('support_messages_user_idx').on(t.userId, t.createdAt) }),
);
export type SupportMessage = typeof supportMessages.$inferSelect;
