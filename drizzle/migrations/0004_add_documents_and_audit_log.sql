CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"actor_type" text NOT NULL,
	"actor_id" text,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"previous_value" text,
	"new_value" text,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"tenant_id" uuid,
	"category" text NOT NULL,
	"related_type" text,
	"related_id" uuid,
	"filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"content" "bytea" NOT NULL,
	"description" text,
	"uploaded_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "receipt_counter" (
	"owner_id" text NOT NULL,
	"year" smallint NOT NULL,
	"last_number" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bill" ADD COLUMN "image_document_id" uuid;--> statement-breakpoint
ALTER TABLE "rent_payment" ADD COLUMN "receipt_number" text;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "photo_document_id" uuid;--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_owner_entity_idx" ON "audit_log" USING btree ("owner_id","entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "document_owner_tenant_idx" ON "document" USING btree ("owner_id","tenant_id");--> statement-breakpoint
CREATE INDEX "document_related_idx" ON "document" USING btree ("related_type","related_id");--> statement-breakpoint
CREATE UNIQUE INDEX "receipt_counter_owner_year" ON "receipt_counter" USING btree ("owner_id","year");--> statement-breakpoint
ALTER TABLE "rent_payment" ADD CONSTRAINT "rent_payment_receipt_number_unique" UNIQUE("receipt_number");