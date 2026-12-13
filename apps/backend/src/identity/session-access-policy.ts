import { sessionIsCurrent, type SessionPolicy, type SessionSnapshot } from './session-policy';
import type { SessionClass } from './mfa-login-policy';

// Complete, server-derived aggregate over ALL current memberships and platform
// authority. Unknown/incomplete profile must deny; never accept it from a DTO.
export interface IdentityProfile {
  complete: boolean;
  platformAuthorized: boolean;
  privilegedMembership: boolean;
  policyRequiresMfa: boolean;
  activeFactor: boolean;
}
export interface ProfileLimits {
  ordinary: { idleMs: number; absoluteMs: number; maxTotal: number };
  privileged: { idleMs: number; absoluteMs: number; maxTotal: number };
  maxPlatform: number;
}
export interface EffectiveSessionPolicy extends SessionPolicy {
  maxTotal: number;
  maxPlatform: number;
}
const positive = (n: number) => Number.isSafeInteger(n) && n > 0 && n <= 2147483647;

// C16 PI16-08/09/10: no approved numeric defaults; caller supplies reviewed limits.
export function effectiveSessionPolicy(profile: IdentityProfile, cls: SessionClass,
  limits: ProfileLimits): EffectiveSessionPolicy | null {
  const o = limits.ordinary, p = limits.privileged;
  if (profile.complete !== true || [profile.platformAuthorized,profile.privilegedMembership,
      profile.policyRequiresMfa,profile.activeFactor].some(x=>typeof x!=='boolean') ||
      (cls!=='tenant' && cls!=='platform') || (cls==='platform' && !profile.platformAuthorized) ||
      ![o.idleMs,o.absoluteMs,o.maxTotal,p.idleMs,p.absoluteMs,p.maxTotal,limits.maxPlatform].every(positive) ||
      o.idleMs>o.absoluteMs || p.idleMs>p.absoluteMs || p.idleMs>o.idleMs ||
      p.absoluteMs>o.absoluteMs || p.maxTotal>o.maxTotal || limits.maxPlatform>p.maxTotal) return null;
  const strict = cls==='platform' || profile.platformAuthorized || profile.privilegedMembership;
  const chosen = strict ? p : o;
  return { idleMs:chosen.idleMs, absoluteMs:chosen.absoluteMs, maxTotal:chosen.maxTotal,
    maxPlatform:limits.maxPlatform, requireMfa:strict || profile.policyRequiresMfa || profile.activeFactor };
}

export type SessionAccess = 'denied' | 'quota-restricted' | 'authorized';
export interface LiveSessionCounts { total: number; platform: number }
// Counts must reflect all valid sessions, including this one, under the same
// account lock and policy; a quota-restricted result never grants business access.
export function sessionAccess(snapshot: SessionSnapshot, cls: SessionClass,
  policy: EffectiveSessionPolicy | null, counts: LiveSessionCounts, now: Date): SessionAccess {
  if (!policy || !positive(policy.maxTotal) || !positive(policy.maxPlatform) ||
      policy.maxPlatform>policy.maxTotal || !Number.isSafeInteger(counts.total) || counts.total<1 ||
      !Number.isSafeInteger(counts.platform) || counts.platform<0 || counts.platform>counts.total ||
      (cls==='platform' && counts.platform<1) || !sessionIsCurrent(snapshot,cls,policy,now)) return 'denied';
  if (counts.total>policy.maxTotal || counts.platform>policy.maxPlatform) return 'quota-restricted';
  return 'authorized';
}
