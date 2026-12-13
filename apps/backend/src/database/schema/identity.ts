import { sql } from 'drizzle-orm';
import { uuid, text, bigint, check, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { iam, instant, lifecycle } from './common';

export const users = iam.table('user', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  emailVerifiedAt: instant('email_verified_at'),
  state: text('state').notNull().default('pending'),
  securityVersion: bigint('security_version', { mode: 'bigint' }).notNull().default(sql`1`),
  ...lifecycle(),
}, t => [
  uniqueIndex('user_email_key').on(t.email),
  check('user_email_normalized', sql`email = lower(btrim(email)) and length(email) between 3 and 254`),
  check('user_name_valid', sql`length(btrim(name)) between 1 and 200`),
  check('user_state_valid', sql`state in ('pending','active','suspended','closed')`),
  check('user_security_version_positive', sql`security_version > 0`),
  check('user_active_verified', sql`state <> 'active' or email_verified_at is not null`),
]);

export const sessions = iam.table('session', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id),
  secretDigest: text('secret_digest').notNull().unique(),
  sessionClass: text('class').notNull().default('tenant'),
  state: text('state').notNull().default('active'),
  authTime: instant('auth_time').notNull().defaultNow(),
  mfaTime: instant('mfa_time'),
  lastActivity: instant('last_activity').notNull().defaultNow(),
  expiresAt: instant('expires_at').notNull(),
  revokedAt: instant('revoked_at'),
  securityVersion: bigint('security_version', { mode: 'bigint' }).notNull(),
  ...lifecycle(),
}, t => [
  index('session_user_state_expiry').on(t.userId, t.state, t.expiresAt),
  check('session_digest_format', sql`secret_digest ~ '^[0-9a-f]{64}$'`),
  check('session_class_valid', sql`class in ('tenant','platform')`),
  check('session_state_valid', sql`state in ('active','revoked','expired')`),
  check('session_times_valid', sql`expires_at > auth_time and last_activity >= auth_time and (mfa_time is null or mfa_time >= auth_time)`),
  check('session_revocation_valid', sql`(state = 'revoked') = (revoked_at is not null)`),
  check('session_version_valid', sql`security_version > 0`),
]);

// No tenant grants derive from this global administrative assignment.
export const platformAdmins = iam.table('platform_admin', {
  userId: uuid('user_id').primaryKey().references(() => users.id),
  state: text('state').notNull().default('active'),
  ...lifecycle(),
}, t => [check('platform_admin_state_valid', sql`state in ('active','revoked')`)]);
