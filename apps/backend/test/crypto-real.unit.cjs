const test = require('node:test');
const assert = require('node:assert/strict');
const { createPasswordHasher, createTotpVerifier } = require('../dist/identity/crypto-adapters');
const { validPasswordHash } = require('../dist/identity/password-hasher');

// Fixed synthetic vector independently computed with argon2-cffi, Argon2id
// v19, t=2, m=19456 KiB, p=1, salt ASCII "0123456789abcdef", output 32 B.
const known = '$argon2id$v=19$m=19456,t=2,p=1$MDEyMzQ1Njc4OWFiY2RlZg$e9VvKcKkTn7mDy/iNdPVuBp/f23sg4VpbZyAr7jW3/Q';
const password = 'password-for-test-only';
test('real Argon2id verifies independent known vector and rejects wrong password', async () => {
  const h = createPasswordHasher(1);
  assert.equal(validPasswordHash(known), true);
  assert.equal(await h.verify(known, password), true);
  assert.equal(await h.verify(known, password + '!'), false);
});
test('real Argon2id emits canonical PHC with independent salts and NFC normalization', async () => {
  const h = createPasswordHasher(1);
  const a = await h.hash('synthetic-password-caf\u00e9');
  const b = await h.hash('synthetic-password-caf\u00e9');
  assert.equal(validPasswordHash(a), true);
  assert.equal(validPasswordHash(b), true);
  assert.notEqual(a.split('$')[4], b.split('$')[4]);
  assert.equal(await h.verify(a, 'synthetic-password-cafe\u0301'), true);
  assert.equal(await h.verify(a, 'synthetic-password-other'), false);
  await assert.rejects(() => h.verify(a.replace('m=19456', 'm=99999999'), password));
});
const seed = Buffer.from('12345678901234567890', 'ascii'); // public RFC test fixture only
// RFC 6238 Appendix B SHA1 vectors, reduced to six decimal digits.
const vectors = [
  [59, '287082'], [1111111109, '081804'], [1111111111, '050471'],
  [1234567890, '005924'], [2000000000, '279037'], [20000000000, '353130'],
];
test('real OTPAuth agrees with all six RFC 6238 SHA1 vectors at six digits', () => {
  const verifier = createTotpVerifier();
  for (const [seconds, otp] of vectors) {
    assert.equal(verifier.acceptedStep(seed, otp, new Date(seconds * 1000), null, true),
      BigInt(Math.floor(seconds / 30)));
  }
});
test('real OTPAuth accepts adjacent interval only within window and rejects replay', () => {
  const v = createTotpVerifier();
  const time = new Date(1234567890 * 1000);
  const step = BigInt(Math.floor(+time / 30000));
  for (const offset of [-30000, 0, 30000]) {
    assert.equal(v.acceptedStep(seed, '005924', new Date(+time + offset), step - 1n, true), step);
  }
  assert.equal(v.acceptedStep(seed, '005924', new Date(+time + 60000), null, true), null);
  assert.equal(v.acceptedStep(seed, '005924', time, step, true), null);
  assert.equal(v.acceptedStep(seed, '005924', time, null, false), null);
  assert.equal(v.acceptedStep(seed, '05924', time, null, true), null);
  assert.equal(v.acceptedStep(seed, '005925', time, null, true), null);
});
