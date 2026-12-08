import { sql } from 'drizzle-orm';
import { uuid, text, bigint, integer, check, index, uniqueIndex, unique, foreignKey } from 'drizzle-orm/pg-core';
import { iam, instant, lifecycle } from './common';
import { users } from './identity';

// Never expose these tables to a tenant or to a controller DTO.
export const credentials = iam.table('credential', {
  userId: uuid('user_id').primaryKey().references(() => users.id),
  passwordHash: text('password_hash').notNull(),
  ...lifecycle(),
}, t => [check('credential_argon2id', sql`length(password_hash) <= 512 and password_hash like '$argon2id$v=19$%'`)]);

export const identityTokens = iam.table('identity_token', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id),
  purpose: text('purpose').notNull(),
  digest: text('digest').notNull().unique(),
  securityVersion: bigint('security_version', { mode: 'bigint' }).notNull(),
  expiresAt: instant('expires_at').notNull(),
  consumedAt: instant('consumed_at'),
  revokedAt: instant('revoked_at'),
  ...lifecycle(),
}, t => [
  check('identity_token_purpose', sql`purpose in ('email-verification','password-reset','mfa-login','mfa-enrollment','mfa-recovery')`),
  check('identity_token_digest', sql`digest ~ '^[0-9a-f]{64}$'`),
  check('identity_token_version', sql`security_version > 0`),
  check('identity_token_times', sql`expires_at > created_at and (consumed_at is null or (consumed_at >= created_at and consumed_at < expires_at)) and (revoked_at is null or revoked_at >= created_at) and (consumed_at is null or revoked_at is null)`),
  index('identity_token_user_purpose').on(t.userId,t.purpose,t.expiresAt),
  uniqueIndex('identity_token_one_pending').on(t.userId,t.purpose).where(sql`consumed_at is null and revoked_at is null`),
]);

export const totpFactors = iam.table('totp_factor', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id),
  state: text('state').notNull().default('pending'),
  ciphertext: text('ciphertext').notNull(),
  nonce: text('nonce').notNull(),
  authTag: text('auth_tag').notNull(),
  keyVersion: integer('key_version').notNull(),
  lastAcceptedStep: bigint('last_accepted_step',{mode:'bigint'}),
  expiresAt: instant('expires_at').notNull(),
  ...lifecycle(),
}, t => [
  check('totp_factor_state',sql`state in ('pending','active','revoked')`),
  check('totp_factor_envelope',sql`key_version > 0 and nonce ~ '^[0-9a-f]{24}$' and auth_tag ~ '^[0-9a-f]{32}$' and ciphertext ~ '^[0-9a-f]{40,128}$' and length(ciphertext) % 2 = 0`),
  check('totp_factor_step',sql`(last_accepted_step is null or last_accepted_step >= 0) and (state <> 'active' or last_accepted_step is not null)`),
  check('totp_factor_expiry',sql`expires_at > created_at`),
  uniqueIndex('totp_factor_one_active').on(t.userId).where(sql`state = 'active'`),
  uniqueIndex('totp_factor_one_pending').on(t.userId).where(sql`state = 'pending'`),
  uniqueIndex('totp_nonce_unique').on(t.keyVersion,t.nonce),
  unique('totp_factor_user_id_key').on(t.userId,t.id),
]);

export const recoveryCodes = iam.table('recovery_code', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id),
  factorId: uuid('factor_id').notNull(),
  digest: text('digest').notNull().unique(),
  consumedAt: instant('consumed_at'),
  revokedAt: instant('revoked_at'),
  ...lifecycle(),
}, t => [
  check('recovery_code_digest',sql`digest ~ '^[0-9a-f]{64}$'`),
  check('recovery_code_times',sql`(consumed_at is null or consumed_at >= created_at) and (revoked_at is null or revoked_at >= created_at) and (consumed_at is null or revoked_at is null)`),
  index('recovery_code_user_factor').on(t.userId,t.factorId),
  foreignKey({ columns: [t.userId,t.factorId], foreignColumns: [totpFactors.userId,totpFactors.id] }),
]);
