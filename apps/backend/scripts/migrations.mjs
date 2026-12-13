import { readFile, writeFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import pg from 'pg';
import dotenv from 'dotenv';

const dir = resolve('../../database/migrations');
const journal = resolve(dir, 'meta/_journal.json');
const security = resolve('../../database/bootstrap/identity-security.sql');
const authSecurity = resolve('../../database/bootstrap/auth-security.sql');
const mfaSecurity = resolve('../../database/bootstrap/mfa-login-security.sql');
const sessionSecurity = resolve('../../database/bootstrap/mfa-session-transactions.sql');
const kit = (...args) => {
  // Invoke the JS entry directly rather than shell interpolation on Windows.
  const r = spawnSync(process.execPath, ['node_modules/drizzle-kit/bin.cjs', ...args], { stdio: 'inherit' });
  if (r.error || r.status !== 0) throw new Error('Drizzle Kit failed');
};
const readJournal = async () => JSON.parse(await readFile(journal, 'utf8'));
const hash = s => createHash('sha256').update(s).digest('hex');
const action = process.argv[2];
function requireAuthPair(j) {
  if (j.entries.length >= 3 && (j.entries[2]?.tag !== '0002_auth_persistence' || j.entries[3]?.tag !== '0003_auth_security')) {
    throw new Error('Incomplete authentication migration; review before applying');
  }
}
function requireMfaPair(j) {
  if (j.entries.length >= 5 && (j.entries[4]?.tag !== '0004_mfa_login_context' || j.entries[5]?.tag !== '0005_mfa_login_security')) {
    throw new Error('Incomplete MFA migration; review before applying');
  }
}
function requireSessionMigration(j) {
  if (j.entries.length>=7 && j.entries[6]?.tag !== '0006_mfa_session_transactions') throw new Error('Unexpected MFA session migration');
}
async function verifyHistory(client) {
  const j = await readJournal();
  requireAuthPair(j);
  requireMfaPair(j);
  requireSessionMigration(j);
  if (j.entries.length < 2 || j.entries[1].tag !== '0001_identity_security') throw new Error('Initial security migration missing');
  const found = await client.query("select to_regclass('drizzle.__drizzle_migrations') as name");
  const applied = found.rows[0].name ? (await client.query('select hash, created_at from drizzle.__drizzle_migrations order by created_at')).rows : [];
  if (applied.length > j.entries.length) throw new Error('Unexpected migration history');
  for (let i=0; i<applied.length; i++) {
    const e = j.entries[i];
    const body = await readFile(resolve(dir, e.tag+'.sql'), 'utf8');
    if (applied[i].hash !== hash(body) || Number(applied[i].created_at) !== e.when) throw new Error('Migration history differs; stop and review');
  }
  return { j, applied };
}
async function connect() {
  const cfg = dotenv.parse(await readFile('.env.migration'));
  if (cfg.DB_HOST !== '127.0.0.1' || cfg.DB_PORT !== '5432' || cfg.DB_NAME !== 'presupuestos_local' ||
      cfg.DB_USER !== 'presupuestos_migrator' || !cfg.DB_PASSWORD) throw new Error('Invalid migration configuration');
  const client = new pg.Client({host:cfg.DB_HOST, port:5432, database:cfg.DB_NAME, user:cfg.DB_USER, password:cfg.DB_PASSWORD, connectionTimeoutMillis:5000});
  await client.connect();
  try {
    const { rows: [role] } = await client.query("select current_user as name, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb from pg_roles where rolname=current_user");
    if (role.name !== 'presupuestos_migrator' || role.rolsuper || role.rolbypassrls || role.rolcreaterole || role.rolcreatedb) throw new Error('Unsafe migration role');
    return client;
  } catch (e) { await client.end(); throw e; }
}
async function main() {
  if (action === 'generate') {
    const existing = await readdir(dir);
    if (existing.some(name => !['.gitkeep','README.md'].includes(name))) throw new Error('Migration directory not empty; do not regenerate baseline');
    kit('generate','--config=drizzle.baseline.config.ts','--name=identity_base');
    const first = await readJournal();
    if (first.entries.length !== 1 || first.entries[0].tag !== '0000_identity_base') throw new Error('Unexpected initial migration');
    kit('generate','--config=drizzle.baseline.config.ts','--custom','--name=identity_security');
    const second = await readJournal();
    if (second.entries.length !== 2 || second.entries[1].tag !== '0001_identity_security') throw new Error('Unexpected custom migration');
    await writeFile(resolve(dir, second.entries[1].tag+'.sql'), await readFile(security));
    kit('check');
    console.log('Review and commit SQL and meta before applying. No database was changed.');
  } else if (action === 'auth') {
    const j = await readJournal();
    if (j.entries.length !== 2 || j.entries[0]?.tag !== '0000_identity_base' || j.entries[1]?.tag !== '0001_identity_security') throw new Error('Expected original baseline; do not regenerate existing migrations');
    kit('generate','--config=drizzle.auth.config.ts','--name=auth_persistence');
    const third = await readJournal();
    if (third.entries.length !== 3 || third.entries[2].tag !== '0002_auth_persistence') throw new Error('Unexpected authentication schema migration');
    kit('generate','--config=drizzle.auth.config.ts','--custom','--name=auth_security');
    const fourth = await readJournal();
    requireAuthPair(fourth);
    if (fourth.entries.length !== 4) throw new Error('Unexpected authentication migration count');
    await writeFile(resolve(dir,'0003_auth_security.sql'),await readFile(authSecurity));
    kit('check');
    console.log('Review and commit generated SQL and metadata before applying. No database was changed.');
  } else if (action === 'mfa') {
    const j = await readJournal();
    requireAuthPair(j);
    if (j.entries.length !== 4 || j.entries[0]?.tag !== '0000_identity_base' || j.entries[1]?.tag !== '0001_identity_security') throw new Error('Expected reviewed Phase 04.2 history');
    kit('generate','--name=mfa_login_context');
    const fifth = await readJournal();
    if (fifth.entries.length !== 5 || fifth.entries[4].tag !== '0004_mfa_login_context') throw new Error('Unexpected MFA context migration');
    kit('generate','--custom','--name=mfa_login_security');
    const sixth = await readJournal();
    requireMfaPair(sixth);
    if (sixth.entries.length !== 6) throw new Error('Unexpected MFA migration count');
    await writeFile(resolve(dir,'0005_mfa_login_security.sql'),await readFile(mfaSecurity));
    kit('check');
    console.log('Review and commit generated SQL and metadata before applying. No database was changed.');
  } else if (action === 'session') {
    const j=await readJournal();
    requireAuthPair(j);
    requireMfaPair(j);
    if (j.entries.length!==6 || j.entries[0]?.tag!=='0000_identity_base' || j.entries[1]?.tag!=='0001_identity_security') throw new Error('Expected reviewed Phase 04.3c history');
    kit('generate','--custom','--name=mfa_session_transactions');
    const seventh=await readJournal();
    requireSessionMigration(seventh);
    if(seventh.entries.length!==7) throw new Error('Unexpected session migration count');
    await writeFile(resolve(dir,'0006_mfa_session_transactions.sql'),await readFile(sessionSecurity));
    kit('check');
    console.log('Review and commit generated SQL and metadata before applying. No database was changed.');
  } else if (action === 'next') {
    const j = await readJournal();
    requireAuthPair(j);
    requireMfaPair(j);
    requireSessionMigration(j);
    if (j.entries.length < 7 || j.entries[1]?.tag !== '0001_identity_security') throw new Error('Authentication/MFA baseline incomplete; review db:generate:auth, db:generate:mfa and db:generate:session first');
    kit('generate');
  } else if (action === 'status' || action === 'migrate') {
    const client = await connect();
    try {
      // Session advisory lock serializes this runner. All migration commands use it.
      await client.query('select pg_advisory_lock(79234002)');
      const {j, applied} = await verifyHistory(client);
      if (action === 'migrate') {
        if (applied.length !== j.entries.length) {
          // Use Drizzle's actual node-postgres migrator on the locked connection.
          const { drizzle } = await import('drizzle-orm/node-postgres');
          const { migrate } = await import('drizzle-orm/node-postgres/migrator');
          await migrate(drizzle(client), { migrationsFolder: dir, migrationsSchema: 'drizzle', migrationsTable: '__drizzle_migrations' });
        }
        const after = await verifyHistory(client);
        if (after.applied.length !== after.j.entries.length) throw new Error('Incomplete migration');
      }
      const now = await verifyHistory(client);
      for (const [i,e] of now.j.entries.entries()) console.log(i < now.applied.length ? 'APPLIED' : 'PENDING', e.tag);
    } finally { await client.end(); }
  } else throw new Error('Unknown migration action');
}
main().catch(e => { console.error('Migration operation failed:', e.code || 'CHECK_FAILED'); process.exitCode=1; });
