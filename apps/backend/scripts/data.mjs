import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import pg from 'pg';
import dotenv from 'dotenv';

const mode = process.argv[2];
const seed = name => readFile('../../database/seeds/'+name+'.sql','utf8');
const ids = {
  a:'20000000-0000-4000-8000-000000000001', b:'20000000-0000-4000-8000-000000000002',
  ua:'10000000-0000-4000-8000-000000000001', ub:'10000000-0000-4000-8000-000000000002',
  ma:'30000000-0000-4000-8000-000000000001', mb:'30000000-0000-4000-8000-000000000002',
  ra:'40000000-0000-4000-8000-000000000001', rb:'40000000-0000-4000-8000-000000000002'
};
async function connect(migration) {
  const cfg = dotenv.parse(await readFile(migration ? '.env.migration' : '.env'));
  const role = migration ? 'presupuestos_migrator' : 'presupuestos_app';
  assert.equal(cfg.DB_HOST,'127.0.0.1'); assert.equal(cfg.DB_PORT,'5432');
  assert.equal(cfg.DB_NAME,'presupuestos_local'); assert.equal(cfg.DB_USER,role);
  assert.ok(cfg.DB_PASSWORD);
  const c = new pg.Client({host:cfg.DB_HOST,port:5432,database:cfg.DB_NAME,user:role,password:cfg.DB_PASSWORD,connectionTimeoutMillis:5000});
  await c.connect(); return c;
}
async function count(c,table,n) {
  const r=await c.query('select count(*)::int as n from '+table);
  assert.equal(r.rows[0].n,n);
}
async function rejects(c,sql,params,code) {
  await c.query('savepoint negative_case');
  try { await assert.rejects(c.query(sql,params), e=>e.code===code); }
  finally { await c.query('rollback to savepoint negative_case'); await c.query('release savepoint negative_case'); }
}
async function context(c,user,tenant) {
  await c.query("select set_config('app.actor_id',$1,true),set_config('app.tenant_id',$2,true)",[user,tenant]);
}
async function main() {
  if (!['seed','seed-dev','test'].includes(mode)) throw new Error('Unknown action');
  const m=await connect(true);
  try {
    if (mode!=='test') {
      await m.query('begin');
      try {
        await m.query(await seed('structural'));
        if (mode==='seed-dev') {
          // Refuse any nonempty tenant database instead of overwriting existing data.
          await m.query('lock table tenancy.tenant in share row exclusive mode');
          await count(m,'tenancy.tenant',0);
          await m.query(await seed('development'));
        }
        await m.query('commit');
        console.log('Seed completed:',mode);
      } catch(e) { await m.query('rollback'); throw e; }
      return;
    }
    // Persistent fixture required; tests do not change it.
    const roles=await m.query("select rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolreplication from pg_roles where rolname='presupuestos_app'");
    assert.equal(roles.rowCount,1);
    assert.ok(Object.values(roles.rows[0]).every(v=>v===false));
    const unsafe=await m.query(`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname in ('iam','tenancy','audit') and c.relkind='r'
      and (not c.relrowsecurity or not c.relforcerowsecurity or pg_has_role('presupuestos_app',c.relowner,'MEMBER'))`);
    assert.equal(unsafe.rowCount,0);
    const member=await m.query("select count(*)::int as n from pg_auth_members where member=(select oid from pg_roles where rolname='presupuestos_app')");
    assert.equal(member.rows[0].n,0);
    await m.query('begin');
    try {
      await rejects(m,'insert into tenancy.membership(tenant_id,user_id) values($1,$2)',[ids.a,ids.ua],'23505');
      await rejects(m,'insert into tenancy.membership_role(tenant_id,membership_id,role_id) values($1,$2,$3)',[ids.a,ids.ma,ids.rb],'23503');
      await rejects(m,"insert into tenancy.permission_rule(tenant_id,role_id,membership_id,action_code,effect,scope) values($1,$2,$3,'negocio.consultar','allow','all')",[ids.a,ids.ra,ids.ma],'23514');
      await rejects(m,"insert into tenancy.settings(tenant_id,dimension_unit) values(gen_random_uuid(),'cm')",[],'23514');
      await m.query('savepoint owner_check');
      await m.query('update tenancy.tenant set owner_membership_id=$1 where tenant_id=$2',[ids.mb,ids.a]);
      await rejects(m,'set constraints all immediate',[],'23503');
      await m.query('rollback to savepoint owner_check');
      await m.query('release savepoint owner_check');
      await m.query("update tenancy.tenant set name='temporary test' where tenant_id=$1",[ids.a]);
    } finally { await m.query('rollback'); }
    const persisted=await m.query('select name from tenancy.tenant where tenant_id=$1',[ids.a]);
    assert.equal(persisted.rows[0].name,'Taller ficticio A');
    const app=await connect(false);
    try {
      await count(app,'tenancy.tenant',0);
      await app.query('begin');
      await context(app,ids.ua,ids.a);
      const t=await app.query('select tenant_id from tenancy.tenant');
      assert.deepEqual(t.rows,[{tenant_id:ids.a}]);
      await count(app,'tenancy.settings',1);
      await count(app,'tenancy.membership',1);
      await count(app,'tenancy.membership_role',1);
      await count(app,'tenancy.role',1);
      await count(app,'tenancy.permission_rule',1);
      await rejects(app,'select * from iam.session',[],'42501');
      await rejects(app,'select * from tenancy.invitation',[],'42501');
      await rejects(app,'select * from audit.event',[],'42501');
      await rejects(app,"update tenancy.tenant set name='forbidden'",[],'42501');
      await rejects(app,'truncate tenancy.tenant',[],'42501');
      await rejects(app,'set role presupuestos_migrator',[],'42501');
      await context(app,ids.ua,ids.b); await count(app,'tenancy.tenant',0);
      await context(app,ids.ua,'invalid'); await count(app,'tenancy.tenant',0);
      await app.query('commit');
      await count(app,'tenancy.tenant',0);
      await app.query('begin'); await context(app,ids.ub,ids.b);
      assert.deepEqual((await app.query('select tenant_id from tenancy.tenant')).rows,[{tenant_id:ids.b}]);
      await app.query('rollback'); await count(app,'tenancy.tenant',0);
      console.log('Database integration checks passed.');
    } finally { await app.end(); }
  } finally { await m.end(); }
}
main().catch(e=>{console.error('Database data/test operation failed:',e.code||'CHECK_FAILED');process.exitCode=1;});
