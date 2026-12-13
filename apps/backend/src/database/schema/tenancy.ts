import { sql } from 'drizzle-orm';
import { uuid, text, bigint, check, index, unique, primaryKey, foreignKey } from 'drizzle-orm/pg-core';
import { tenancy, instant, lifecycle } from './common';
import { users } from './identity';

export const tenants = tenancy.table('tenant', {
  tenantId: uuid('tenant_id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  state: text('state').notNull().default('provisioning'),
  // Composite deferred FK added by the reviewed security migration (circular provisioning).
  ownerMembershipId: uuid('owner_membership_id'),
  policyVersion: bigint('policy_version', { mode: 'bigint' }).notNull().default(sql`1`),
  ...lifecycle(),
}, t => [
  check('tenant_state_valid', sql`state in ('provisioning','active','suspended','closing','closed')`),
  check('tenant_owner_required', sql`state = 'provisioning' or owner_membership_id is not null`),
  check('tenant_name_valid', sql`length(btrim(name)) between 1 and 200`),
  check('tenant_policy_version_valid', sql`policy_version > 0`),
]);

export const settings = tenancy.table('settings', {
  tenantId: uuid('tenant_id').primaryKey().references(() => tenants.tenantId),
  locale: text('locale').notNull().default('es-MX'),
  currency: text('currency').notNull().default('MXN'),
  timezone: text('timezone').notNull().default('America/Mexico_City'),
  dimensionUnit: text('dimension_unit').notNull().default('mm'),
  ...lifecycle(),
}, t => [
  check('settings_currency_valid', sql`currency ~ '^[A-Z]{3}$'`),
  check('settings_unit_mm', sql`dimension_unit = 'mm'`),
  check('settings_timezone_valid', sql`length(btrim(timezone)) between 1 and 100`),
]);

export const memberships = tenancy.table('membership', {
  tenantId: uuid('tenant_id').notNull().references(() => tenants.tenantId),
  id: uuid('id').notNull().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id),
  state: text('state').notNull().default('active'),
  startsAt: instant('starts_at').notNull().defaultNow(),
  endsAt: instant('ends_at'),
  ...lifecycle(),
}, t => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  unique('membership_tenant_user_key').on(t.tenantId, t.userId),
  index('membership_user_state').on(t.userId, t.state, t.tenantId),
  check('membership_state_valid', sql`state in ('active','suspended','withdrawn')`),
  check('membership_dates_valid', sql`ends_at is null or ends_at > starts_at`),
  check('membership_withdrawn_end', sql`state <> 'withdrawn' or ends_at is not null`),
]);

export const invitations = tenancy.table('invitation', {
  tenantId: uuid('tenant_id').notNull().references(() => tenants.tenantId),
  id: uuid('id').notNull().defaultRandom(),
  inviterId: uuid('inviter_id').notNull(),
  targetEmail: text('target_email').notNull(),
  tokenDigest: text('token_digest').notNull().unique(),
  state: text('state').notNull().default('pending'),
  expiresAt: instant('expires_at').notNull(),
  acceptedAt: instant('accepted_at'),
  ...lifecycle(),
}, t => [
  primaryKey({ columns: [t.tenantId, t.id] }),
  foreignKey({ columns: [t.tenantId,t.inviterId], foreignColumns: [memberships.tenantId,memberships.id] }),
  index('invitation_tenant_email').on(t.tenantId,t.targetEmail,t.state),
  index('invitation_tenant_inviter').on(t.tenantId,t.inviterId),
  check('invitation_email_normalized', sql`target_email = lower(btrim(target_email)) and length(target_email) between 3 and 254`),
  check('invitation_digest_format', sql`token_digest ~ '^[0-9a-f]{64}$'`),
  check('invitation_state_valid', sql`state in ('pending','accepted','revoked','expired')`),
  check('invitation_expiry_valid', sql`expires_at > created_at`),
  check('invitation_acceptance_valid', sql`(state = 'accepted') = (accepted_at is not null) and (accepted_at is null or (accepted_at >= created_at and accepted_at < expires_at))`),
]);
