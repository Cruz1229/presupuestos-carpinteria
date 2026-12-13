require('reflect-metadata');
const test=require('node:test');
const assert=require('node:assert/strict');
const { Module }=require('@nestjs/common');
const { NestFactory }=require('@nestjs/core');
const { configureHttp }=require('../dist/common/http/configure-http');
const { TenantSessionController, SESSION_HTTP_AUTHORITY, SESSION_HTTP_CSRF }=require('../dist/identity/tenant-session.controller');
const { BrowserCsrf }=require('../dist/identity/browser-auth');
const { randomBytes,randomUUID }=require('node:crypto');

// Real Nest HTTP transport, synthetic authority. No database or production module.
// Secure cookie attributes are checked on the wire, not browser/TLS behavior.
test('tenant session HTTP boundary: identity, CSRF, revocation and safe failure',async()=>{
  const secret=randomBytes(32).toString('base64url');
  const admin=randomBytes(32).toString('base64url');
  const userId=randomUUID(), origin='https://example.invalid';
  const csrf=new BrowserCsrf(origin,randomBytes(32));
  const cookie='__Host-session='+secret;
  let active=true, unavailable=false, reads=0, revocations=0;
  const authority={
    async identity(s,cls){
      reads++;
      assert.equal(cls,'tenant');
      return active&&s===secret?{userId,sessionClass:'tenant'}:null;
    },
    async revokeOwn(s,cls){
      assert.equal(cls,'tenant');
      assert.equal(s,secret);
      if(unavailable)throw new Error('synthetic-private-error');
      revocations++;
      active=false;
    }
  };
  class TestModule {}
  Module({controllers:[TenantSessionController],providers:[
    {provide:SESSION_HTTP_AUTHORITY,useValue:authority},
    {provide:SESSION_HTTP_CSRF,useValue:csrf}
  ]})(TestModule);
  const app=await NestFactory.create(TestModule,{logger:false,abortOnError:false});
  configureHttp(app);
  try{
    await app.listen(0,'127.0.0.1');
    const base=await app.getUrl()+'/api/v1';
    const me=headers=>fetch(base+'/me',{headers});
    const logout=headers=>fetch(base+'/auth/logout',{method:'POST',headers});
    const denied=await me({});
    assert.equal(denied.status,401);
    assert.equal((await denied.json()).code,'E25-AUTH-REQUIRED');
    assert.equal((await me({cookie:'__Host-admin-session='+admin})).status,401);
    assert.equal((await me({cookie:cookie+'; '+cookie})).status,401);
    assert.equal(reads,0);
    const valid=await me({cookie});
    assert.equal(valid.status,200);
    assert.equal(valid.headers.get('cache-control'),'no-store');
    const body=await valid.json();
    assert.deepEqual(body,{user_id:userId,session_class:'tenant',csrf_token:csrf.issue('tenant',secret)});
    assert.ok(!JSON.stringify(body).includes(secret));
    assert.equal(reads,1);

    for(const headers of [
      {cookie},
      {cookie,origin,'x-csrf-token':csrf.issue('platform',secret)},
      {cookie,origin:'https://other.invalid','x-csrf-token':body.csrf_token},
      {cookie,'x-csrf-token':body.csrf_token},
      {cookie:cookie+'; '+cookie,origin,'x-csrf-token':body.csrf_token}
    ]){
      const rejected=await logout(headers);
      assert.equal(rejected.status,403);
      assert.equal(rejected.headers.get('set-cookie'),null);
      assert.equal((await rejected.json()).code,'E25-ACTION-DENIED');
    }
    assert.equal(revocations,0);
    assert.equal((await fetch(base+'/auth/logout',{headers:{cookie}})).status,404);
    const headers={cookie,origin,'x-csrf-token':body.csrf_token};
    unavailable=true;
    const error=await logout(headers);
    assert.equal(error.status,500);
    assert.equal(error.headers.get('set-cookie'),null);
    assert.ok(!(await error.text()).includes('synthetic-private-error'));
    assert.equal(active,true);
    assert.equal(revocations,0);
    unavailable=false;
    const ok=await logout(headers);
    assert.equal(ok.status,204);
    assert.equal(await ok.text(),'');
    assert.equal(ok.headers.get('set-cookie'),'__Host-session=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0');
    assert.equal(revocations,1);
    assert.equal((await me({cookie})).status,401);
  }finally{await app.close();}
});
