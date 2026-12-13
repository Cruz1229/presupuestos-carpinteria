const test=require('node:test');
const assert=require('node:assert/strict');
const {effectiveSessionPolicy,sessionAccess}=require('../dist/identity/session-access-policy');
// Synthetic values for tests only, not production configuration.
const limits={ordinary:{idleMs:60000,absoluteMs:120000,maxTotal:3},
  privileged:{idleMs:15000,absoluteMs:80000,maxTotal:2},maxPlatform:2};
const profile={complete:true,platformAuthorized:false,privilegedMembership:false,policyRequiresMfa:false,activeFactor:false};
const now=new Date('2026-12-12T12:00:00Z');
const s={sessionClass:'tenant',state:'active',userState:'active',emailVerified:true,securityVersion:1n,
  userSecurityVersion:1n,revokedAt:null,authTime:new Date(+now-20000),lastActivity:new Date(+now-5000),
  expiresAt:new Date(+now+60000),mfaTime:null};
test('strictest global profile applies even on tenant surface',()=>{
  assert.deepEqual(effectiveSessionPolicy(profile,'tenant',limits),{idleMs:60000,absoluteMs:120000,maxTotal:3,maxPlatform:2,requireMfa:false});
  for(const change of [{privilegedMembership:true},{platformAuthorized:true}]){
    assert.deepEqual(effectiveSessionPolicy({...profile,...change},'tenant',limits),{idleMs:15000,absoluteMs:80000,maxTotal:2,maxPlatform:2,requireMfa:true});
  }
  assert.equal(effectiveSessionPolicy({...profile,activeFactor:true},'tenant',limits).requireMfa,true);
  assert.equal(effectiveSessionPolicy({...profile,policyRequiresMfa:true},'tenant',limits).requireMfa,true);
});
test('unknown profile, invalid limits and unauthorized platform fail closed',()=>{
  assert.equal(effectiveSessionPolicy({...profile,complete:false},'tenant',limits),null);
  assert.equal(effectiveSessionPolicy(profile,'platform',limits),null);
  assert.equal(effectiveSessionPolicy(profile,'tenant',{...limits,privileged:{...limits.privileged,maxTotal:4}}),null);
  assert.equal(effectiveSessionPolicy(profile,'tenant',{...limits,maxPlatform:0}),null);
});
test('expired, revoked, wrong class, stale version and missing required MFA deny',()=>{
  const p=effectiveSessionPolicy(profile,'tenant',limits),c={total:1,platform:0};
  assert.equal(sessionAccess(s,'tenant',p,c,now),'authorized');
  for(const patch of [{expiresAt:now},{revokedAt:now},{securityVersion:2n},{sessionClass:'platform'},
    {lastActivity:new Date(+now-60000)}]) assert.equal(sessionAccess({...s,...patch},'tenant',p,c,now),'denied');
  assert.equal(sessionAccess(s,'tenant',effectiveSessionPolicy({...profile,privilegedMembership:true},'tenant',limits),c,now),'denied');
});
test('quota reduction restricts existing sessions without silent eviction',()=>{
  const p=effectiveSessionPolicy({...profile,privilegedMembership:true},'tenant',limits);
  const verified={...s,mfaTime:s.authTime};
  assert.equal(sessionAccess(verified,'tenant',p,{total:2,platform:0},now),'authorized');
  assert.equal(sessionAccess(verified,'tenant',p,{total:3,platform:0},now),'quota-restricted');
  assert.equal(sessionAccess(verified,'tenant',p,{total:0,platform:0},now),'denied');
  assert.equal(sessionAccess(verified,'tenant',p,{total:1,platform:2},now),'denied');
});
