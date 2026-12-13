// Dedicated disposable database only; never use the application's database.
import { readFile } from 'node:fs/promises';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import pg from 'pg';
import dotenv from 'dotenv';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

const database='presupuestos_mfa_concurrencia';
const role='presupuestos_migrator';
const hex=n=>randomBytes(n).toString('hex');
const cfg=dotenv.parse(await readFile('.env.migration'));
assert.equal(cfg.DB_HOST,'127.0.0.1');
assert.equal(cfg.DB_PORT,'5432');
assert.equal(cfg.DB_NAME,'presupuestos_local');
assert.equal(cfg.DB_USER,role);
assert.ok(cfg.DB_PASSWORD);
async function connect(){
  const c=new pg.Client({host:'127.0.0.1',port:5432,database,user:role,password:cfg.DB_PASSWORD,
    connectionTimeoutMillis:5000,statement_timeout:12000,lock_timeout:10000});
  await c.connect();
  try {
    const r=await one(c,"select current_database() as db,current_user as role,session_user as login,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb from pg_roles where rolname=current_user");
    assert.deepEqual(r,{db:database,role,login:role,rolsuper:false,rolbypassrls:false,rolcreaterole:false,rolcreatedb:false});
    return c;
  } catch(e){await c.end();throw e;}
}
async function one(c,s,p=[]){const r=await c.query(s,p);assert.equal(r.rowCount,1);return r.rows[0];}
async function step(c){return BigInt((await one(c,'select floor(extract(epoch from clock_timestamp())/30)::bigint as n')).n);}
async function fixture(c){
  const uid=randomUUID(),fid=randomUUID(),email='race-'+uid+'@example.invalid';
  await c.query("insert into iam.\"user\"(id,name,email,state,email_verified_at) values($1,'Synthetic concurrency test',$2,'active',clock_timestamp())",[uid,email]);
  // Non-authenticating placeholders: no valid password or encrypted factor.
  await c.query("insert into iam.credential(user_id,password_hash) values($1,'$argon2id$v=19$synthetic-invalid')",[uid]);
  await c.query("insert into iam.totp_factor(id,user_id,state,ciphertext,nonce,auth_tag,key_version,last_accepted_step,expires_at) values($1,$2,'active',$3,$4,$5,1,$6,clock_timestamp()+interval '10 minutes')",
    [fid,uid,hex(20),hex(12),hex(16),((await step(c))-3n).toString()]);
  return {uid,fid,email};
}
async function challenge(c,f){
  const digest=hex(32);
  const r=await one(c,"insert into iam.identity_token(user_id,purpose,digest,security_version,expires_at) values($1,'mfa-login',$2,1,clock_timestamp()+interval '5 minutes') returning id",[f.uid,digest]);
  await c.query("insert into iam.mfa_login_context(token_id,user_id,factor_id,session_class) values($1,$2,$3,'tenant')",[r.id,f.uid,f.fid]);
  return {digest,id:r.id};
}
async function consume(c,ch,s,d){
  return (await one(c,"select iam.consume_mfa_login($1,'tenant',$2,$3,clock_timestamp()+interval '60 seconds',120000,5,5,300,3,1) as ok",
    [ch.digest,s.toString(),d])).ok;
}
async function count(c,f,table,extra=''){
  return (await one(c,'select count(*)::int as n from iam.'+table+' where user_id=$1 '+extra,[f.uid])).n;
}
async function waitBlocked(a,b){
  const until=Date.now()+4000;
  while(Date.now()<until){
    if((await one(a,'select $1::int = any(pg_blocking_pids($2::int)) as blocked',[a.processID,b.processID])).blocked)return;
    await delay(25);
  }
  throw new Error('Expected concurrent lock not observed');
}
// Observe actual blocking before releasing transaction A. B is autocommit.
// Attach rejection handler immediately and always release A on failure.
async function race(a,b,first,second,commit){
  let pending;
  await a.query('begin');
  try{
    await first();
    pending=second().then(value=>({value}),error=>({error}));
    await waitBlocked(a,b);
    await a.query(commit?'commit':'rollback');
    const r=await pending;
    if(r.error)throw r.error;
    return r.value;
  }catch(e){
    await a.query('rollback').catch(()=>{});
    if(pending)await pending;
    throw e;
  }
}
async function main(){
  let a,b,label='preflight';
  try{
    a=await connect();
    // Refuse reuse, existing application tables or partially applied history.
    assert.equal((await one(a,"select count(*)::int as n from pg_namespace where nspname in ('iam','tenancy','audit','drizzle')")).n,0);
    assert.equal((await one(a,"select count(*)::int as n from pg_tables where schemaname='public'")).n,0);
    assert.equal((await one(a,"select has_database_privilege('presupuestos_app',current_database(),'CONNECT') as allowed")).allowed,false);
    const dir='../../database/migrations';
    const journal=JSON.parse(await readFile(dir+'/meta/_journal.json','utf8'));
    assert.deepEqual(journal.entries.map(e=>e.tag),['0000_identity_base','0001_identity_security','0002_auth_persistence','0003_auth_security','0004_mfa_login_context','0005_mfa_login_security','0006_mfa_session_transactions']);
    label='migrations';
    await migrate(drizzle(a),{migrationsFolder:dir,migrationsSchema:'drizzle',migrationsTable:'__drizzle_migrations'});
    const applied=(await a.query('select hash,created_at from drizzle.__drizzle_migrations order by created_at')).rows;
    assert.equal(applied.length,7);
    for(let i=0;i<7;i++){
      const e=journal.entries[i],body=await readFile(dir+'/'+e.tag+'.sql');
      assert.equal(applied[i].hash,createHash('sha256').update(body).digest('hex'));
      assert.equal(Number(applied[i].created_at),e.when);
    }
    b=await connect();
    assert.notEqual(a.processID,b.processID);

    label='01 simultaneous consumption';
    let f=await fixture(a),ch=await challenge(a,f),s=await step(a);
    const firstDigest=hex(32),secondDigest=hex(32);
    assert.equal(await race(a,b,async()=>assert.equal(await consume(a,ch,s,firstDigest),true),
      ()=>consume(b,ch,s,secondDigest),true),false);
    assert.equal(await count(a,f,'session'),1);
    assert.equal(await count(a,f,'auth_event',"and action='mfa.session_issued'"),1);
    assert.ok((await one(a,'select consumed_at from iam.identity_token where id=$1',[ch.id])).consumed_at instanceof Date);
    console.log('PASS '+label);

    label='02 rollback permits waiting consumer';
    f=await fixture(a);ch=await challenge(a,f);s=await step(a);
    const aborted=hex(32),winner=hex(32);
    assert.equal(await race(a,b,async()=>assert.equal(await consume(a,ch,s,aborted),true),
      ()=>consume(b,ch,s,winner),false),true);
    assert.equal(await count(a,f,'session'),1);
    assert.equal((await one(a,'select secret_digest from iam.session where user_id=$1',[f.uid])).secret_digest,winner);
    assert.equal(await count(a,f,'auth_event',"and action='mfa.session_issued'"),1);
    console.log('PASS '+label);

    label='03 password reset invalidates waiting challenge';
    f=await fixture(a);ch=await challenge(a,f);s=await step(a);
    assert.equal(await consume(a,ch,s-1n,hex(32)),true);
    ch=await challenge(a,f);
    const reset=hex(32);
    assert.equal((await one(a,'select iam.issue_password_reset($1,$2) as ok',[f.email,reset])).ok,true);
    assert.equal(await race(a,b,async()=>{
      assert.equal((await one(a,"select iam.confirm_password_reset($1,'$argon2id$v=19$synthetic-reset-invalid') as ok",[reset])).ok,true);
    },()=>consume(b,ch,s,hex(32)),true),false);
    assert.equal(await count(a,f,'session',"and state='active'"),0);
    assert.equal(await count(a,f,'session',"and state='revoked'"),1);
    assert.equal((await one(a,'select security_version from iam."user" where id=$1',[f.uid])).security_version,'2');
    const state=await one(a,'select consumed_at,revoked_at from iam.identity_token where id=$1',[ch.id]);
    assert.equal(state.consumed_at,null);assert.ok(state.revoked_at instanceof Date);
    console.log('PASS '+label);
    console.log('MFA concurrency checks passed: 3/3. Dedicated synthetic database retained.');
  }catch(e){
    console.error('MFA concurrency test failed at '+label+': '+(e.code||e.name||'CHECK_FAILED'));
    process.exitCode=1;
  }finally{
    try{if(b)await b.end();}finally{if(a)await a.end();}
  }
}
await main();
