CREATE TABLE "iam"."credential" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "credential_argon2id" CHECK (length(password_hash) <= 512 and password_hash like '$argon2id$v=19$%')
);
--> statement-breakpoint
CREATE TABLE "iam"."identity_token" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"digest" text NOT NULL,
	"security_version" bigint NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "identity_token_digest_unique" UNIQUE("digest"),
	CONSTRAINT "identity_token_purpose" CHECK (purpose in ('email-verification','password-reset','mfa-login','mfa-enrollment','mfa-recovery')),
	CONSTRAINT "identity_token_digest" CHECK (digest ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "identity_token_version" CHECK (security_version > 0),
	CONSTRAINT "identity_token_times" CHECK (expires_at > created_at and (consumed_at is null or (consumed_at >= created_at and consumed_at < expires_at)) and (revoked_at is null or revoked_at >= created_at) and (consumed_at is null or revoked_at is null))
);
--> statement-breakpoint
CREATE TABLE "iam"."recovery_code" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"factor_id" uuid NOT NULL,
	"digest" text NOT NULL,
	"consumed_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "recovery_code_digest_unique" UNIQUE("digest"),
	CONSTRAINT "recovery_code_digest" CHECK (digest ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "recovery_code_times" CHECK ((consumed_at is null or consumed_at >= created_at) and (revoked_at is null or revoked_at >= created_at) and (consumed_at is null or revoked_at is null))
);
--> statement-breakpoint
CREATE TABLE "iam"."totp_factor" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"ciphertext" text NOT NULL,
	"nonce" text NOT NULL,
	"auth_tag" text NOT NULL,
	"key_version" integer NOT NULL,
	"last_accepted_step" bigint,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "totp_factor_user_id_key" UNIQUE("user_id","id"),
	CONSTRAINT "totp_factor_state" CHECK (state in ('pending','active','revoked')),
	CONSTRAINT "totp_factor_envelope" CHECK (key_version > 0 and nonce ~ '^[0-9a-f]{24}$' and auth_tag ~ '^[0-9a-f]{32}$' and ciphertext ~ '^[0-9a-f]{40,128}$' and length(ciphertext) % 2 = 0),
	CONSTRAINT "totp_factor_step" CHECK ((last_accepted_step is null or last_accepted_step >= 0) and (state <> 'active' or last_accepted_step is not null)),
	CONSTRAINT "totp_factor_expiry" CHECK (expires_at > created_at)
);
--> statement-breakpoint
ALTER TABLE "iam"."credential" ADD CONSTRAINT "credential_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "iam"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."identity_token" ADD CONSTRAINT "identity_token_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "iam"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."recovery_code" ADD CONSTRAINT "recovery_code_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "iam"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."recovery_code" ADD CONSTRAINT "recovery_code_user_id_factor_id_totp_factor_user_id_id_fk" FOREIGN KEY ("user_id","factor_id") REFERENCES "iam"."totp_factor"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."totp_factor" ADD CONSTRAINT "totp_factor_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "iam"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "identity_token_user_purpose" ON "iam"."identity_token" USING btree ("user_id","purpose","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "identity_token_one_pending" ON "iam"."identity_token" USING btree ("user_id","purpose") WHERE consumed_at is null and revoked_at is null;--> statement-breakpoint
CREATE INDEX "recovery_code_user_factor" ON "iam"."recovery_code" USING btree ("user_id","factor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "totp_factor_one_active" ON "iam"."totp_factor" USING btree ("user_id") WHERE state = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "totp_factor_one_pending" ON "iam"."totp_factor" USING btree ("user_id") WHERE state = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "totp_nonce_unique" ON "iam"."totp_factor" USING btree ("key_version","nonce");