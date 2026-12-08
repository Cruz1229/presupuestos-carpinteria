const test = require('node:test');
const assert = require('node:assert/strict');
const {randomBytes} = require('node:crypto');
const {PasswordHasher, validPasswordHash} = require('../dist/identity/password-hasher');
const {encryptFactor,decryptFactor,generateRecoveryCodes,recoveryDigest} = require('../dist/identity/mfa-secrets');

const phc = salt => '$argon2id$v=19$m=19456,t=2,p=1$'+salt.toString('base64').replace(/=+$/,'')+'$'+Buffer.alloc(32,7).toString('base64').replace(/=+$/,'');
test('Argon2id adapter contract with synthetic test double; not cryptographic validation',async()=>{
  const calls=[];
  const lib={argon2id:2,hash:async(p,o)=>{calls.push({p,o});return phc(o.salt)},verify:async(h,p)=>p==='abcdefghijklmnop'};
  const service=new PasswordHasher(lib,1);
  const a=await service.hash('abcdefghijklmnop'), b=await service.hash('abcdefghijklmnop');
  assert.notEqual(a,b);
  assert.equal(calls[0].o.salt.length,16);
  assert.equal(calls[0].o.type,2);
  assert.equal(calls[0].o.memoryCost,19456);
  assert.equal(await service.verify(a,'abcdefghijklmnop'),true);
  assert.equal(await service.verify(a,'abcdefghijklmnopx'),false);
  assert.equal(validPasswordHash(a),true);
  assert.equal(validPasswordHash(a.replace('m=19456','m=99999999')),false);
  await assert.rejects(()=>service.verify(a.replace('argon2id','argon2i'),'abcdefghijklmnop'));
  await assert.rejects(()=>service.hash('short'));
});
test('hash capacity is bounded and released after failure',async()=>{
  let release;
  const lib={argon2id:2,hash:async()=>new Promise((_,reject)=>{release=reject}),verify:async()=>true};
  const service=new PasswordHasher(lib,1);
  const pending=service.hash('abcdefghijklmnop');
  await assert.rejects(()=>service.hash('abcdefghijklmnop'),/capacity/);
  release(new Error('synthetic'));
  await assert.rejects(pending);
  assert.equal(await service.verify(phc(randomBytes(16)),'abcdefghijklmnop'),true);
});
const u='00000000-0000-0000-0000-000000000001',f='00000000-0000-0000-0000-000000000002';
test('AES-GCM round trip, fresh nonce, rejection on wrong key/context/tag',()=>{
  const key=randomBytes(32), seed=randomBytes(20), a=encryptFactor(seed,key,u,f,1);
  assert.deepEqual(decryptFactor(a,key,u,f,1),seed);
  assert.notEqual(a.nonce,encryptFactor(seed,key,u,f,1).nonce);
  assert.throws(()=>decryptFactor(a,randomBytes(32),u,f,1));
  assert.throws(()=>decryptFactor(a,key,f,u,1));
  assert.throws(()=>decryptFactor(a,key,u,f,2));
  const tag=Buffer.from(a.authTag,'hex');tag[0]^=1;
  assert.throws(()=>decryptFactor({...a,authTag:tag.toString('hex')},key,u,f,1));
});
test('recovery codes are distinct, canonical and purpose-separated',()=>{
  const codes=generateRecoveryCodes();
  assert.equal(codes.length,10);
  assert.equal(new Set(codes.map(c=>c.secret)).size,10);
  assert.equal(new Set(codes.map(c=>c.digest)).size,10);
  for(const c of codes){assert.equal(c.secret.length,22);assert.equal(c.digest,recoveryDigest(c.secret));}
  assert.throws(()=>recoveryDigest('short'));
});
