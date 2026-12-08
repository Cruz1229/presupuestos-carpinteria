import { randomBytes } from 'node:crypto';
import { normalizePassword } from './session-policy';

// Dependency port for node-argon2 (candidate). No fallback to weaker hashing.
// Parameters are initial C16 evaluation values, not production calibration.
export interface Argon2Library {
  readonly argon2id: 2;
  hash(password: string, options: { type: 2; version: number; memoryCost: number;
    timeCost: number; parallelism: number; hashLength: number; salt: Buffer }): Promise<string>;
  verify(encoded: string, password: string): Promise<boolean>;
}
const profile = Object.freeze({ type: 2 as const, version: 0x13,
  memoryCost: 19456, timeCost: 2, parallelism: 1, hashLength: 32 });

function canonicalBase64(text: string, bytes: number): boolean {
  const decoded = Buffer.from(text,'base64');
  return decoded.length === bytes && decoded.toString('base64').replace(/=+$/,'') === text;
}
export function validPasswordHash(encoded: string): boolean {
  if (typeof encoded !== 'string' || encoded.length > 512) return false;
  // Accept only the evaluated profile; add explicitly reviewed profiles when migrating.
  const m = /^\$argon2id\$v=19\$m=19456,t=2,p=1\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(encoded);
  return !!m && canonicalBase64(m[1],16) && canonicalBase64(m[2],32);
}
export class PasswordHasher {
  private running = 0;
  constructor(private readonly library: Argon2Library, private readonly capacity: number) {
    if (library.argon2id !== 2 || !Number.isSafeInteger(capacity) || capacity < 1 || capacity > 4)
      throw new Error('Invalid hash configuration');
  }
  private async bounded<T>(operation: () => Promise<T>): Promise<T> {
    if (this.running >= this.capacity) throw new Error('Hash capacity exhausted');
    this.running++;
    try { return await operation(); } finally { this.running--; }
  }
  async hash(password: string): Promise<string> {
    const normalized = normalizePassword(password);
    const encoded = await this.bounded(() => this.library.hash(normalized,{...profile,salt:randomBytes(16)}));
    if (!validPasswordHash(encoded)) throw new Error('Invalid hash profile');
    return encoded;
  }
  async verify(encoded: string,password: string): Promise<boolean> {
    const normalized = normalizePassword(password);
    if (!validPasswordHash(encoded)) throw new Error('Invalid stored hash profile');
    return this.bounded(() => this.library.verify(encoded,normalized));
  }
}
