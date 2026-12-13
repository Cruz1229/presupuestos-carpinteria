CREATE TABLE "iam"."mfa_login_context" (
	"token_id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"factor_id" uuid NOT NULL,
	"session_class" text NOT NULL,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"row_version" bigint DEFAULT 1 NOT NULL,
	CONSTRAINT "mfa_login_context_class" CHECK (session_class in ('tenant','platform')),
	CONSTRAINT "mfa_login_context_attempts" CHECK (failed_attempts >= 0)
);
--> statement-breakpoint
ALTER TABLE "iam"."mfa_login_context" ADD CONSTRAINT "mfa_login_context_token_id_identity_token_id_fk" FOREIGN KEY ("token_id") REFERENCES "iam"."identity_token"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."mfa_login_context" ADD CONSTRAINT "mfa_login_context_user_id_factor_id_totp_factor_user_id_id_fk" FOREIGN KEY ("user_id","factor_id") REFERENCES "iam"."totp_factor"("user_id","id") ON DELETE no action ON UPDATE no action;