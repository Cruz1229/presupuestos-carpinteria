import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export interface FactorEnvelope {
  keyVersion: number;
  nonce: string;
  ciphertext: string;
  authTag: string;
}
function aad(userId: string,factorId: string,keyVersion: number): Buffer {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  if (!uuid.test(userId) || !uuid.test(factorId) || !Number.isSafeInteger(keyVersion) || keyVersion < 1 || keyVersion > 2147483647)
    throw new Error('Invalid factor context');
  return Buffer.from(`presupuestos:totp:v1:${userId}:${factorId}:${keyVersion}`);
}
function keyCheck(key: Buffer): void {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('Invalid factor key');
}
// Key must come from a separately managed local secret; no default or storage in DB.
export function encryptFactor(seed: Buffer,key: Buffer,userId: string,factorId: string,keyVersion: number): FactorEnvelope {
  keyCheck(key);
  if (!Buffer.isBuffer(seed) || seed.length < 20 || seed.length > 64) throw new Error('Invalid factor seed');
  const context = aad(userId,factorId,keyVersion);
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm',key,nonce,{authTagLength:16});
  cipher.setAAD(context);
  const ciphertext = Buffer.concat([cipher.update(seed),cipher.final()]);
  return {keyVersion,nonce:nonce.toString('hex'),ciphertext:ciphertext.toString('hex'),authTag:cipher.getAuthTag().toString('hex')};
}
export function decryptFactor(value: FactorEnvelope,key: Buffer,userId: string,factorId: string,expectedKeyVersion: number): Buffer {
  keyCheck(key);
  if (value.keyVersion !== expectedKeyVersion || !/^[a-f0-9]{24}$/.test(value.nonce) ||
      !/^[a-f0-9]{32}$/.test(value.authTag) || !/^(?:[a-f0-9]{2}){20,64}$/.test(value.ciphertext)) throw new Error('Invalid factor envelope');
  const decipher = createDecipheriv('aes-256-gcm',key,Buffer.from(value.nonce,'hex'),{authTagLength:16});
  decipher.setAAD(aad(userId,factorId,value.keyVersion));
  decipher.setAuthTag(Buffer.from(value.authTag,'hex'));
  return Buffer.concat([decipher.update(Buffer.from(value.ciphertext,'hex')),decipher.final()]);
}
export function recoveryDigest(secret: string): string {
  if (typeof secret !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(secret) ||
      Buffer.from(secret,'base64url').toString('base64url') !== secret) throw new Error('Invalid recovery code');
  return createHash('sha256').update('presupuestos:v1:mfa-recovery-code:'+secret).digest('hex');
}
export function generateRecoveryCodes(): ReadonlyArray<{secret:string;digest:string}> {
  const codes = new Set<string>();
  while (codes.size < 10) codes.add(randomBytes(16).toString('base64url'));
  return [...codes].map(secret=>({secret,digest:recoveryDigest(secret)}));
}
