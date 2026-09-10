-- Partial payments (abonos).
--
-- A rent_payment row is the obligation; payment_transaction rows are the money
-- movements against it. Weekly auto financing is collected in abonos — $500 on
-- Tuesday, $1,000 on Friday — which one paid_amount/paid_at pair on the
-- obligation cannot represent. Without this the dealership vertical does not
-- work at all.
--
-- Purely additive: no existing column changes and no row is rewritten.

CREATE TABLE "payment_transaction" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"org_id" text NOT NULL,
	"tenant_id" uuid NOT NULL,
	"amount_centavos" integer NOT NULL,
	"received_at" timestamp NOT NULL,
	"method" text,
	"reference" text,
	"note" text,
	"source" text DEFAULT 'captura' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payment_transaction" ADD CONSTRAINT "payment_transaction_payment_id_rent_payment_id_fk"
	FOREIGN KEY ("payment_id") REFERENCES "public"."rent_payment"("id")
	ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_transaction_payment_idx" ON "payment_transaction" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "payment_transaction_org_tenant_idx" ON "payment_transaction" USING btree ("org_id","tenant_id");--> statement-breakpoint

-- Backfill: every already-settled obligation becomes one transaction, so the
-- ledger is complete from the first day it exists rather than starting empty
-- and making all prior history invisible.
INSERT INTO "payment_transaction"
  ("payment_id","org_id","tenant_id","amount_centavos","received_at","method","reference","note","source","created_by")
SELECT
  p."id", p."org_id", p."tenant_id",
  COALESCE(p."paid_amount_centavos", p."expected_amount_centavos"),
  p."paid_at",
  p."payment_method", p."payment_reference", p."note",
  'migracion',
  'system'
FROM "rent_payment" p
WHERE p."paid_at" IS NOT NULL;
