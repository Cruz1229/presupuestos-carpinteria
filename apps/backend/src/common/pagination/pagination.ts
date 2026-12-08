import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { boundedText, invalid, optional, queryInteger, strictObject } from '../validation/strict-object.pipe';

// Provisional local limits; PC09 must validate before commercial use.
export function pageQuery(query: unknown) {
  const parsed = strictObject(query, { limit: optional(queryInteger(1, 100)),
    cursor: optional(boundedText(2048)) });
  return { limit: parsed.limit ?? 50, cursor: parsed.cursor };
}

export interface CursorScope {
  tenant: string;
  actor: string;
  audience: string;
  resource: string;
  filterDigest: string;
  order: string;
  version: string;
}
export interface CursorPosition { sort: string; id: string }
const aad = (s: CursorScope) => Buffer.from(JSON.stringify([
  s.tenant, s.actor, s.audience, s.resource, s.filterDigest, s.order, s.version
]));

export class CursorCodec {
  private readonly key: Buffer;
  constructor(key: Buffer, private readonly ttlMs: number) {
    if (key.length !== 32 || !Number.isSafeInteger(ttlMs) || ttlMs <= 0) throw new Error('Configuración de cursor inválida.');
    this.key = Buffer.from(key);
  }
  encode(scope: CursorScope, position: CursorPosition, now = Date.now()): string {
    if (!position.sort || position.sort.length > 256 || !position.id || position.id.length > 128) return invalid();
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, nonce);
    cipher.setAAD(aad(scope));
    const bytes = Buffer.concat([cipher.update(JSON.stringify({ ...position, exp: now + this.ttlMs })), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), bytes]).toString('base64url');
  }
  decode(scope: CursorScope, token: string, now = Date.now()): CursorPosition {
    try {
      if (typeof token !== 'string' || token.length > 2048 || !/^[A-Za-z0-9_-]+$/.test(token)) return invalid();
      const bytes = Buffer.from(token, 'base64url');
      if (bytes.length <= 28 || bytes.toString('base64url') !== token) return invalid();
      const decipher = createDecipheriv('aes-256-gcm', this.key, bytes.subarray(0, 12));
      decipher.setAAD(aad(scope));
      decipher.setAuthTag(bytes.subarray(12, 28));
      const parsed = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'));
      if (!Number.isSafeInteger(parsed.exp) || now >= parsed.exp ||
          typeof parsed.sort !== 'string' || !parsed.sort || parsed.sort.length > 256 ||
          typeof parsed.id !== 'string' || !parsed.id || parsed.id.length > 128) return invalid();
      return { sort: parsed.sort, id: parsed.id };
    } catch { return invalid(); }
  }
}

// Repository supplies rows in total stable order (including ID tie-breaker), with limit + 1.
export function pageResult<T>(rows: readonly T[], limit: number, cursorFor: (last: T) => string) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || rows.length > limit + 1) return invalid();
  const items = rows.slice(0, limit);
  const has_more = rows.length > limit;
  return { items, has_more, next_cursor: has_more ? cursorFor(items[items.length - 1]) : null };
}
