import { TotpVerifier } from './totp-verifier';
import { issueToken, tokenDigest } from './session-policy';
import { mfaChallengeIsCurrent, MfaLoginChallenge, MfaLoginAuthority, MfaChallengePolicy, SessionClass } from './mfa-login-policy';
import { decryptFactor, FactorEnvelope } from './mfa-secrets';

export interface LockedMfaLogin {
  challenge: MfaLoginChallenge;
  authority: MfaLoginAuthority;
  envelope: FactorEnvelope;
  lastAcceptedStep: bigint;
  now: Date;
  clockTrusted: boolean;
  abuseAllowed: boolean;
  policy: MfaChallengePolicy;
  absoluteMs: number;
  // Persisted key version must select a separately managed server key.
  factorKey: Buffer;
}
export interface MfaCommit {
  acceptedStep: bigint;
  sessionDigest: string;
  sessionClass: SessionClass;
  expiresAt: Date;
}
export interface LockedMfaTransaction {
  state: LockedMfaLogin;
  // Persist failed attempt and cumulative account counters, without storing the OTP.
  recordFailure(): Promise<void>;
  // Atomically recheck current state, clock, expiry, quota and replay; consume challenge,
  // advance step, insert session and audit. No effect on false; throw to roll back on error.
  consumeAndIssue(command: MfaCommit): Promise<boolean>;
}
export interface MfaRepository {
  // Lock account before challenge and factor. Resolve all authority and policy on server.
  // Resolve only after commit; reject on rollback or uncertain commit. No callback retry.
  withLockedChallenge<T>(digest: string, expectedClass: SessionClass,
    work: (tx: LockedMfaTransaction | null) => Promise<T>): Promise<T>;
}
export type MfaCompletion = {kind:'denied'} | {kind:'session';secret:string;expiresAt:Date};
const denied = (): MfaCompletion => ({kind:'denied'});

// Internal orchestration only; do not expose until a PostgreSQL adapter, abuse guards,
// quota-management flow, cookie/CSRF and auditing have been verified.
export class MfaSessionCompletion {
  constructor(private readonly repository: MfaRepository, private readonly verifier: Pick<TotpVerifier<unknown>, 'acceptedStep'>) {}

  async complete(challengeSecret: string, token: string, expectedClass: SessionClass): Promise<MfaCompletion> {
    if (!['tenant','platform'].includes(expectedClass)) return denied();
    let digest: string;
    try { digest=tokenDigest('mfa-login',challengeSecret); } catch { return denied(); }
    return this.repository.withLockedChallenge<MfaCompletion>(digest,expectedClass,async tx=>{
      if (!tx) return denied();
      const s=tx.state;
      if (s.challenge.sessionClass !== expectedClass || s.clockTrusted !== true || s.abuseAllowed !== true ||
          !mfaChallengeIsCurrent(s.challenge,s.authority,s.policy,s.now) ||
          typeof s.lastAcceptedStep !== 'bigint' || s.lastAcceptedStep < 0n ||
          !Number.isSafeInteger(s.absoluteMs) || s.absoluteMs <= 0) return denied();
      const expiresAt=new Date(s.now.getTime()+s.absoluteMs);
      if (!Number.isSafeInteger(expiresAt.getTime())) return denied();
      const seed=decryptFactor(s.envelope,s.factorKey,s.authority.userId,s.authority.factorId,s.envelope.keyVersion);
      let accepted: bigint | null;
      try { accepted=this.verifier.acceptedStep(seed,token,s.now,s.lastAcceptedStep,s.clockTrusted); }
      finally { seed.fill(0); }
      if (accepted === null) { await tx.recordFailure(); return denied(); }
      const session=issueToken(expectedClass==='platform'?'admin-session':'session');
      const committed=await tx.consumeAndIssue({acceptedStep:accepted,sessionDigest:session.digest,
        sessionClass:expectedClass,expiresAt});
      if (committed !== true) return denied();
      return {kind:'session',secret:session.secret,expiresAt};
    });
  }
}
