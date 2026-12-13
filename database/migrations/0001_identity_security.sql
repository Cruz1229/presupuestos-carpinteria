-- SQL reviewed separately from generated Drizzle schema. Apply only through versioned migration.
ALTER TABLE tenancy.tenant ADD CONSTRAINT tenant_owner_same_tenant
  FOREIGN KEY (tenant_id, owner_membership_id) REFERENCES tenancy.membership(tenant_id,id)
  DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
CREATE FUNCTION tenancy.touch_row() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog AS $$
BEGIN
  NEW.created_at := OLD.created_at;
  NEW.updated_at := clock_timestamp();
  NEW.row_version := OLD.row_version + 1;
  RETURN NEW;
END; $$;
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON iam."user" FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON iam.session FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON iam.platform_admin FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON tenancy.tenant FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON tenancy.settings FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON tenancy.membership FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON tenancy.invitation FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON tenancy.permission FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON tenancy.role_template FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON tenancy.role FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON tenancy.permission_rule FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON tenancy.membership_role FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE TRIGGER touch_row BEFORE UPDATE ON tenancy.invitation_role FOR EACH ROW EXECUTE FUNCTION tenancy.touch_row();
--> statement-breakpoint
CREATE FUNCTION tenancy.reject_audit_mutation() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog AS $$
BEGIN RAISE EXCEPTION 'audit events are append only' USING ERRCODE = '55000'; END; $$;
--> statement-breakpoint
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON audit.event
FOR EACH STATEMENT EXECUTE FUNCTION tenancy.reject_audit_mutation();
--> statement-breakpoint
REVOKE ALL ON SCHEMA iam, tenancy, audit FROM PUBLIC, presupuestos_app;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA iam, tenancy, audit FROM PUBLIC, presupuestos_app;
--> statement-breakpoint
GRANT USAGE ON SCHEMA tenancy TO presupuestos_app;
--> statement-breakpoint
ALTER TABLE iam."user" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE iam."user" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON iam."user" FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE iam.session ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE iam.session FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON iam.session FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE iam.platform_admin ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE iam.platform_admin FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON iam.platform_admin FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE tenancy.tenant ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenancy.tenant FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON tenancy.tenant FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE tenancy.settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenancy.settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON tenancy.settings FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE tenancy.membership ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenancy.membership FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON tenancy.membership FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE tenancy.invitation ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenancy.invitation FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON tenancy.invitation FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE tenancy.permission ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenancy.permission FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON tenancy.permission FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE tenancy.role_template ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenancy.role_template FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON tenancy.role_template FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE tenancy.role ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenancy.role FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON tenancy.role FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE tenancy.permission_rule ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenancy.permission_rule FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON tenancy.permission_rule FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE tenancy.membership_role ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenancy.membership_role FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON tenancy.membership_role FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE tenancy.invitation_role ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenancy.invitation_role FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON tenancy.invitation_role FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE audit.event ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit.event FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY migration_maintenance ON audit.event FOR ALL TO presupuestos_migrator USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE FUNCTION tenancy.context_membership() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog AS $$
  SELECT m.id FROM tenancy.membership m
  JOIN tenancy.tenant t ON t.tenant_id = m.tenant_id
  JOIN iam."user" u ON u.id = m.user_id
  WHERE m.tenant_id = CASE WHEN current_setting('app.tenant_id', true) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN current_setting('app.tenant_id', true)::uuid END
    AND m.user_id = CASE WHEN current_setting('app.actor_id', true) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN current_setting('app.actor_id', true)::uuid END
    AND t.state = 'active' AND u.state = 'active' AND m.state = 'active'
    AND m.starts_at <= statement_timestamp() AND (m.ends_at IS NULL OR m.ends_at > statement_timestamp());
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION tenancy.context_membership() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION tenancy.context_membership() TO presupuestos_app;
--> statement-breakpoint
REVOKE ALL ON FUNCTION tenancy.touch_row(), tenancy.reject_audit_mutation() FROM PUBLIC;
--> statement-breakpoint
CREATE POLICY tenant_boundary ON tenancy.tenant AS RESTRICTIVE FOR ALL TO presupuestos_app
USING (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL)
WITH CHECK (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY tenant_boundary ON tenancy.settings AS RESTRICTIVE FOR ALL TO presupuestos_app
USING (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL)
WITH CHECK (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY tenant_boundary ON tenancy.membership AS RESTRICTIVE FOR ALL TO presupuestos_app
USING (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL)
WITH CHECK (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY tenant_boundary ON tenancy.invitation AS RESTRICTIVE FOR ALL TO presupuestos_app
USING (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL)
WITH CHECK (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY tenant_boundary ON tenancy.role AS RESTRICTIVE FOR ALL TO presupuestos_app
USING (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL)
WITH CHECK (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY tenant_boundary ON tenancy.permission_rule AS RESTRICTIVE FOR ALL TO presupuestos_app
USING (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL)
WITH CHECK (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY tenant_boundary ON tenancy.membership_role AS RESTRICTIVE FOR ALL TO presupuestos_app
USING (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL)
WITH CHECK (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY tenant_boundary ON tenancy.invitation_role AS RESTRICTIVE FOR ALL TO presupuestos_app
USING (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL)
WITH CHECK (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY tenant_boundary ON audit.event AS RESTRICTIVE FOR ALL TO presupuestos_app
USING (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL)
WITH CHECK (tenant_id::text = lower(current_setting('app.tenant_id',true)) AND (SELECT tenancy.context_membership()) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY tenant_read ON tenancy.tenant FOR SELECT TO presupuestos_app USING (true);
--> statement-breakpoint
CREATE POLICY settings_read ON tenancy.settings FOR SELECT TO presupuestos_app USING (true);
--> statement-breakpoint
CREATE POLICY membership_self ON tenancy.membership FOR SELECT TO presupuestos_app USING (id = (SELECT tenancy.context_membership()));
--> statement-breakpoint
CREATE POLICY assignment_self ON tenancy.membership_role FOR SELECT TO presupuestos_app USING
(membership_id = (SELECT tenancy.context_membership()) AND starts_at <= statement_timestamp() AND (ends_at IS NULL OR ends_at > statement_timestamp()));
--> statement-breakpoint
CREATE POLICY role_self ON tenancy.role FOR SELECT TO presupuestos_app USING
(archived_at IS NULL AND EXISTS (SELECT 1 FROM tenancy.membership_role mr WHERE mr.tenant_id = role.tenant_id AND mr.role_id = role.id));
--> statement-breakpoint
CREATE POLICY rule_self ON tenancy.permission_rule FOR SELECT TO presupuestos_app USING
(revoked_at IS NULL AND (expires_at IS NULL OR expires_at > statement_timestamp()) AND
 (membership_id = (SELECT tenancy.context_membership()) OR EXISTS
 (SELECT 1 FROM tenancy.role r WHERE r.tenant_id = permission_rule.tenant_id AND r.id = permission_rule.role_id)));
--> statement-breakpoint
GRANT SELECT ON tenancy.tenant, tenancy.settings, tenancy.membership, tenancy.membership_role, tenancy.role, tenancy.permission_rule TO presupuestos_app;
--> statement-breakpoint
-- No direct runtime INSERT/UPDATE/DELETE or access to credentials, invitations, audit or platform administration.
-- Add narrowly scoped operations only when identity and authorization are implemented.
ALTER DEFAULT PRIVILEGES IN SCHEMA iam, tenancy, audit REVOKE ALL ON TABLES FROM PUBLIC, presupuestos_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA iam, tenancy, audit REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
