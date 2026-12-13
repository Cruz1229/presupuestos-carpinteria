-- Phase 04.3d candidate: internal transactional operations only.
-- No SECURITY DEFINER, no runtime grants. Never run application as migrator.
-- All writers of identity/security state must lock iam.user first.
CREATE TABLE iam.auth_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES iam."user"(id),
  action text NOT NULL CHECK (action IN ('mfa.failure','mfa.session_issued','session.revoked')),
  object_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
CREATE INDEX auth_event_user_action_time ON iam.auth_event(user_id,action,created_at);
--> statement-breakpoint
REVOKE ALL ON iam.auth_event FROM PUBLIC, presupuestos_app;
--> statement-breakpoint
ALTER TABLE iam.auth_event ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE iam.auth_event FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON iam.auth_event FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE TRIGGER auth_event_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON iam.auth_event
FOR EACH STATEMENT EXECUTE FUNCTION tenancy.reject_audit_mutation();
--> statement-breakpoint
-- Server-provided limits are mandatory; values are not decided by the client.
-- Hold account lock through OTP verification and the final write, in one transaction.
CREATE FUNCTION iam.lock_mfa_login(p_digest text,p_class text)
RETURNS TABLE(token_id uuid,user_id uuid,factor_id uuid,session_class text,
  security_version bigint,created_at timestamptz,expires_at timestamptz,
  failed_attempts integer, ciphertext text,nonce text,auth_tag text,key_version integer,
  last_accepted_step bigint, observed_at timestamptz)
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE uid uuid; u iam."user"%ROWTYPE; t iam.identity_token%ROWTYPE;
  c iam.mfa_login_context%ROWTYPE; f iam.totp_factor%ROWTYPE; n timestamptz;
BEGIN
  IF p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$' OR p_class IS NULL OR p_class NOT IN ('tenant','platform') THEN RETURN; END IF;
  SELECT it.user_id INTO uid FROM iam.identity_token it WHERE it.digest=p_digest AND it.purpose='mfa-login';
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO u FROM iam."user" WHERE id=uid FOR UPDATE;
  IF NOT FOUND OR u.state <> 'active' OR u.email_verified_at IS NULL THEN RETURN; END IF;
  IF p_class='platform' AND NOT EXISTS(SELECT 1 FROM iam.platform_admin a WHERE a.user_id=uid AND a.state='active') THEN RETURN; END IF;
  SELECT * INTO t FROM iam.identity_token it WHERE it.digest=p_digest AND it.user_id=uid AND it.purpose='mfa-login' FOR UPDATE;
  IF NOT FOUND OR t.security_version <> u.security_version OR t.consumed_at IS NOT NULL OR t.revoked_at IS NOT NULL THEN RETURN; END IF;
  SELECT * INTO c FROM iam.mfa_login_context mc WHERE mc.token_id=t.id AND mc.user_id=uid AND mc.session_class=p_class FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO f FROM iam.totp_factor tf WHERE tf.id=c.factor_id AND tf.user_id=uid AND tf.state='active' FOR UPDATE;
  IF NOT FOUND OR f.last_accepted_step IS NULL THEN RETURN; END IF;
  n:=clock_timestamp();
  IF n<t.created_at OR n>=t.expires_at THEN RETURN; END IF;
  RETURN QUERY SELECT t.id,uid,f.id,c.session_class,u.security_version,t.created_at,t.expires_at,
    c.failed_attempts,f.ciphertext,f.nonce,f.auth_tag,f.key_version,f.last_accepted_step,n;
END; $$;
--> statement-breakpoint
CREATE FUNCTION iam.record_mfa_failure(p_digest text,p_class text,p_max_attempts integer)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE r record; n timestamptz; attempts integer;
BEGIN
  IF p_max_attempts IS NULL OR p_max_attempts<=0 THEN RETURN false; END IF;
  SELECT * INTO r FROM iam.lock_mfa_login(p_digest,p_class);
  IF NOT FOUND OR r.failed_attempts>=p_max_attempts THEN RETURN false; END IF;
  n:=clock_timestamp();
  IF n>=r.expires_at THEN RETURN false; END IF;
  UPDATE iam.mfa_login_context SET failed_attempts=failed_attempts+1 WHERE token_id=r.token_id
    RETURNING failed_attempts INTO attempts;
  IF attempts>=p_max_attempts THEN
    UPDATE iam.identity_token SET revoked_at=n WHERE id=r.token_id;
  END IF;
  INSERT INTO iam.auth_event(user_id,action,object_id,created_at) VALUES(r.user_id,'mfa.failure',r.token_id,n);
  RETURN true;
END; $$;
--> statement-breakpoint
-- Caller MUST have verified the OTP and trusted clock in this same transaction.
-- SQL rechecks replay, time, version, class, account-wide failures and session capacity.
-- Counts unexpired active sessions conservatively, including possibly idle-expired
-- sessions until the authoritative idle/profile policy is integrated. No eviction.
CREATE FUNCTION iam.consume_mfa_login(p_digest text,p_class text,p_step bigint,p_session_digest text,
  p_expires timestamptz,p_absolute_ms integer,p_max_attempts integer,p_account_failures integer,
  p_failure_window_seconds integer,p_max_total integer,p_max_platform integer)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE r record; n timestamptz; current_step bigint; total bigint; admin_count bigint; sid uuid;
BEGIN
  IF p_step IS NULL OR p_step<0 OR p_session_digest IS NULL OR p_session_digest !~ '^[0-9a-f]{64}$'
     OR p_expires IS NULL OR p_absolute_ms IS NULL OR p_absolute_ms<=0 OR p_max_attempts IS NULL OR p_max_attempts<=0
     OR p_account_failures IS NULL OR p_account_failures<=0 OR p_failure_window_seconds IS NULL OR p_failure_window_seconds<=0
     OR p_max_total IS NULL OR p_max_total<=0 OR p_max_platform IS NULL OR p_max_platform<=0 OR p_max_platform>p_max_total THEN RETURN false; END IF;
  SELECT * INTO r FROM iam.lock_mfa_login(p_digest,p_class);
  IF NOT FOUND OR r.failed_attempts>=p_max_attempts OR p_step<=r.last_accepted_step THEN RETURN false; END IF;
  n:=clock_timestamp();
  IF n<r.created_at OR n>=r.expires_at OR p_expires<=n OR p_expires>n+p_absolute_ms*interval '1 millisecond' THEN RETURN false; END IF;
  current_step:=floor(extract(epoch FROM n)/30)::bigint;
  IF p_step<current_step-1 OR p_step>current_step+1 THEN RETURN false; END IF;
  IF (SELECT count(*) FROM iam.auth_event e WHERE e.user_id=r.user_id AND e.action='mfa.failure'
      AND e.created_at>n-p_failure_window_seconds*interval '1 second')>=p_account_failures THEN RETURN false; END IF;
  SELECT count(*),count(*) FILTER (WHERE s.class='platform') INTO total,admin_count FROM iam.session s
    WHERE s.user_id=r.user_id AND s.state='active' AND s.revoked_at IS NULL AND s.expires_at>n AND s.security_version=r.security_version;
  IF total>=p_max_total OR (p_class='platform' AND admin_count>=p_max_platform) THEN RETURN false; END IF;
  -- Account, token, context and factor are still locked. Any write/audit failure aborts.
  UPDATE iam.totp_factor SET last_accepted_step=p_step WHERE id=r.factor_id AND user_id=r.user_id AND last_accepted_step<p_step;
  IF NOT FOUND THEN RAISE EXCEPTION 'MFA factor changed'; END IF;
  UPDATE iam.identity_token SET consumed_at=n WHERE id=r.token_id AND consumed_at IS NULL AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'MFA challenge changed'; END IF;
  INSERT INTO iam.session(user_id,secret_digest,class,auth_time,mfa_time,last_activity,expires_at,security_version)
    VALUES(r.user_id,p_session_digest,p_class,n,n,n,p_expires,r.security_version) RETURNING id INTO sid;
  INSERT INTO iam.auth_event(user_id,action,object_id,created_at) VALUES(r.user_id,'mfa.session_issued',sid,n);
  RETURN true;
END; $$;
--> statement-breakpoint
-- Logout by opaque session digest; never accept a user id from an HTTP client.
CREATE FUNCTION iam.revoke_own_session(p_digest text,p_class text)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE uid uuid; sid uuid; n timestamptz;
BEGIN
  IF p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$' OR p_class IS NULL OR p_class NOT IN ('tenant','platform') THEN RETURN false; END IF;
  SELECT user_id INTO uid FROM iam.session WHERE secret_digest=p_digest AND class=p_class;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM iam."user" WHERE id=uid FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  n:=clock_timestamp();
  UPDATE iam.session SET state='revoked',revoked_at=n WHERE user_id=uid AND secret_digest=p_digest
    AND class=p_class AND state='active' RETURNING id INTO sid;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO iam.auth_event(user_id,action,object_id,created_at) VALUES(uid,'session.revoked',sid,n);
  RETURN true;
END; $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION iam.lock_mfa_login(text,text),iam.record_mfa_failure(text,text,integer),
 iam.consume_mfa_login(text,text,bigint,text,timestamptz,integer,integer,integer,integer,integer,integer),
 iam.revoke_own_session(text,text) FROM PUBLIC, presupuestos_app;
