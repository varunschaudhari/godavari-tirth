CREATE TABLE "otp_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"phone" text NOT NULL,
	"purpose" text DEFAULT 'checkout' NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"token_hash" text,
	"verified_at" timestamp with time zone,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "provider_payment_id" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "link_url" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "integration_jobs" ADD COLUMN "payload_json" jsonb;--> statement-breakpoint
ALTER TABLE "integration_jobs" ADD COLUMN "dedupe_key" text;--> statement-breakpoint
ALTER TABLE "integration_jobs" ADD COLUMN "done_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "otp_codes_phone_idx" ON "otp_codes" USING btree ("phone","created_at");--> statement-breakpoint
CREATE INDEX "otp_codes_token_idx" ON "otp_codes" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "integration_jobs_dedupe_uq" ON "integration_jobs" USING btree ("channel","kind","dedupe_key");--> statement-breakpoint
CREATE INDEX "integration_jobs_due_idx" ON "integration_jobs" USING btree ("status","run_at");