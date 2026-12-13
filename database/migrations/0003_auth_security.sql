-- Fase 04.2: custom migration after generated auth_persistence.
-- No application access is activated until the complete authentication service is reviewed.
REVOKE ALL ON iam.credential, iam.identity_token, iam.totp_factor, iam.recovery_code FROM PUBLIC, presupuestos_app;
--> statement-breakpoint
ALTER TABLE iam.credential ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE iam.credential FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON iam.credential FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE iam.identity_token ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE iam.identity_token FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON iam.identity_token FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE iam.totp_factor ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE iam.totp_factor FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON iam.totp_factor FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE iam.recovery_code ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE iam.recovery_code FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON iam.recovery_code FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON iam.credential FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON iam.identity_token FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON iam.totp_factor FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON iam.recovery_code FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
-- Internal operations: account lock precedes token/session writes. No runtime EXECUTE grant yet.
CREATE FUNCTION iam.register_pending(p_name text,p_email text,p_hash text,p_digest text,p_expires timestamptz)
RETURNS uuid LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE uid uuid;
BEGIN
  INSERT INTO iam."user"(name,email) VALUES(p_name,p_email)
    ON CONFLICT(email) DO NOTHING RETURNING id INTO uid;
  IF uid IS NULL THEN RETURN NULL; END IF;
  INSERT INTO iam.credential(user_id,password_hash) VALUES(uid,p_hash);
  INSERT INTO iam.identity_token(user_id,purpose,digest,security_version,expires_at)
    VALUES(uid,'email-verification',p_digest,1,p_expires);
  RETURN uid;
END; $$;
--> statement-breakpoint
CREATE FUNCTION iam.confirm_email(p_digest text,p_user uuid,p_version bigint)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE u iam."user"%ROWTYPE; n timestamptz;
BEGIN
  SELECT * INTO u FROM iam."user" WHERE id=p_user FOR UPDATE;
  IF NOT FOUND OR u.state <> 'pending' OR u.security_version <> p_version THEN RETURN false; END IF;
  n := clock_timestamp();
  UPDATE iam.identity_token SET consumed_at=n WHERE user_id=u.id AND purpose='email-verification'
    AND digest=p_digest AND security_version=u.security_version AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>n;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE iam."user" SET state='active',email_verified_at=n WHERE id=u.id;
  RETURN true;
END; $$;
--> statement-breakpoint
CREATE FUNCTION iam.issue_password_reset(p_email text,p_digest text)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE u iam."user"%ROWTYPE; n timestamptz;
BEGIN
  SELECT * INTO u FROM iam."user" WHERE email=p_email FOR UPDATE;
  IF NOT FOUND OR u.state <> 'active' OR u.email_verified_at IS NULL THEN RETURN false; END IF;
  n := clock_timestamp();
  UPDATE iam.identity_token SET revoked_at=n WHERE user_id=u.id AND purpose='password-reset'
    AND consumed_at IS NULL AND revoked_at IS NULL;
  INSERT INTO iam.identity_token(user_id,purpose,digest,security_version,created_at,expires_at)
    VALUES(u.id,'password-reset',p_digest,u.security_version,n,n+interval '30 minutes');
  RETURN true;
END; $$;
--> statement-breakpoint
CREATE FUNCTION iam.confirm_password_reset(p_digest text,p_hash text)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE uid uuid; u iam."user"%ROWTYPE; n timestamptz;
BEGIN
  SELECT user_id INTO uid FROM iam.identity_token WHERE purpose='password-reset' AND digest=p_digest;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO u FROM iam."user" WHERE id=uid FOR UPDATE;
  IF NOT FOUND OR u.state <> 'active' OR u.email_verified_at IS NULL THEN RETURN false; END IF;
  n := clock_timestamp();
  UPDATE iam.identity_token SET consumed_at=n WHERE user_id=uid AND purpose='password-reset' AND digest=p_digest
    AND security_version=u.security_version AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>n;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE iam.credential SET password_hash=p_hash WHERE user_id=uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'credential missing'; END IF;
  UPDATE iam."user" SET security_version=security_version+1 WHERE id=uid;
  UPDATE iam.session SET state='revoked',revoked_at=n WHERE user_id=uid AND state='active';
  UPDATE iam.identity_token SET revoked_at=n WHERE user_id=uid AND consumed_at IS NULL AND revoked_at IS NULL;
  -- Active TOTP and recovery codes are not reset by email. No session is issued.
  RETURN true;
END; $$;
--> statement-breakpoint
CREATE FUNCTION iam.advance_totp_step(p_user uuid,p_factor uuid,p_step bigint,p_version bigint)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE u iam."user"%ROWTYPE;
BEGIN
  -- Caller must validate the OTP against the decrypted seed and bounded clock window first.
  SELECT * INTO u FROM iam."user" WHERE id=p_user FOR UPDATE;
  IF NOT FOUND OR u.state <> 'active' OR u.security_version <> p_version THEN RETURN false; END IF;
  UPDATE iam.totp_factor SET last_accepted_step=p_step WHERE user_id=u.id AND id=p_factor AND state='active'
    AND p_step > last_accepted_step;
  RETURN FOUND;
END; $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION iam.register_pending(text,text,text,text,timestamptz),
  iam.confirm_email(text,uuid,bigint), iam.issue_password_reset(text,text),
  iam.confirm_password_reset(text,text), iam.advance_totp_step(uuid,uuid,bigint,bigint)
  FROM PUBLIC, presupuestos_app;
