import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import dotenv from 'dotenv';
import pg from 'pg';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../.env.migration', import.meta.url));
const role = 'presupuestos_migrator';
const db = 'presupuestos_local';
async function main() {
  let existing;
  try { existing = dotenv.parse(await readFile(file)); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  const cfg = {host:'127.0.0.1', port:5432, database:db, connectionTimeoutMillis:5000};
  if (existing) {
    if (existing.DB_HOST !== cfg.host || existing.DB_PORT !== '5432' || existing.DB_NAME !== db ||
        existing.DB_USER !== role || !existing.DB_PASSWORD) throw new Error('Invalid configuration');
    const c = new pg.Client({...cfg,user:role,password:existing.DB_PASSWORD});
    try { await c.connect(); await c.query('select 1'); } finally { await c.end(); }
    console.log('Existing migration credentials verified; no changes.');
    return;
  }
  const user = process.env.PRESUPUESTOS_SETUP_USER, password = process.env.PRESUPUESTOS_SETUP_PASSWORD;
  delete process.env.PRESUPUESTOS_SETUP_PASSWORD;
  delete process.env.PRESUPUESTOS_SETUP_USER;
  if (!user || !password) throw new Error('Administrator credentials required');
  const c = new pg.Client({...cfg,user,password});
  const secret = randomBytes(32).toString('hex');
  try {
    await c.connect();
    await c.query('begin');
    const {rows:[r]} = await c.query(`
      select current_database() as db,
        exists(select 1 from pg_roles where rolname='presupuestos_migrator') as existing,
        exists(select 1 from pg_roles where rolname='presupuestos_app' and not rolsuper and not rolbypassrls and not rolcreaterole and not rolcreatedb and not rolreplication) as app_ok,
        exists(select 1 from pg_database d join pg_roles r on r.oid=d.datdba where d.datname=current_database() and r.rolname='presupuestos_app') as app_owner
    `);
    if (r.db !== db || r.existing || !r.app_ok || r.app_owner) throw new Error('Unexpected database roles; manual review');
    // Reject inherited memberships or existing target schemas before changing permissions.
    const {rows:[x]} = await c.query(`select
      exists(select 1 from pg_auth_members m join pg_roles r on r.oid=m.member where r.rolname='presupuestos_app') as membership,
      exists(select 1 from pg_namespace where nspname in ('iam','tenancy','audit','drizzle')) as schemas`);
    if (x.membership || x.schemas) throw new Error('Existing roles or schemas need manual review');
    await c.query("create role presupuestos_migrator login nosuperuser nocreatedb nocreaterole noreplication nobypassrls password '"+secret+"'");
    await c.query('revoke all on database presupuestos_local from public, presupuestos_app');
    await c.query('grant connect on database presupuestos_local to presupuestos_app');
    await c.query('grant connect, create on database presupuestos_local to presupuestos_migrator');
    await c.query('revoke create on schema public from public, presupuestos_app');
    await c.query('commit');
    await writeFile(file, 'DB_HOST=127.0.0.1\nDB_PORT=5432\nDB_NAME='+db+'\nDB_USER='+role+'\nDB_PASSWORD='+secret+'\n', {flag:'wx',mode:0o600});
    console.log('Migration role created. Keep .env.migration private.');
  } catch (e) { await c.query('rollback').catch(()=>{}); throw e; }
  finally { await c.end(); }
}
main().catch(e=>{console.error('Migration role setup failed; no automatic deletion or password reset. Code:',e.code||'CHECK_FAILED');process.exitCode=1;});
