-- Receipt numbers are counted per business (receipt_counter), but the column
-- was unique across every business: the second business to issue
-- RM-2027-000001 got an error instead of its receipt. The number is now
-- unique inside its business.
ALTER TABLE "rent_payment" DROP CONSTRAINT IF EXISTS "rent_payment_receipt_number_unique";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "rent_payment_org_receipt_unique" ON "rent_payment" USING btree ("org_id","receipt_number");
