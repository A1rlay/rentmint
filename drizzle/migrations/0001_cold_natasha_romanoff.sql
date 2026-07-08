CREATE TABLE "bill" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"bill_type_id" uuid NOT NULL,
	"period_year" smallint,
	"period_month" smallint,
	"amount_centavos" integer,
	"image_url" text,
	"image_blob_path" text,
	"paid" boolean DEFAULT false NOT NULL,
	"paid_at" timestamp,
	"note" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bill_type" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bill" ADD CONSTRAINT "bill_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill" ADD CONSTRAINT "bill_bill_type_id_bill_type_id_fk" FOREIGN KEY ("bill_type_id") REFERENCES "public"."bill_type"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_type" ADD CONSTRAINT "bill_type_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bill_owner_tenant_idx" ON "bill" USING btree ("owner_id","tenant_id");--> statement-breakpoint
CREATE INDEX "bill_tenant_period_idx" ON "bill" USING btree ("tenant_id","period_year","period_month");--> statement-breakpoint
CREATE INDEX "bill_type_owner_idx" ON "bill_type" USING btree ("owner_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bill_type_owner_name_unique" ON "bill_type" USING btree ("owner_id","name");