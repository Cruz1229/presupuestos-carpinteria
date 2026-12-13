// Local synthetic SQL integration tests only. Never used by the application.
import { readFile } from 'node:fs/promises';
import { randomUUID, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import pg from 'pg';
import dotenv from 'dotenv';

const hex = n => randomBytes(n).toString('hex');
async function connect(migration) {
  const cfg=dotenv.parse(await readFile(migration?'.env.migration':'.env'));
  const role=migration?'presupuestos_migrator':'presupuestos_app';
  assert.equal(cfg.DB_HOST,'127.0.0.1');
  assert.equal(cfg.DB_PORT,'5432');
  assert.equal(cfg.DB_NAME,'presupuestos_local');
  assert.equal(cfg.DB_USER,role);
  assert.ok(cfg.DB_PASSWORD);
  const c=new pg.Client({host:cfg.DB_HOST,port:5432,database:cfg.DB_NAME,user:role,password:cfg.DB_PASSWORD,connectionTimeoutMillis:5000,statement_timeout:5000,lock_timeout:2000});
  await c.connect();
  try {
    const r=(await c.query('select current_database() as db,current_user as role,session_user as login')).rows[0];
    assert.deepEqual(r,{db:'presupuestos_local',role,login:role});
    return c;
  } catch(e) {await c.end();throw e;}
}
async function main() {
  const m=await connect(true);
  let app, active=false, label='preflight', passed=0;
  const q=(s,p=[])=>m.query(s,p);
  const one=async(s,p=[])=>{const r=await q(s,p);assert.equal(r.rowCount,1);return r.rows[0];};
  const check=async(name,work)=>{label=name;await work();passed++;console.log('PASS '+name);};
  const expectError=async(s,p,code)=>{
    await q('savepoint negative_case');
    try {await assert.rejects(q(s,p),e=>e.code===code);}
    finally {await q('rollback to savepoint negative_case');await q('release savepoint negative_case');}
  };
  try {
    await q('begin');active=true;
    // Refuse a database containing any non-fixture identity or tenant.
    const u=await one("select count(*)::int as n from iam.\"user\" where email not in ('fixture-a@example.invalid','fixture-b@example.invalid')");
    const t=await one("select count(*)::int as n from tenancy.tenant where tenant_id not in ('20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002')");
    assert.equal(u.n,0);assert.equal(t.n,0);
    const version=await one("select count(*)::int as n from drizzle.__drizzle_migrations");
    assert.equal(version.n,7);
    const uid=randomUUID(),fid=randomUUID(),email='mfa-test-'+uid+'@example.invalid';
    const step=(await one('select floor(extract(epoch from clock_timestamp())/30)::bigint as n')).n;
    await q("insert into iam.\"user\"(id,name,email,state,email_verified_at) values($1,'Synthetic MFA test',$2,'active',clock_timestamp())",[uid,email]);
    // Deliberately synthetic envelope, not decryptable; no real factor or usable login credential.
    await q("insert into iam.totp_factor(id,user_id,state,ciphertext,nonce,auth_tag,key_version,last_accepted_step,expires_at) values($1,$2,'active',$3,$4,$5,1,$6,clock_timestamp()+interval '10 minutes')",[fid,uid,hex(20),hex(12),hex(16),(BigInt(step)-2n).toString()]);
    const challenge=async(expired=false,cls='tenant',v='1')=>{
      const digest=hex(32);
      const r=await one("insert into iam.identity_token(user_id,purpose,digest,security_version,created_at,expires_at) values($1,'mfa-login',$2,$3,clock_timestamp()-interval '2 minutes',clock_timestamp()+($4::int)*interval '1 second') returning id",[uid,digest,v,expired?-1:180]);
      await q('insert into iam.mfa_login_context(token_id,user_id,factor_id,session_class) values($1,$2,$3,$4)',[r.id,uid,fid,cls]);
      return {id:r.id,digest};
    };
    const revokeChallenge=async(c)=>q("update iam.identity_token set revoked_at=clock_timestamp() where id=$1 and consumed_at is null and revoked_at is null",[c.id]);
    const consume=async(c,s,d,max=2,fail=5,cls='tenant')=>(await one("select iam.consume_mfa_login($1,$2,$3,$4,clock_timestamp()+interval '60 seconds',120000,5,$5,300,$6,1) as ok",[c.digest,cls,s,d,fail,max])).ok;
    const failure=async(c,max=5)=>(await one("select iam.record_mfa_failure($1,'tenant',$2) as ok",[c.digest,max])).ok;
    const state=async c=>one('select consumed_at,revoked_at from iam.identity_token where id=$1',[c.id]);
    const sid=hex(32);
    let c;
    await check('01 application role cannot access identity SQL',async()=>{
      app=await connect(false);
      await assert.rejects(app.query('select * from iam.totp_factor'),e=>e.code==='42501');
      await assert.rejects(app.query("select * from iam.lock_mfa_login($1,'tenant')",[hex(32)]),e=>e.code==='42501');
      const p=await one("select has_function_privilege('presupuestos_app','iam.consume_mfa_login(text,text,bigint,text,timestamptz,integer,integer,integer,integer,integer,integer)','EXECUTE') as ok");
      assert.equal(p.ok,false);
    });
    await check('02 class, expired and stale challenge denied',async()=>{
      c=await challenge(true);assert.equal(await consume(c,step,hex(32)),false);await revokeChallenge(c);
      c=await challenge(false,'tenant','2');assert.equal(await consume(c,step,hex(32)),false);await revokeChallenge(c);
      c=await challenge(false,'platform');assert.equal(await consume(c,step,hex(32),2,5,'platform'),false);await revokeChallenge(c);
    });
    await check('03 failure and audit persisted within transaction',async()=>{
      c=await challenge();
      assert.equal(await failure(c),true);
      assert.equal((await one('select failed_attempts from iam.mfa_login_context where token_id=$1',[c.id])).failed_attempts,1);
      assert.equal((await one("select count(*)::int as n from iam.auth_event where user_id=$1 and action='mfa.failure'",[uid])).n,1);
      assert.equal(await consume(c,step,hex(32),2,1),false);
      assert.equal((await state(c)).consumed_at,null);
    });
    await check('04 atomic issuance and challenge single use',async()=>{
      assert.equal(await consume(c,step,sid),true);
      assert.ok((await state(c)).consumed_at instanceof Date);
      assert.equal((await one('select last_accepted_step from iam.totp_factor where id=$1',[fid])).last_accepted_step,step);
      assert.equal((await one("select count(*)::int as n from iam.session where user_id=$1 and state='active' and secret_digest=$2 and mfa_time is not null",[uid,sid])).n,1);
      assert.equal(await consume(c,step,hex(32)),false);
    });
    await check('05 replay and full quota deny without consuming challenge',async()=>{
      c=await challenge();
      assert.equal(await consume(c,step,hex(32)),false);
      assert.equal(await consume(c,(BigInt(step)+1n).toString(),hex(32),1),false);
      assert.equal((await state(c)).consumed_at,null);
      assert.equal((await one("select count(*)::int as n from iam.session where user_id=$1 and state='active'",[uid])).n,1);
    });
    await check('06 failed insertion rolls back factor and challenge',async()=>{
      const next=(BigInt(step)+1n).toString();
      await expectError("select iam.consume_mfa_login($1,'tenant',$2,$3,clock_timestamp()+interval '60 seconds',120000,5,5,300,2,1)",[c.digest,next,sid],'23505');
      assert.equal((await state(c)).consumed_at,null);
      assert.equal((await one('select last_accepted_step from iam.totp_factor where id=$1',[fid])).last_accepted_step,step);
    });
    await check('07 own-session revocation and immutable audit',async()=>{
      assert.equal((await one("select iam.revoke_own_session($1,'platform') as ok",[sid])).ok,false);
      assert.equal((await one("select iam.revoke_own_session($1,'tenant') as ok",[sid])).ok,true);
      assert.equal((await one("select iam.revoke_own_session($1,'tenant') as ok",[sid])).ok,false);
      assert.equal((await one('select state from iam.session where secret_digest=$1',[sid])).state,'revoked');
      assert.equal((await one("select count(*)::int as n from iam.auth_event where user_id=$1 and action in ('mfa.session_issued','session.revoked')",[uid])).n,2);
      await expectError('delete from iam.auth_event where user_id=$1',[uid],'55000');
    });
    await check('08 exhausted attempts revoke challenge',async()=>{
      assert.equal(await failure(c,1),true);
      assert.ok((await state(c)).revoked_at instanceof Date);
      assert.equal(await failure(c,1),false);
      assert.equal(await consume(c,(BigInt(step)+1n).toString(),hex(32)),false);
    });
    label='rollback';
    await q('rollback');active=false;
    assert.equal((await one('select count(*)::int as n from iam."user" where id=$1',[uid])).n,0);
    console.log('MFA SQL integration checks passed: '+passed+'/8. All test fixtures rolled back.');
  } catch(e) {
    console.error('MFA SQL test failed at '+label+': '+(e.code||e.name||'CHECK_FAILED'));
    process.exitCode=1;
  } finally {
    try {if(active) await q('rollback');} finally {try {if(app) await app.end();} finally {await m.end();}}
  }
}
main().catch(e=>{console.error('MFA test setup failed: '+(e.code||e.name||'CHECK_FAILED'));process.exitCode=1;});
