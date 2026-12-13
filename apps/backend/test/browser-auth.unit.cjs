const test=require('node:test');
const assert=require('node:assert/strict');
const {sessionCookie,clearSessionCookie,readSessionCookie,BrowserCsrf}=require('../dist/identity/browser-auth');
const {issueToken}=require('../dist/identity/session-policy');
const secret=issueToken('session').secret, admin=issueToken('admin-session').secret;
test('host-only nonpersistent cookies with distinct audiences and explicit clearing',()=>{
  assert.equal(sessionCookie('tenant',secret),'__Host-session='+secret+'; Path=/; Secure; HttpOnly; SameSite=Lax');
  assert.equal(sessionCookie('platform',admin),'__Host-admin-session='+admin+'; Path=/; Secure; HttpOnly; SameSite=Lax');
  assert.equal(clearSessionCookie('tenant'),'__Host-session=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0');
  assert.throws(()=>sessionCookie('tenant','bad'));
});
test('strict cookie parsing rejects duplicate, malformed and wrong audience',()=>{
  assert.equal(readSessionCookie('tenant','__Host-session='+secret+'; __Host-admin-session='+admin),secret);
  assert.equal(readSessionCookie('platform','__Host-session='+secret),null);
  assert.equal(readSessionCookie('tenant','__Host-session='+secret+'; __Host-session='+secret),null);
  assert.equal(readSessionCookie('tenant','__Host-session=bad'),null);
  assert.equal(readSessionCookie('tenant',['__Host-session='+secret]),null);
});
test('CSRF binds to context, audience, exact HTTPS origin and mutation method',()=>{
  const csrf=new BrowserCsrf('https://localhost:3000',Buffer.alloc(32,7));
  const token=csrf.issue('preauth',secret);
  assert.equal(csrf.allows('POST','https://localhost:3000','preauth',secret,token),true);
  for(const [method,origin,scope,ctx,value] of [
    ['GET','https://localhost:3000','preauth',secret,token],
    ['POST',undefined,'preauth',secret,token],
    ['POST','https://localhost:3001','preauth',secret,token],
    ['POST','https://localhost:3000','tenant',secret,token],
    ['POST','https://localhost:3000','preauth',admin,token],
    ['POST','https://localhost:3000','preauth',secret,'bad'],
  ]) assert.equal(csrf.allows(method,origin,scope,ctx,value),false);
  assert.throws(()=>new BrowserCsrf('http://localhost:3000',Buffer.alloc(32,7)));
});
