import { sql } from 'drizzle-orm';
import { pgSchema, timestamp, bigint, numeric } from 'drizzle-orm/pg-core';

export const iam = pgSchema('iam');
export const tenancy = pgSchema('tenancy');
export const audit = pgSchema('audit');
export const instant = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
export const lifecycle = () => ({
  createdAt: instant('created_at').notNull().defaultNow(),
  updatedAt: instant('updated_at').notNull().defaultNow(),
  rowVersion: bigint('row_version', { mode: 'bigint' }).notNull().default(sql`1`),
});
// Exact decimal strings; no JS Number or implicit typmod rounding.
// Each future magnitude must add finite/range/scale CHECK constraints (C20/C23).
export const exactDecimal = (name: string) => numeric(name);
export const millimetres = exactDecimal;
