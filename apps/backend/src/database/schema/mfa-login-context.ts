import { sql } from 'drizzle-orm';
import { uuid, text, integer, check, foreignKey } from 'drizzle-orm/pg-core';
import { iam, lifecycle } from './common';
import { identityTokens, totpFactors } from './auth-persistence';

// Internal metadata only. A custom migration enforces matching token purpose/user.
// No direct application-role access. Never store OTPs or session secrets here.
export const mfaLoginContexts = iam.table('mfa_login_context', {
  tokenId: uuid('token_id').primaryKey().references(() => identityTokens.id),
  userId: uuid('user_id').notNull(),
  factorId: uuid('factor_id').notNull(),
  sessionClass: text('session_class').notNull(),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  ...lifecycle(),
}, t => [
  foreignKey({ columns: [t.userId,t.factorId], foreignColumns: [totpFactors.userId,totpFactors.id] }),
  check('mfa_login_context_class', sql`session_class in ('tenant','platform')`),
  check('mfa_login_context_attempts', sql`failed_attempts >= 0`),
]);
