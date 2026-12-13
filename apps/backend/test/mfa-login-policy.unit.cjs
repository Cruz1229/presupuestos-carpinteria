const test = require('node:test');
const assert = require('node:assert/strict');
const { loginDecision, mfaChallengeIsCurrent } = require('../dist/identity/mfa-login-policy');
const base = { accountActive:true,emailVerified:true,passwordVerified:true,sessionClass:'tenant',
  platformAuthorized:false,privilegedMembership:false,policyRequiresMfa:false,
  factorState:'absent',firstEnrollmentAuthorized:false };
test('ordinary account is eligible only after password and verification',()=>{
  assert.equal(loginDecision(base),'password-only-eligible');
  for(const patch of [{accountActive:false},{emailVerified:false},{passwordVerified:false},{policyRequiresMfa:undefined}])
    assert.equal(loginDecision({...base,...patch}),'denied');
});
test('active factor always requires MFA; privileged account cannot bypass enrollment',()=>{
  assert.equal(loginDecision({...base,factorState:'active'}),'mfa-required');
  for(const patch of [{privilegedMembership:true},{policyRequiresMfa:true},{sessionClass:'platform',platformAuthorized:true}]) {
    assert.equal(loginDecision({...base,...patch}),'denied');
    assert.equal(loginDecision({...base,...patch,firstEnrollmentAuthorized:true}),'enrollment-required');
    assert.equal(loginDecision({...base,...patch,factorState:'active'}),'mfa-required');
  }
  assert.equal(loginDecision({...base,sessionClass:'platform',factorState:'active'}),'denied');
  assert.equal(loginDecision({...base,factorState:'revoked',firstEnrollmentAuthorized:true}),'denied');
  assert.equal(loginDecision({...base,factorState:'pending'}),'denied');
});
const now=new Date('2026-12-12T12:00:00Z');
const u='00000000-0000-0000-0000-000000000001',f='00000000-0000-0000-0000-000000000002';
const authority={sessionClass:'tenant',userId:u,factorId:f,securityVersion:1n,
  accountActive:true,emailVerified:true,factorActive:true,platformAuthorized:false};
const challenge={purpose:'mfa-login',sessionClass:'tenant',userId:u,factorId:f,securityVersion:1n,
  createdAt:new Date(+now-60000),expiresAt:new Date(+now+240000),consumedAt:null,revokedAt:null,failedAttempts:0};
const policy={maxAgeMs:300000,maxFailedAttempts:5};
test('challenge only eligible within time and attempt boundaries',()=>{
  assert.equal(mfaChallengeIsCurrent(challenge,authority,policy,now),true);
  for(const patch of [{expiresAt:now},{createdAt:new Date(+now+1)},{expiresAt:new Date(+now+240001)},
    {failedAttempts:5},{failedAttempts:-1},{failedAttempts:1.5},{consumedAt:now},{revokedAt:now},
    {purpose:'mfa-recovery'},{securityVersion:0n}])
    assert.equal(mfaChallengeIsCurrent({...challenge,...patch},authority,policy,now),false);
  assert.equal(mfaChallengeIsCurrent(challenge,authority,{...policy,maxFailedAttempts:0},now),false);
});
test('challenge is bound to current account, factor, security version and audience',()=>{
  for(const patch of [{userId:f},{factorId:u},{securityVersion:2n},{accountActive:false},
    {emailVerified:false},{factorActive:false},{sessionClass:'platform'}])
    assert.equal(mfaChallengeIsCurrent(challenge,{...authority,...patch},policy,now),false);
  const platform={...challenge,sessionClass:'platform'};
  assert.equal(mfaChallengeIsCurrent(platform,{...authority,sessionClass:'platform'},policy,now),false);
  assert.equal(mfaChallengeIsCurrent(platform,{...authority,sessionClass:'platform',platformAuthorized:true},policy,now),true);
});
