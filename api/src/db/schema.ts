import { createId } from './id';
import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const kycStatus = pgEnum('kyc_status', ['NONE', 'PENDING', 'VERIFIED', 'REJECTED']);
export const otpPurpose = pgEnum('otp_purpose', ['VERIFY_PHONE', 'RESET_PASSWORD']);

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
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type OtpPurpose = (typeof otpPurpose.enumValues)[number];
