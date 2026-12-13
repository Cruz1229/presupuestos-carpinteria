import { createHmac, timingSafeEqual } from 'node:crypto';
import type { SessionClass } from './mfa-login-policy';
import { tokenDigest } from './session-policy';

export type CsrfScope = 'preauth' | 'tenant' | 'platform';
const canonical = (value: unknown): value is string => typeof value === 'string' &&
  /^[A-Za-z0-9_-]{43}$/.test(value) && Buffer.from(value,'base64url').toString('base64url') === value;
function cookieName(cls: SessionClass): string {
  if (cls === 'tenant') return '__Host-session';
  if (cls === 'platform') return '__Host-admin-session';
  throw new Error('Invalid session class');
}
const attributes = '; Path=/; Secure; HttpOnly; SameSite=Lax';
export function sessionCookie(cls: SessionClass, secret: string): string {
  tokenDigest(cls === 'platform' ? 'admin-session' : 'session',secret);
  return cookieName(cls)+'='+secret+attributes;
}
export function clearSessionCookie(cls: SessionClass): string {
  return cookieName(cls)+'='+attributes+'; Max-Age=0';
}
export function readSessionCookie(cls: SessionClass, header: unknown): string | null {
  const name = cookieName(cls);
  if (typeof header !== 'string' || header.length > 8192) return null;
  const matches = header.split(';').map(p=>p.trim()).filter(p=>p.split('=',1)[0].trim() === name);
  if (matches.length !== 1 || !matches[0].startsWith(name+'=')) return null;
  const value = matches[0].slice(name.length+1);
  return canonical(value) ? value : null;
}
// Bind to a separately generated, server-controlled preauth context or current
// session secret. The preauth lifecycle and HTTPS deployment remain external.
export class BrowserCsrf {
  private readonly key: Buffer;
  constructor(private readonly origin: string, key: Buffer) {
    const url = new URL(origin);
    if (url.protocol !== 'https:' || url.origin !== origin || !Buffer.isBuffer(key) || key.length !== 32)
      throw new Error('Invalid CSRF configuration');
    this.key = Buffer.from(key);
  }
  issue(scope: CsrfScope, context: string): string {
    if (!['preauth','tenant','platform'].includes(scope) || !canonical(context)) throw new Error('Invalid CSRF context');
    return createHmac('sha256',this.key).update('presupuestos:csrf:v1:'+scope+':'+context).digest('base64url');
  }
  allows(method: string, origin: unknown, scope: CsrfScope, context: string, submitted: unknown): boolean {
    if (!['POST','PUT','PATCH','DELETE'].includes(method) || origin !== this.origin || !canonical(submitted)) return false;
    try { return timingSafeEqual(Buffer.from(submitted,'base64url'),Buffer.from(this.issue(scope,context),'base64url')); }
    catch { return false; }
  }
}
