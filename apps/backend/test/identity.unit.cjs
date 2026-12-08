const test = require('node:test');
const assert = require('node:assert/strict');
const { permits } = require('../dist/identity/permission-policy');
const { issueToken, tokenDigest, normalizePassword, sessionIsCurrent } = require('../dist/identity/session-policy');
const now = new Date('2026-12-08T12:00:00Z');
const req = { tenantId:'a', resourceTenantId:'a', membershipId:'m', ownerMembershipId:'m',
  assignedMembershipIds:[], actionCode:'quote.read', fields:['price'], knownFields:['price','cost'], now };
const rule = { tenantId:'a', actionCode:'quote.read', effect:'allow', scope:'own',
  fieldMask:['price'], expiresAt:null, revokedAt:null };
test('default deny, scope, action and tenant boundary', () => {
  assert.equal(permits(req, []), false);
  assert.equal(permits(req, [rule]), true);
  assert.equal(permits({...req, resourceTenantId:'b'}, [rule]), false);
  assert.equal(permits({...req, ownerMembershipId:'other'}, [rule]), false);
  assert.equal(permits(req, [{...rule, actionCode:'quote.write'}]), false);
  assert.equal(permits(req, [{...rule, tenantId:'b'}]), false);
});
test('individual deny wins, no wildcard or mixing scope and field', () => {
  assert.equal(permits(req, [rule,{...rule,effect:'deny',scope:'all'}]), false);
  assert.equal(permits({...req, fields:['cost']}, [rule,{...rule,scope:'assigned',fieldMask:['cost']}]), false);
  assert.equal(permits({...req, fields:['price','cost']}, [rule]), false);
  assert.equal(permits({...req, fields:['unknown']}, [{...rule,fieldMask:['unknown']}]), false);
  assert.equal(permits(req, [{...rule,fieldMask:[]}]), false);
  assert.equal(permits(req, [rule,{...rule,effect:'deny',fieldMask:[]}]), false);
});
test('expiry and revocation', () => {
  assert.equal(permits(req,[{...rule,expiresAt:now}]),false);
  assert.equal(permits(req,[{...rule,revokedAt:now}]),false);
});
test('opaque secrets and purpose separation', () => {
  const a = issueToken('session'), b = issueToken('session');
  assert.match(a.digest,/^[a-f0-9]{64}$/);
  assert.equal(a.secret.length,43);
  assert.notEqual(a.secret,b.secret);
  assert.equal(a.digest,tokenDigest('session',a.secret));
  assert.notEqual(a.digest,tokenDigest('password-reset',a.secret));
  assert.throws(()=>tokenDigest('session','bad'));
});
test('password normalization without trimming', () => {
  assert.equal(normalizePassword('  abcdefghijklm  '),'  abcdefghijklm  ');
  assert.equal(normalizePassword('abcdefghijklmne\u0301'),'abcdefghijklmn é'.replace(' ',''));
  assert.throws(()=>normalizePassword('short'));
  assert.throws(()=>normalizePassword('a'.repeat(129)));
});
const snapshot = {sessionClass:'tenant',state:'active',userState:'active',emailVerified:true,
  securityVersion:1n,userSecurityVersion:1n,revokedAt:null,authTime:new Date(now-3600000),
  lastActivity:new Date(now-60000),expiresAt:new Date(+now+3600000),mfaTime:null};
const policy = {idleMs:3600000,absoluteMs:43200000,requireMfa:false};
test('session boundaries, class separation, revocation and MFA', () => {
  assert.equal(sessionIsCurrent(snapshot,'tenant',policy,now),true);
  assert.equal(sessionIsCurrent(snapshot,'platform',policy,now),false);
  for(const s of [{state:'revoked'},{revokedAt:now},{emailVerified:false},{userState:'suspended'},
    {userSecurityVersion:2n},{expiresAt:now},{lastActivity:new Date(+now+1)}])
    assert.equal(sessionIsCurrent({...snapshot,...s},'tenant',policy,now),false);
  assert.equal(sessionIsCurrent(snapshot,'tenant',{...policy,idleMs:60000},now),false);
  assert.equal(sessionIsCurrent(snapshot,'tenant',{...policy,absoluteMs:3600000},now),false);
  assert.equal(sessionIsCurrent(snapshot,'tenant',{...policy,requireMfa:true},now),false);
  assert.equal(sessionIsCurrent({...snapshot,sessionClass:'platform'},'platform',policy,now),false);
});
