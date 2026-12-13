CREATE SCHEMA "audit";
--> statement-breakpoint
CREATE SCHEMA "iam";
--> statement-breakpoint
CREATE SCHEMA "tenancy";
--> statement-breakpoint
CREATE TABLE "iam"."platform_admin" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"state" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "platform_admin_state_valid" CHECK (state in ('active','revoked'))
);
--> statement-breakpoint
CREATE TABLE "iam"."session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"secret_digest" text NOT NULL,
	"class" text DEFAULT 'tenant' NOT NULL,
	"state" text DEFAULT 'active' NOT NULL,
	"auth_time" timestamp with time zone DEFAULT now() NOT NULL,
	"mfa_time" timestamp with time zone,
	"last_activity" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"security_version" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "session_secret_digest_unique" UNIQUE("secret_digest"),
	CONSTRAINT "session_digest_format" CHECK (secret_digest ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "session_class_valid" CHECK (class in ('tenant','platform')),
	CONSTRAINT "session_state_valid" CHECK (state in ('active','revoked','expired')),
	CONSTRAINT "session_times_valid" CHECK (expires_at > auth_time and last_activity >= auth_time and (mfa_time is null or mfa_time >= auth_time)),
	CONSTRAINT "session_revocation_valid" CHECK ((state = 'revoked') = (revoked_at is not null)),
	CONSTRAINT "session_version_valid" CHECK (security_version > 0)
);
--> statement-breakpoint
CREATE TABLE "iam"."user" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified_at" timestamp with time zone,
	"state" text DEFAULT 'pending' NOT NULL,
	"security_version" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "user_email_normalized" CHECK (email = lower(btrim(email)) and length(email) between 3 and 254),
	CONSTRAINT "user_name_valid" CHECK (length(btrim(name)) between 1 and 200),
	CONSTRAINT "user_state_valid" CHECK (state in ('pending','active','suspended','closed')),
	CONSTRAINT "user_security_version_positive" CHECK (security_version > 0),
	CONSTRAINT "user_active_verified" CHECK (state <> 'active' or email_verified_at is not null)
);
--> statement-breakpoint
CREATE TABLE "tenancy"."invitation" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"inviter_id" uuid NOT NULL,
	"target_email" text NOT NULL,
	"token_digest" text NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "invitation_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "invitation_token_digest_unique" UNIQUE("token_digest"),
	CONSTRAINT "invitation_email_normalized" CHECK (target_email = lower(btrim(target_email)) and length(target_email) between 3 and 254),
	CONSTRAINT "invitation_digest_format" CHECK (token_digest ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "invitation_state_valid" CHECK (state in ('pending','accepted','revoked','expired')),
	CONSTRAINT "invitation_expiry_valid" CHECK (expires_at > created_at),
	CONSTRAINT "invitation_acceptance_valid" CHECK ((state = 'accepted') = (accepted_at is not null) and (accepted_at is null or (accepted_at >= created_at and accepted_at < expires_at)))
);
--> statement-breakpoint
CREATE TABLE "tenancy"."membership" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"state" text DEFAULT 'active' NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "membership_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "membership_tenant_user_key" UNIQUE("tenant_id","user_id"),
	CONSTRAINT "membership_state_valid" CHECK (state in ('active','suspended','withdrawn')),
	CONSTRAINT "membership_dates_valid" CHECK (ends_at is null or ends_at > starts_at),
	CONSTRAINT "membership_withdrawn_end" CHECK (state <> 'withdrawn' or ends_at is not null)
);
--> statement-breakpoint
CREATE TABLE "tenancy"."settings" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"locale" text DEFAULT 'es-MX' NOT NULL,
	"currency" text DEFAULT 'MXN' NOT NULL,
	"timezone" text DEFAULT 'America/Mexico_City' NOT NULL,
	"dimension_unit" text DEFAULT 'mm' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "settings_currency_valid" CHECK (currency ~ '^[A-Z]{3}$'),
	CONSTRAINT "settings_unit_mm" CHECK (dimension_unit = 'mm'),
	CONSTRAINT "settings_timezone_valid" CHECK (length(btrim(timezone)) between 1 and 100)
);
--> statement-breakpoint
CREATE TABLE "tenancy"."tenant" (
	"tenant_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"state" text DEFAULT 'provisioning' NOT NULL,
	"owner_membership_id" uuid,
	"policy_version" bigint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "tenant_state_valid" CHECK (state in ('provisioning','active','suspended','closing','closed')),
	CONSTRAINT "tenant_owner_required" CHECK (state = 'provisioning' or owner_membership_id is not null),
	CONSTRAINT "tenant_name_valid" CHECK (length(btrim(name)) between 1 and 200),
	CONSTRAINT "tenant_policy_version_valid" CHECK (policy_version > 0)
);
--> statement-breakpoint
CREATE TABLE "tenancy"."invitation_role" (
	"tenant_id" uuid NOT NULL,
	"invitation_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "invitation_role_tenant_id_invitation_id_role_id_pk" PRIMARY KEY("tenant_id","invitation_id","role_id")
);
--> statement-breakpoint
CREATE TABLE "tenancy"."membership_role" (
	"tenant_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "membership_role_tenant_id_membership_id_role_id_pk" PRIMARY KEY("tenant_id","membership_id","role_id"),
	CONSTRAINT "membership_role_dates" CHECK (ends_at is null or ends_at > starts_at)
);
--> statement-breakpoint
CREATE TABLE "tenancy"."permission_rule" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"role_id" uuid,
	"membership_id" uuid,
	"action_code" text NOT NULL,
	"effect" text NOT NULL,
	"scope" text NOT NULL,
	"field_mask" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"delegable" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "permission_rule_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "permission_rule_subject" CHECK ((role_id is null) <> (membership_id is null)),
	CONSTRAINT "permission_rule_effect" CHECK (effect in ('allow','deny') and (effect <> 'deny' or not delegable)),
	CONSTRAINT "permission_rule_scope" CHECK (scope in ('all','own','assigned','own_or_assigned')),
	CONSTRAINT "permission_rule_mask" CHECK (jsonb_typeof(field_mask) = 'array'),
	CONSTRAINT "permission_rule_expiry" CHECK (expires_at is null or expires_at > created_at)
);
--> statement-breakpoint
CREATE TABLE "tenancy"."permission" (
	"code" text PRIMARY KEY NOT NULL,
	"description" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "permission_code_valid" CHECK (code ~ '^[a-z][a-z0-9_]*[.][a-z][a-z0-9_]*$')
);
--> statement-breakpoint
CREATE TABLE "tenancy"."role_template" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tenancy"."role" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"template_code" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "role_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "role_name_valid" CHECK (length(btrim(name)) between 1 and 100)
);
--> statement-breakpoint
CREATE TABLE "audit"."event" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid,
	"actor_membership_id" uuid,
	"action" text NOT NULL,
	"resource_type" text NOT NULL,
	"resource_id" uuid,
	"outcome" text NOT NULL,
	"request_id" uuid NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "audit_event_outcome" CHECK (outcome in ('success','denied','failure')),
	CONSTRAINT "audit_event_metadata" CHECK (jsonb_typeof(metadata) = 'object'),
	CONSTRAINT "audit_event_actor" CHECK (actor_membership_id is null or actor_user_id is not null)
);
--> statement-breakpoint
ALTER TABLE "iam"."platform_admin" ADD CONSTRAINT "platform_admin_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "iam"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "iam"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenancy"."invitation" ADD CONSTRAINT "invitation_tenant_id_tenant_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenancy"."tenant"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenancy"."invitation" ADD CONSTRAINT "invitation_tenant_id_inviter_id_membership_tenant_id_id_fk" FOREIGN KEY ("tenant_id","inviter_id") REFERENCES "tenancy"."membership"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenancy"."membership" ADD CONSTRAINT "membership_tenant_id_tenant_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenancy"."tenant"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenancy"."membership" ADD CONSTRAINT "membership_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "iam"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenancy"."settings" ADD CONSTRAINT "settings_tenant_id_tenant_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenancy"."tenant"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenancy"."invitation_role" ADD CONSTRAINT "invitation_role_tenant_id_role_id_role_tenant_id_id_fk" FOREIGN KEY ("tenant_id","role_id") REFERENCES "tenancy"."role"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenancy"."invitation_role" ADD CONSTRAINT "invitation_role_invitation_fk" FOREIGN KEY ("tenant_id","invitation_id") REFERENCES "tenancy"."invitation"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenancy"."membership_role" ADD CONSTRAINT "membership_role_tenant_id_role_id_role_tenant_id_id_fk" FOREIGN KEY ("tenant_id","role_id") REFERENCES "tenancy"."role"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenancy"."membership_role" ADD CONSTRAINT "membership_role_membership_fk" FOREIGN KEY ("tenant_id","membership_id") REFERENCES "tenancy"."membership"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenancy"."permission_rule" ADD CONSTRAINT "permission_rule_tenant_id_tenant_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenancy"."tenant"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenancy"."permission_rule" ADD CONSTRAINT "permission_rule_action_code_permission_code_fk" FOREIGN KEY ("action_code") REFERENCES "tenancy"."permission"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenancy"."permission_rule" ADD CONSTRAINT "permission_rule_tenant_id_role_id_role_tenant_id_id_fk" FOREIGN KEY ("tenant_id","role_id") REFERENCES "tenancy"."role"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenancy"."permission_rule" ADD CONSTRAINT "permission_rule_membership_fk" FOREIGN KEY ("tenant_id","membership_id") REFERENCES "tenancy"."membership"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenancy"."role" ADD CONSTRAINT "role_tenant_id_tenant_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenancy"."tenant"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenancy"."role" ADD CONSTRAINT "role_template_code_role_template_code_fk" FOREIGN KEY ("template_code") REFERENCES "tenancy"."role_template"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit"."event" ADD CONSTRAINT "event_tenant_id_tenant_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "tenancy"."tenant"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit"."event" ADD CONSTRAINT "event_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "iam"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit"."event" ADD CONSTRAINT "event_tenant_id_actor_membership_id_membership_tenant_id_id_fk" FOREIGN KEY ("tenant_id","actor_membership_id") REFERENCES "tenancy"."membership"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "session_user_state_expiry" ON "iam"."session" USING btree ("user_id","state","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "user_email_key" ON "iam"."user" USING btree ("email");--> statement-breakpoint
CREATE INDEX "invitation_tenant_email" ON "tenancy"."invitation" USING btree ("tenant_id","target_email","state");--> statement-breakpoint
CREATE INDEX "invitation_tenant_inviter" ON "tenancy"."invitation" USING btree ("tenant_id","inviter_id");--> statement-breakpoint
CREATE INDEX "membership_user_state" ON "tenancy"."membership" USING btree ("user_id","state","tenant_id");--> statement-breakpoint
CREATE INDEX "invitation_role_by_role" ON "tenancy"."invitation_role" USING btree ("tenant_id","role_id");--> statement-breakpoint
CREATE INDEX "membership_role_by_role" ON "tenancy"."membership_role" USING btree ("tenant_id","role_id");--> statement-breakpoint
CREATE INDEX "permission_rule_role" ON "tenancy"."permission_rule" USING btree ("tenant_id","role_id");--> statement-breakpoint
CREATE INDEX "permission_rule_member" ON "tenancy"."permission_rule" USING btree ("tenant_id","membership_id");--> statement-breakpoint
CREATE INDEX "permission_rule_action" ON "tenancy"."permission_rule" USING btree ("action_code");--> statement-breakpoint
CREATE UNIQUE INDEX "role_tenant_name_key" ON "tenancy"."role" USING btree ("tenant_id",lower(btrim("name")));--> statement-breakpoint
CREATE INDEX "audit_event_tenant_time" ON "audit"."event" USING btree ("tenant_id","created_at","id");--> statement-breakpoint
CREATE INDEX "audit_event_actor" ON "audit"."event" USING btree ("tenant_id","actor_membership_id");--> statement-breakpoint
CREATE INDEX "audit_event_request" ON "audit"."event" USING btree ("request_id");