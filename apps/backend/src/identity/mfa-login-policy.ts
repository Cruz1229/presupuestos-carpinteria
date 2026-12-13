// C16 ID16-09/10/14/15: pure policy; no authentication or session issuance.
// Inputs must come from the server and locked database records, never from HTTP DTOs.
export type SessionClass = 'tenant' | 'platform';
export type FactorState = 'absent' | 'pending' | 'active' | 'revoked';
export type LoginDecision = 'denied' | 'enrollment-required' | 'mfa-required' | 'password-only-eligible';
export interface LoginContext {
  accountActive: boolean;
  emailVerified: boolean;
  passwordVerified: boolean;
  sessionClass: SessionClass;
  platformAuthorized: boolean;
  privilegedMembership: boolean;
  policyRequiresMfa: boolean;
  factorState: FactorState;
  // Only true for a verified, explicitly authorized first-enrollment flow.
  firstEnrollmentAuthorized: boolean;
}
export function loginDecision(c: LoginContext): LoginDecision {
  if ([c.accountActive,c.emailVerified,c.passwordVerified,c.platformAuthorized,
    c.privilegedMembership,c.policyRequiresMfa,c.firstEnrollmentAuthorized].some(v => typeof v !== 'boolean') ||
    !c.accountActive || !c.emailVerified || !c.passwordVerified ||
    !['tenant','platform'].includes(c.sessionClass) ||
    !['absent','pending','active','revoked'].includes(c.factorState) ||
    (c.sessionClass === 'platform' && !c.platformAuthorized)) return 'denied';
  if (c.factorState === 'active') return 'mfa-required';
  // A lost or revoked factor must go through recovery, not first enrollment.
  if (c.factorState === 'revoked') return 'denied';
  if (c.factorState === 'pending' || c.sessionClass === 'platform' ||
      c.privilegedMembership || c.policyRequiresMfa)
    return c.firstEnrollmentAuthorized ? 'enrollment-required' : 'denied';
  return 'password-only-eligible';
}

export interface MfaLoginChallenge {
  purpose: 'mfa-login';
  sessionClass: SessionClass;
  userId: string;
  factorId: string;
  securityVersion: bigint;
  createdAt: Date;
  expiresAt: Date;
  consumedAt: Date | null;
  revokedAt: Date | null;
  failedAttempts: number;
}
export interface MfaLoginAuthority {
  sessionClass: SessionClass;
  userId: string;
  factorId: string;
  securityVersion: bigint;
  accountActive: boolean;
  emailVerified: boolean;
  factorActive: boolean;
  platformAuthorized: boolean;
}
export interface MfaChallengePolicy {
  maxAgeMs: number;
  maxFailedAttempts: number;
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Eligibility alone is not proof of possession. Recheck in the same transaction
// as attempt recording, replay protection, token consumption and session creation.
export function mfaChallengeIsCurrent(c: MfaLoginChallenge, a: MfaLoginAuthority,
  policy: MfaChallengePolicy, now: Date): boolean {
  const n = now.getTime(), start = c.createdAt.getTime(), end = c.expiresAt.getTime();
  if (![n,start,end,policy.maxAgeMs,policy.maxFailedAttempts,c.failedAttempts].every(Number.isSafeInteger) ||
      policy.maxAgeMs <= 0 || policy.maxFailedAttempts <= 0 || c.failedAttempts < 0 ||
      c.failedAttempts >= policy.maxFailedAttempts || start > n || end <= start ||
      end-start > policy.maxAgeMs || n >= end || c.consumedAt !== null || c.revokedAt !== null ||
      c.purpose !== 'mfa-login' || !['tenant','platform'].includes(c.sessionClass) ||
      c.sessionClass !== a.sessionClass || !uuid.test(c.userId) || !uuid.test(c.factorId) ||
      c.userId !== a.userId || c.factorId !== a.factorId ||
      typeof c.securityVersion !== 'bigint' || c.securityVersion <= 0n ||
      c.securityVersion !== a.securityVersion || a.accountActive !== true ||
      a.emailVerified !== true || a.factorActive !== true ||
      (a.sessionClass === 'platform' && a.platformAuthorized !== true)) return false;
  return true;
}
