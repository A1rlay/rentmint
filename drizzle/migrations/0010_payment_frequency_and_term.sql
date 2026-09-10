-- Tier 1 — payment frequency and term.
--
-- Hand-written rather than generated: `drizzle-kit generate` cannot tell a
-- rename from a drop-and-create, prompts for the answer, and resolves that
-- prompt as DROP TABLE in a non-TTY. Nothing below drops a table or a column.
--
-- WHAT THIS UNBLOCKS
-- `rent_payment` carried a TOTAL unique index on (tenant_id, period_year,
-- period_month) over NOT NULL columns. That made a weekly, fortnightly or
-- twice-monthly plan physically impossible to insert — 4–5 obligations fall
-- due inside one calendar month and the second one collided. Section 5 turns
-- that index into a PARTIAL one over monthly rows, which preserves today's
-- exact guarantee for rentals while making every other frequency
-- representable. That conversion is the entire point of this migration.
--
-- WHAT REPLACES IT AS IDENTITY
-- `numero`, the 1-based ordinal within the agreement. (year, month) survives
-- as a display and routing attribute — populated for MENSUAL agreements only,
-- which is what keeps /tenants/[id]/payments/[year]/[month], the recibo PDF
-- and the CSV export working untouched on the existing rows.
--
-- ROW COUNTS
-- Every statement is an ADD COLUMN, an UPDATE of a newly-added column, a
-- constraint relaxation or an index change. No row is inserted or deleted;
-- `tenant` and `rent_payment` counts must be identical before and after.

-- ─── 1. Payment plan on the agreement-bearing table ───────────────────────
--
-- Two ORTHOGONAL axes, not one enum. A single `plan_type` mixing "how often"
-- with "how long" forces a combinatorial explosion within a year: weekly
-- perpetual rent exists (cuartos, casas de huéspedes) and so does monthly
-- fixed-term financing.
--
-- Added WITHOUT a default first, so section 4 has to name a value for every
-- existing row explicitly. A column default would backfill silently and there
-- would be no statement in this file saying what the existing data became.

ALTER TABLE "tenant" ADD COLUMN "frequency" text;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "term" text;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "anchor_day_a" smallint;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "anchor_day_b" smallint;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "payment_count" integer;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "first_due_date" date;--> statement-breakpoint

-- Financing attributes. Captured and displayed, never computed — v1 is a date
-- generator, not an amortisation engine, and `annual_rate_percent` generates
-- nothing. NUMERIC rather than a float so no float can reach the money path.
ALTER TABLE "tenant" ADD COLUMN "vehicle_description" text;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "down_payment_centavos" integer;--> statement-breakpoint
ALTER TABLE "tenant" ADD COLUMN "annual_rate_percent" numeric(6, 2);--> statement-breakpoint

-- ─── 2. `address` stops being universally required ────────────────────────
--
-- An address is the identity of a rental unit and meaningless to a dealership
-- financing a car, where the subject of the agreement is the vehicle. The
-- requiredness rule is now per business type and lives at the trust boundary
-- (zod, in tenants/actions.ts) because one column serves both verticals.
-- No existing value is touched; only the constraint is relaxed.

ALTER TABLE "tenant" ALTER COLUMN "address" DROP NOT NULL;--> statement-breakpoint

-- ─── 3. `numero` on the obligation table, and nullable periods ────────────

ALTER TABLE "rent_payment" ADD COLUMN "numero" integer;--> statement-breakpoint
ALTER TABLE "rent_payment" ALTER COLUMN "period_year" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "rent_payment" ALTER COLUMN "period_month" DROP NOT NULL;--> statement-breakpoint

-- ─── 4. Explicit backfill of every existing row ───────────────────────────
--
-- Every row in this database today is a monthly rental with no end date. That
-- is stated here as an UPDATE rather than inherited from a column default, so
-- the migration is a record of what the existing data became.

UPDATE "tenant" SET "frequency" = 'MENSUAL' WHERE "frequency" IS NULL;--> statement-breakpoint
UPDATE "tenant" SET "term" = 'PERPETUO' WHERE "term" IS NULL;--> statement-breakpoint

-- For a rental the contract date and the first due date are the same day.
-- (They are genuinely different for financing, which is why they are separate
-- columns rather than one overloaded one.)
UPDATE "tenant" SET "first_due_date" = "rent_since" WHERE "first_due_date" IS NULL;--> statement-breakpoint

-- `numero` is DERIVED FROM THE CALENDAR, not from row order.
--
-- Monthly obligations are materialised lazily — a row exists only once the
-- owner records a payment — so "the Nth row by due_date" is not stable: a
-- skipped month would renumber every later payment the moment it was
-- back-entered. Counting months from the agreement's first due date gives the
-- same ordinal forever. This is byte-for-byte the same arithmetic as
-- `monthlyNumero()` in lib/schedule.ts, which is what computes `numero` for
-- every row written from here on; the two must not drift.
--
-- On the current data (no tenant has a gap in its period sequence, and every
-- tenant's earliest period is its rent_since month) this produces exactly the
-- same result as ROW_NUMBER() OVER (PARTITION BY tenant_id ORDER BY due_date),
-- i.e. a gapless 1..N per tenant in due-date order. It differs only where
-- ROW_NUMBER would be wrong.
--
-- Periods that precede the agreement are left NULL, matching monthlyNumero's
-- null return, rather than being given a zero or negative ordinal.
UPDATE "rent_payment" p
SET "numero" =
      (p."period_year"::int * 12 + p."period_month"::int)
    - (EXTRACT(YEAR FROM t."first_due_date")::int * 12
       + EXTRACT(MONTH FROM t."first_due_date")::int)
    + 1
FROM "tenant" t
WHERE t."id" = p."tenant_id"
  AND p."numero" IS NULL
  AND p."period_year" IS NOT NULL
  AND p."period_month" IS NOT NULL
  AND (p."period_year"::int * 12 + p."period_month"::int)
      >= (EXTRACT(YEAR FROM t."first_due_date")::int * 12
          + EXTRACT(MONTH FROM t."first_due_date")::int);--> statement-breakpoint

-- Now that every row has a value, lock the plan columns down. The DEFAULT is
-- for rows inserted from here on; it has already been proven irrelevant to the
-- existing ones by the UPDATEs above.
ALTER TABLE "tenant" ALTER COLUMN "frequency" SET DEFAULT 'MENSUAL';--> statement-breakpoint
ALTER TABLE "tenant" ALTER COLUMN "frequency" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tenant" ALTER COLUMN "term" SET DEFAULT 'PERPETUO';--> statement-breakpoint
ALTER TABLE "tenant" ALTER COLUMN "term" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tenant" ALTER COLUMN "first_due_date" SET NOT NULL;--> statement-breakpoint

-- Deny-by-default on the enum-ish text columns: an unrecognised frequency is a
-- bug that would otherwise surface as a schedule silently missing rows.
ALTER TABLE "tenant" ADD CONSTRAINT "tenant_frequency_check"
  CHECK ("frequency" IN ('SEMANAL','CATORCENAL','QUINCENAL','MENSUAL','UNICO'));--> statement-breakpoint
ALTER TABLE "tenant" ADD CONSTRAINT "tenant_term_check"
  CHECK ("term" IN ('PERPETUO','PLAZO_FIJO'));--> statement-breakpoint

-- Quincenal anchors live in their own halves of the month; 31 means "last day"
-- and is clamped on the way out. A dealership that enters 20 and 5 has made a
-- mistake the schedule generator cannot recover from.
ALTER TABLE "tenant" ADD CONSTRAINT "tenant_anchor_day_a_check"
  CHECK ("anchor_day_a" IS NULL OR ("anchor_day_a" BETWEEN 1 AND 15));--> statement-breakpoint
ALTER TABLE "tenant" ADD CONSTRAINT "tenant_anchor_day_b_check"
  CHECK ("anchor_day_b" IS NULL OR ("anchor_day_b" BETWEEN 16 AND 31));--> statement-breakpoint

-- A fixed-term plan has a positive N; a perpetual one has no denominator at
-- all, which is why this is NULL rather than 0. Rendering "Pago 24 de 0" for
-- perpetual rent is the failure this forbids.
ALTER TABLE "tenant" ADD CONSTRAINT "tenant_payment_count_check"
  CHECK (
    ("term" = 'PERPETUO'   AND "payment_count" IS NULL)
    OR ("term" = 'PLAZO_FIJO' AND "payment_count" IS NOT NULL AND "payment_count" >= 1)
  );--> statement-breakpoint

-- Money is integer centavos and is never negative.
ALTER TABLE "tenant" ADD CONSTRAINT "tenant_down_payment_check"
  CHECK ("down_payment_centavos" IS NULL OR "down_payment_centavos" >= 0);--> statement-breakpoint

-- ─── 5. The unique index becomes PARTIAL — the point of this migration ────
--
-- Dropped and recreated under the same name so the constraint is never absent
-- from a committed state: drizzle-kit runs a migration file as one
-- transaction, so there is no window in which two monthly rows for the same
-- period could be inserted.

DROP INDEX IF EXISTS "rent_payment_unique_period";--> statement-breakpoint
CREATE UNIQUE INDEX "rent_payment_unique_period"
  ON "rent_payment" USING btree ("tenant_id","period_year","period_month")
  WHERE "period_year" IS NOT NULL;--> statement-breakpoint

-- ─── 6. The real constraint: one obligation per ordinal per agreement ─────
--
-- This is what makes generating an N-row schedule safe to retry. A batch that
-- is resubmitted after a timeout hits this and fails, instead of quietly
-- double-billing the customer for all 48 payments. The application also checks
-- first — but an application check only protects the paths that take it, and a
-- backfill, a console session or a future importer would bypass it.
--
-- Partial on NOT NULL so the pre-agreement rows left NULL in section 4 (and
-- any future row that legitimately has no ordinal) do not collide.
CREATE UNIQUE INDEX "rent_payment_tenant_numero_unique"
  ON "rent_payment" USING btree ("tenant_id","numero")
  WHERE "numero" IS NOT NULL;--> statement-breakpoint

-- Non-monthly agreements are listed and paged by due date, never by period.
CREATE INDEX "rent_payment_tenant_due_idx"
  ON "rent_payment" USING btree ("tenant_id","due_date");--> statement-breakpoint

COMMENT ON COLUMN "rent_payment"."numero" IS
  'The obligation''s identity: 1-based ordinal within the agreement. For MENSUAL this is derived from the calendar (see monthlyNumero), never from row order.';--> statement-breakpoint
COMMENT ON COLUMN "rent_payment"."period_year" IS
  'Display/routing attribute, NOT identity. Populated for MENSUAL agreements only; NULL for every other frequency.';
