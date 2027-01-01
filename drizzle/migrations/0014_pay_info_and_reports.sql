-- Ways to pay, customer payment reports, and a complete ledger.
--
-- MUST be applied BEFORE the code that reads it is deployed: the app selects
-- every column of "organization" on each request.

-- 1. How customers pay this business. All optional.
ALTER TABLE "organization" ADD COLUMN "pay_bank" text;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "pay_holder" text;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "pay_clabe" text;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "pay_note" text;--> statement-breakpoint
ALTER TABLE "organization" ADD CONSTRAINT "organization_pay_clabe_check"
	CHECK ("pay_clabe" IS NULL OR "pay_clabe" ~ '^[0-9]{18}$');--> statement-breakpoint

-- 2. The amount first agreed for an obligation that was settled for another
-- amount. Null means it was never changed. Undoing the payment restores it.
ALTER TABLE "rent_payment" ADD COLUMN "agreed_amount_centavos" integer;--> statement-breakpoint

-- 3. "Ya pagué": a claim from the customer's portal, decided by the owner.
CREATE TABLE "payment_report" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"tenant_id" uuid NOT NULL,
	"due_date" date NOT NULL,
	"amount_centavos" integer NOT NULL,
	"paid_on" date NOT NULL,
	"method" text NOT NULL,
	"reference" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"resolved_at" timestamp,
	"resolved_by" text,
	CONSTRAINT "payment_report_amount_check" CHECK ("amount_centavos" > 0),
	CONSTRAINT "payment_report_status_check" CHECK ("status" IN ('pending','confirmed','rejected')),
	CONSTRAINT "payment_report_reference_check" CHECK ("reference" IS NULL OR char_length("reference") <= 200)
);
--> statement-breakpoint
ALTER TABLE "payment_report" ADD CONSTRAINT "payment_report_tenant_id_tenant_id_fk"
	FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id")
	ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
-- One open claim per customer: the portal has no login, so this is also what
-- bounds how much a leaked link can write.
CREATE UNIQUE INDEX "payment_report_one_pending" ON "payment_report" USING btree ("tenant_id") WHERE "status" = 'pending';--> statement-breakpoint
CREATE INDEX "payment_report_org_status_idx" ON "payment_report" USING btree ("org_id","status");--> statement-breakpoint

-- 4. The monthly "marcar como pagado" never wrote to the ledger after 0011.
-- Add the missing movement for every settled obligation that has none.
INSERT INTO "payment_transaction"
  ("payment_id","org_id","tenant_id","amount_centavos","received_at","method","reference","note","source","created_by")
SELECT p."id", p."org_id", p."tenant_id",
  COALESCE(p."paid_amount_centavos", p."expected_amount_centavos"),
  p."paid_at", p."payment_method", p."payment_reference", p."note", 'migracion', 'system'
FROM "rent_payment" p
WHERE p."paid_at" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "payment_transaction" t WHERE t."payment_id" = p."id");--> statement-breakpoint

-- 5. The ledger is append-only: a movement that no longer counts is marked,
-- never deleted. Movements left behind by a payment that was later reverted are
-- marked here; the next partial payment would have counted that money again.
ALTER TABLE "payment_transaction" ADD COLUMN "reversed_at" timestamp;--> statement-breakpoint
UPDATE "payment_transaction" t SET "reversed_at" = now()
FROM "rent_payment" p
WHERE t."payment_id" = p."id" AND p."paid_at" IS NULL AND p."paid_amount_centavos" IS NULL;
