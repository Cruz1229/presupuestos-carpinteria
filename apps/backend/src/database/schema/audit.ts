import { sql } from 'drizzle-orm';
import { uuid, text, jsonb, check, index, primaryKey, foreignKey } from 'drizzle-orm/pg-core';
import { audit, instant } from './common';
import { tenants, memberships } from './tenancy';
import { users } from './identity';

export const auditEvents = audit.table('event', {
  tenantId: uuid('tenant_id').notNull().references(() => tenants.tenantId),
  id: uuid('id').notNull().defaultRandom(),
  actorUserId: uuid('actor_user_id').references(() => users.id),
  actorMembershipId: uuid('actor_membership_id'),
  action: text('action').notNull(),
  resourceType: text('resource_type').notNull(),
  resourceId: uuid('resource_id'),
  outcome: text('outcome').notNull(),
  requestId: uuid('request_id').notNull(),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: instant('created_at').notNull().defaultNow(),
}, t => [
  primaryKey({ columns: [t.tenantId,t.id] }),
  foreignKey({ columns: [t.tenantId,t.actorMembershipId], foreignColumns: [memberships.tenantId,memberships.id] }),
  index('audit_event_tenant_time').on(t.tenantId,t.createdAt,t.id),
  index('audit_event_actor').on(t.tenantId,t.actorMembershipId),
  index('audit_event_request').on(t.requestId),
  check('audit_event_outcome', sql`outcome in ('success','denied','failure')`),
  check('audit_event_metadata', sql`jsonb_typeof(metadata) = 'object'`),
  check('audit_event_actor', sql`actor_membership_id is null or actor_user_id is not null`),
]);
