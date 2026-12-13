-- Candidate Phase 04.3c security migration, paired with generated context schema.
-- No runtime access or session issuance functions are enabled.
REVOKE ALL ON iam.mfa_login_context FROM PUBLIC, presupuestos_app;
--> statement-breakpoint
ALTER TABLE iam.mfa_login_context ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE iam.mfa_login_context FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON iam.mfa_login_context FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE FUNCTION iam.check_mfa_login_context() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE token_user uuid; token_purpose text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.token_id IS DISTINCT FROM OLD.token_id OR NEW.user_id IS DISTINCT FROM OLD.user_id OR
       NEW.factor_id IS DISTINCT FROM OLD.factor_id OR NEW.session_class IS DISTINCT FROM OLD.session_class OR
       NEW.failed_attempts < OLD.failed_attempts THEN
      RAISE EXCEPTION 'invalid MFA context mutation' USING ERRCODE = '23514';
    END IF;
  END IF;
  SELECT user_id,purpose INTO token_user,token_purpose
    FROM iam.identity_token WHERE id=NEW.token_id FOR UPDATE;
  IF NOT FOUND OR token_user IS DISTINCT FROM NEW.user_id OR token_purpose IS DISTINCT FROM 'mfa-login' THEN
    RAISE EXCEPTION 'invalid MFA token context' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$;
--> statement-breakpoint
CREATE TRIGGER check_mfa_login_context BEFORE INSERT OR UPDATE ON iam.mfa_login_context
FOR EACH ROW EXECUTE FUNCTION iam.check_mfa_login_context();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON iam.mfa_login_context
FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
-- Token identity/purpose cannot change after creation; prior routines only mutate lifecycle fields.
CREATE FUNCTION iam.reject_token_identity_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.user_id IS DISTINCT FROM OLD.user_id OR
     NEW.purpose IS DISTINCT FROM OLD.purpose OR NEW.digest IS DISTINCT FROM OLD.digest OR
     NEW.security_version IS DISTINCT FROM OLD.security_version THEN
    RAISE EXCEPTION 'immutable token identity' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$;
--> statement-breakpoint
CREATE TRIGGER immutable_token_identity BEFORE UPDATE ON iam.identity_token
FOR EACH ROW EXECUTE FUNCTION iam.reject_token_identity_mutation();
--> statement-breakpoint
REVOKE ALL ON FUNCTION iam.check_mfa_login_context(), iam.reject_token_identity_mutation()
FROM PUBLIC, presupuestos_app;
