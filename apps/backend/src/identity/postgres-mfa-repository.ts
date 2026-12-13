import type { Pool, PoolClient } from 'pg';
import type { SessionClass } from './mfa-login-policy';
import type { LockedMfaTransaction, MfaRepository } from './mfa-session-completion';
import { tokenDigest } from './session-policy';

export interface LockedPolicy {
  maxAgeMs: number;
  maxFailedAttempts: number;
  absoluteMs: number;
  accountFailures: number;
  failureWindowSeconds: number;
  maxTotal: number;
  maxPlatform: number;
  clockTrusted: boolean;
  abuseAllowed: boolean;
  factorKey: Buffer;
}
// Mandatory internal resolver: account/origin/global limits, strictest profile,
// key version and trusted clock. No default permissive policy or client input.
// Must not start a separate identity transaction or release the account lock.
export type ResolveLockedPolicy = (userId: string, cls: SessionClass,
  keyVersion: number, observedAt: Date) => Promise<LockedPolicy | null>;
interface LockedRow {
  token_id: string; user_id: string; factor_id: string; session_class: SessionClass;
  security_version: string; created_at: Date; expires_at: Date; failed_attempts: number;
  ciphertext: string; nonce: string; auth_tag: string; key_version: number;
  last_accepted_step: string; observed_at: Date;
}
const digestValid = (s: string) => typeof s==='string' && /^[a-f0-9]{64}$/.test(s);
const classValid = (s: SessionClass) => s==='tenant'||s==='platform';
const positiveInt = (n: number) => Number.isInteger(n)&&n>0&&n<=2147483647;
function policyValid(p: LockedPolicy): boolean {
  return [p.maxAgeMs,p.maxFailedAttempts,p.absoluteMs,p.accountFailures,p.failureWindowSeconds,p.maxTotal,p.maxPlatform]
    .every(positiveInt) && p.maxPlatform<=p.maxTotal && p.clockTrusted===true &&
    p.abuseAllowed===true && Buffer.isBuffer(p.factorKey) && p.factorKey.length===32;
}

// Candidate adapter, intentionally NOT registered in AppModule. SQL routines have
// no runtime grants; it cannot authenticate until a separately reviewed grant
// strategy and concrete policy resolver exist. Never connect as migrator.
export class PostgresMfaRepository implements MfaRepository {
  constructor(private readonly pool: Pick<Pool,'connect'>, private readonly resolvePolicy: ResolveLockedPolicy) {}

  private async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client=await this.pool.connect();
    let discard=false, committing=false;
    try {
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      const role=await client.query("select current_user as current_role, session_user as login_role");
      if(role.rows[0]?.current_role!=='presupuestos_app'||role.rows[0]?.login_role!=='presupuestos_app')
        throw new Error('Invalid identity runtime role');
      const result=await work(client);
      committing=true;
      await client.query('COMMIT');
      return result;
    } catch {
      discard=committing;
      try { await client.query('ROLLBACK'); } catch { discard=true; }
      throw new Error('Identity transaction failed');
    } finally { client.release(discard); }
  }

  async withLockedChallenge<T>(digest: string, expectedClass: SessionClass,
    work: (tx: LockedMfaTransaction | null) => Promise<T>): Promise<T> {
    if(!digestValid(digest)||!classValid(expectedClass)) throw new Error('Invalid challenge context');
    return this.transaction(async client=>{
      const result=await client.query<LockedRow>('select * from iam.lock_mfa_login($1,$2)',[digest,expectedClass]);
      if(result.rows.length===0) return work(null);
      if(result.rows.length!==1) throw new Error('Invalid challenge result');
      const r=result.rows[0];
      if(r.session_class!==expectedClass) throw new Error('Invalid challenge class');
      const p=await this.resolvePolicy(r.user_id,expectedClass,r.key_version,r.observed_at);
      if(!p||!policyValid(p)) return work(null);
      const version=BigInt(r.security_version);
      const factorKey=Buffer.from(p.factorKey);
      let open=true, written=false;
      const once=()=>{
        if(!open||written) throw new Error('Identity transaction already used');
        written=true;
      };
      try {
        return await work({
          state:{
            challenge:{purpose:'mfa-login',sessionClass:expectedClass,userId:r.user_id,factorId:r.factor_id,
              securityVersion:version,createdAt:r.created_at,expiresAt:r.expires_at,consumedAt:null,revokedAt:null,failedAttempts:r.failed_attempts},
            authority:{sessionClass:expectedClass,userId:r.user_id,factorId:r.factor_id,securityVersion:version,
              accountActive:true,emailVerified:true,factorActive:true,platformAuthorized:expectedClass==='platform'},
            envelope:{ciphertext:r.ciphertext,nonce:r.nonce,authTag:r.auth_tag,keyVersion:r.key_version},
            lastAcceptedStep:BigInt(r.last_accepted_step),now:r.observed_at,clockTrusted:p.clockTrusted,
            abuseAllowed:p.abuseAllowed,policy:{maxAgeMs:p.maxAgeMs,maxFailedAttempts:p.maxFailedAttempts},
            absoluteMs:p.absoluteMs,factorKey
          },
          recordFailure:async()=>{
            once();
            const q=await client.query('select iam.record_mfa_failure($1,$2,$3) as ok',[digest,expectedClass,p.maxFailedAttempts]);
            if(q.rows[0]?.ok!==true) throw new Error('Failure recording rejected');
          },
          consumeAndIssue:async command=>{
            once();
            if(command.sessionClass!==expectedClass||!digestValid(command.sessionDigest)||
              typeof command.acceptedStep!=='bigint'||command.acceptedStep<0n||
              !(command.expiresAt instanceof Date)||!Number.isFinite(+command.expiresAt)) throw new Error('Invalid issuance command');
            const q=await client.query('select iam.consume_mfa_login($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as ok',
              [digest,expectedClass,command.acceptedStep.toString(),command.sessionDigest,command.expiresAt,
                p.absoluteMs,p.maxFailedAttempts,p.accountFailures,p.failureWindowSeconds,p.maxTotal,p.maxPlatform]);
            return q.rows[0]?.ok===true;
          }
        });
      } finally { open=false; factorKey.fill(0); }
    });
  }

  // Only call after CSRF validation. Successful transaction confirms revocation
  // or an already absent/inactive session. On DB error never claim remote logout.
  async revokeOwn(secret: string, cls: SessionClass): Promise<void> {
    if(!classValid(cls)) throw new Error('Invalid session class');
    const digest=tokenDigest(cls==='platform'?'admin-session':'session',secret);
    await this.transaction(async client=>{
      const result=await client.query('select iam.revoke_own_session($1,$2) as ok',[digest,cls]);
      if(typeof result.rows[0]?.ok!=='boolean') throw new Error('Invalid logout result');
    });
  }
}
