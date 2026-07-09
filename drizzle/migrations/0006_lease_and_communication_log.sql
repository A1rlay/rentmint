CREATE TABLE "communication_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"type" text NOT NULL,
	"occurred_at" timestamp NOT NULL,
	"summary" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lease" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"monthly_rent_centavos" integer NOT NULL,
	"deposit_centavos" integer,
	"status" text DEFAULT 'active' NOT NULL,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rent_payment" ADD COLUMN "acknowledged_at" timestamp;--> statement-breakpoint
ALTER TABLE "rent_payment" ADD COLUMN "acknowledged_by_name" text;--> statement-breakpoint
ALTER TABLE "rent_payment" ADD COLUMN "acknowledgment_comment" text;--> statement-breakpoint
ALTER TABLE "rent_payment" ADD COLUMN "acknowledgment_ip" text;--> statement-breakpoint
ALTER TABLE "communication_log" ADD CONSTRAINT "communication_log_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lease" ADD CONSTRAINT "lease_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "communication_log_owner_tenant_idx" ON "communication_log" USING btree ("owner_id","tenant_id");--> statement-breakpoint
CREATE INDEX "lease_owner_tenant_idx" ON "lease" USING btree ("owner_id","tenant_id");