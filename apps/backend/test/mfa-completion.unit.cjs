const test=require('node:test');
const assert=require('node:assert/strict');
const {TotpVerifier}=require('../dist/identity/totp-verifier');
const {MfaSessionCompletion}=require('../dist/identity/mfa-session-completion');
const {encryptFactor}=require('../dist/identity/mfa-secrets');
const {issueToken,tokenDigest}=require('../dist/identity/session-policy');
const now=new Date('2026-12-12T12:00:00Z'),step=BigInt(Math.floor(+now/30000));
const seed=Buffer.alloc(20,3),key=Buffer.alloc(32,4);
const userId='00000000-0000-0000-0000-000000000001',factorId='00000000-0000-0000-0000-000000000002';
const lib=(offsets=[0])=>({Secret:{fromHex:hex=>{assert.equal(hex,seed.toString('hex'));return hex;}},TOTP:class{
  constructor(options){assert.equal(options.algorithm,'SHA1');assert.equal(options.digits,6);assert.equal(options.period,30);}
  validate({token,timestamp,window}){assert.equal(window,0);return token==='012345'&&offsets.includes(timestamp/30000-Number(step))?0:null;}
}});
test('adapter accepts exact bounded interval, rejects replay, ambiguity and untrusted clock',()=>{
  const v=new TotpVerifier(lib([-1]));
  assert.equal(v.acceptedStep(seed,'012345',now,step-2n,true),step-1n);
  assert.equal(v.acceptedStep(seed,'012345',now,step-1n,true),null);
  assert.equal(v.acceptedStep(seed,'12345',now,null,true),null);
  assert.equal(v.acceptedStep(seed,'012345',now,null,false),null);
  assert.equal(new TotpVerifier(lib([0,1])).acceptedStep(seed,'012345',now,null,true),null);
  assert.equal(new TotpVerifier(lib([1])).acceptedStep(seed,'012345',now,step,true),step+1n);
});
function fixture(overrides={},commit=true){
  const challenge=issueToken('mfa-login'),writes=[],failures=[];
  const state={challenge:{purpose:'mfa-login',sessionClass:'tenant',userId,factorId,securityVersion:1n,
    createdAt:new Date(+now-60000),expiresAt:new Date(+now+60000),consumedAt:null,revokedAt:null,failedAttempts:0},
    authority:{sessionClass:'tenant',userId,factorId,securityVersion:1n,accountActive:true,emailVerified:true,
      factorActive:true,platformAuthorized:false},envelope:encryptFactor(seed,key,userId,factorId,1),
    lastAcceptedStep:step-1n,now,clockTrusted:true,abuseAllowed:true,policy:{maxAgeMs:300000,maxFailedAttempts:5},
    absoluteMs:3600000,factorKey:key,...overrides};
  const repository={withLockedChallenge:async(digest,cls,work)=>{
    assert.equal(digest,challenge.digest);assert.equal(cls,'tenant');
    return work({state,recordFailure:async()=>{failures.push(1);},consumeAndIssue:async cmd=>{writes.push(cmd);return commit;}});
  }};
  return {service:new MfaSessionCompletion(repository,new TotpVerifier(lib())),challenge,writes,failures};
}
test('successful proof delegates one atomic write and only returns opaque secret after success',async()=>{
  const f=fixture(),r=await f.service.complete(f.challenge.secret,'012345','tenant');
  assert.equal(r.kind,'session');assert.equal(f.writes.length,1);
  assert.equal(f.writes[0].acceptedStep,step);assert.equal(f.writes[0].sessionDigest,tokenDigest('session',r.secret));
  assert.equal(f.writes[0].sessionClass,'tenant');assert.equal(+r.expiresAt,+now+3600000);
  assert.notEqual(f.writes[0].sessionDigest,r.secret);assert.equal(f.failures.length,0);
});
test('wrong OTP and replay record failure without issuing session',async()=>{
  for(const [patch,otp] of [[{},'999999'],[{lastAcceptedStep:step},'012345']]){
    const f=fixture(patch);assert.deepEqual(await f.service.complete(f.challenge.secret,otp,'tenant'),{kind:'denied'});
    assert.equal(f.writes.length,0);assert.equal(f.failures.length,1);
  }
});
test('abuse block, untrusted clock, invalid challenge and failed atomic write never issue session',async()=>{
  for(const patch of [{abuseAllowed:false},{clockTrusted:false},{absoluteMs:0}]){
    const f=fixture(patch);assert.deepEqual(await f.service.complete(f.challenge.secret,'012345','tenant'),{kind:'denied'});
    assert.equal(f.writes.length,0);
  }
  const f=fixture({},false);assert.deepEqual(await f.service.complete(f.challenge.secret,'012345','tenant'),{kind:'denied'});
  assert.equal(f.writes.length,1);
  assert.deepEqual(await f.service.complete('bad','012345','tenant'),{kind:'denied'});
});
