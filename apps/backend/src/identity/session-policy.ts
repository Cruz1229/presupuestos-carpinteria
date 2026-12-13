// C16 §§ ID16-07/08/14/17. Funciones puras; no crean sesiones ni autentican.
import { createHash, randomBytes } from 'node:crypto';

export type TokenPurpose = 'session' | 'admin-session' | 'email-verification' | 'password-reset' | 'invitation' | 'mfa-login';
const purposes: readonly TokenPurpose[] = ['session','admin-session','email-verification','password-reset','invitation','mfa-login'];
export function tokenDigest(purpose: TokenPurpose, secret: string): string {
  if (!purposes.includes(purpose) || typeof secret !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(secret) ||
      Buffer.from(secret, 'base64url').toString('base64url') !== secret)
    throw new Error('Token inválido');
  return createHash('sha256').update('presupuestos:v1:' + purpose + ':' + secret).digest('hex');
}
export function issueToken(purpose: TokenPurpose) {
  const secret = randomBytes(32).toString('base64url');
  return { secret, digest: tokenDigest(purpose, secret) };
}
export function normalizePassword(input: string): string {
  if (typeof input !== 'string' || Buffer.byteLength(input, 'utf8') > 1024) throw new Error('Contraseña inválida');
  const normalized = input.normalize('NFC');
  const length = Array.from(normalized).length;
  if (length < 15 || length > 128 || /[\uD800-\uDFFF]/u.test(normalized)) throw new Error('Contraseña inválida');
  return normalized;
}
export interface SessionSnapshot {
  sessionClass: 'tenant' | 'platform';
  state: string;
  userState: string;
  emailVerified: boolean;
  securityVersion: bigint;
  userSecurityVersion: bigint;
  revokedAt: Date | null;
  authTime: Date;
  lastActivity: Date;
  expiresAt: Date;
  mfaTime: Date | null;
}
export interface SessionPolicy {
  idleMs: number;
  absoluteMs: number;
  requireMfa: boolean;
}
export function sessionIsCurrent(s: SessionSnapshot, expectedClass: SessionSnapshot['sessionClass'],
  policy: SessionPolicy, now: Date): boolean {
  // Política proporcionada por servidor según clase y perfil privilegiado; sin defaults permisivos.
  const n = now.getTime(), a = s.authTime.getTime(), l = s.lastActivity.getTime(), e = s.expiresAt.getTime();
  const m = s.mfaTime?.getTime();
  if (![n,a,l,e,policy.idleMs,policy.absoluteMs].every(Number.isSafeInteger) ||
    policy.idleMs <= 0 || policy.absoluteMs <= 0 || typeof policy.requireMfa !== 'boolean' ||
    !['tenant','platform'].includes(expectedClass) || s.sessionClass !== expectedClass ||
    s.state !== 'active' || s.userState !== 'active' || s.emailVerified !== true ||
    typeof s.securityVersion !== 'bigint' || s.securityVersion <= 0n ||
    s.securityVersion !== s.userSecurityVersion || s.revokedAt !== null ||
    a > l || l > n || a >= e || (m !== undefined && (!Number.isFinite(m) || m < a || m > n))) return false;
  if ((expectedClass === 'platform' || policy.requireMfa) && m === undefined) return false;
  return n < Math.min(e, a + policy.absoluteMs, l + policy.idleMs);
}
