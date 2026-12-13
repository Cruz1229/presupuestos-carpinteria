import { sql } from 'drizzle-orm';
import { uuid, text, boolean, jsonb, check, index, unique, uniqueIndex, primaryKey, foreignKey } from 'drizzle-orm/pg-core';
import { tenancy, instant, lifecycle } from './common';
import { tenants, memberships, invitations } from './tenancy';

export const permissions = tenancy.table('permission', {
  code: text('code').primaryKey(),
  description: text('description').notNull(),
  ...lifecycle(),
}, t => [check('permission_code_valid', sql`code ~ '^[a-z][a-z0-9_]*[.][a-z][a-z0-9_]*$'`)]);

export const roleTemplates = tenancy.table('role_template', {
  code: text('code').primaryKey(),
  name: text('name').notNull(),
  ...lifecycle(),
});

export const roles = tenancy.table('role', {
  tenantId: uuid('tenant_id').notNull().references(() => tenants.tenantId),
  id: uuid('id').notNull().defaultRandom(),
  name: text('name').notNull(),
  templateCode: text('template_code').references(() => roleTemplates.code),
  archivedAt: instant('archived_at'),
  ...lifecycle(),
}, t => [
  primaryKey({ columns: [t.tenantId,t.id] }),
  uniqueIndex('role_tenant_name_key').on(t.tenantId,sql`lower(btrim(${t.name}))`),
  check('role_name_valid', sql`length(btrim(name)) between 1 and 100`),
]);

// Single table for role-permission associations and individual exceptions (C23).
export const permissionRules = tenancy.table('permission_rule', {
  tenantId: uuid('tenant_id').notNull().references(() => tenants.tenantId),
  id: uuid('id').notNull().defaultRandom(),
  roleId: uuid('role_id'),
  membershipId: uuid('membership_id'),
  actionCode: text('action_code').notNull().references(() => permissions.code),
  effect: text('effect').notNull(),
  scope: text('scope').notNull(),
  fieldMask: jsonb('field_mask').$type<string[]>().notNull().default([]),
  delegable: boolean('delegable').notNull().default(false),
  expiresAt: instant('expires_at'),
  revokedAt: instant('revoked_at'),
  ...lifecycle(),
}, t => [
  primaryKey({ columns: [t.tenantId,t.id] }),
  foreignKey({ columns: [t.tenantId,t.roleId], foreignColumns: [roles.tenantId,roles.id] }),
  foreignKey({ name: 'permission_rule_membership_fk', columns: [t.tenantId,t.membershipId], foreignColumns: [memberships.tenantId,memberships.id] }),
  index('permission_rule_role').on(t.tenantId,t.roleId),
  index('permission_rule_member').on(t.tenantId,t.membershipId),
  index('permission_rule_action').on(t.actionCode),
  check('permission_rule_subject', sql`(role_id is null) <> (membership_id is null)`),
  check('permission_rule_effect', sql`effect in ('allow','deny') and (effect <> 'deny' or not delegable)`),
  check('permission_rule_scope', sql`scope in ('all','own','assigned','own_or_assigned')`),
  check('permission_rule_mask', sql`jsonb_typeof(field_mask) = 'array'`),
  check('permission_rule_expiry', sql`expires_at is null or expires_at > created_at`),
]);

export const membershipRoles = tenancy.table('membership_role', {
  tenantId: uuid('tenant_id').notNull(),
  membershipId: uuid('membership_id').notNull(),
  roleId: uuid('role_id').notNull(),
  startsAt: instant('starts_at').notNull().defaultNow(),
  endsAt: instant('ends_at'),
  ...lifecycle(),
}, t => [
  primaryKey({ columns: [t.tenantId,t.membershipId,t.roleId] }),
  foreignKey({ columns: [t.tenantId,t.roleId], foreignColumns: [roles.tenantId,roles.id] }),
  foreignKey({ name: 'membership_role_membership_fk', columns: [t.tenantId,t.membershipId], foreignColumns: [memberships.tenantId,memberships.id] }),
  index('membership_role_by_role').on(t.tenantId,t.roleId),
  check('membership_role_dates', sql`ends_at is null or ends_at > starts_at`),
]);

export const invitationRoles = tenancy.table('invitation_role', {
  tenantId: uuid('tenant_id').notNull(),
  invitationId: uuid('invitation_id').notNull(),
  roleId: uuid('role_id').notNull(),
  ...lifecycle(),
}, t => [
  primaryKey({ columns: [t.tenantId,t.invitationId,t.roleId] }),
  foreignKey({ columns: [t.tenantId,t.roleId], foreignColumns: [roles.tenantId,roles.id] }),
  foreignKey({ name: 'invitation_role_invitation_fk', columns: [t.tenantId,t.invitationId], foreignColumns: [invitations.tenantId,invitations.id] }),
  index('invitation_role_by_role').on(t.tenantId,t.roleId),
]);
