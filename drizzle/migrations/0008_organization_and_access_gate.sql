-- Phase 0 — organization as the scoping root, plus the manual approval gate.
--
-- Hand-written rather than generated: `drizzle-kit generate` cannot tell a
-- rename from a drop-and-create, prompts for the answer, and resolves that
-- prompt as DROP TABLE in a non-TTY. Every rename below is catalog-only —
-- no row is rewritten and no data moves.

-- ─── 1. The organization table ────────────────────────────────────────────

CREATE TABLE "organization" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"business_type" text DEFAULT 'LANDLORD' NOT NULL,
	"enabled_modules" text[] DEFAULT ARRAY['RENTAL']::text[] NOT NULL,
	"access_status" text DEFAULT 'pending' NOT NULL,
	"access_note" text,
	"approved_at" timestamp,
	"approved_by" text,
	"iva_rate" numeric(5, 2),
	"tax_note" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "organization_access_status_idx" ON "organization" USING btree ("access_status");--> statement-breakpoint

-- ─── 2. Seed one organization per existing user ───────────────────────────
--
-- id is seeded from user.id so that every existing owner_id value is already
-- a valid org id. This is what makes step 5 a pure rename.
--
-- access_status is set to 'approved' EXPLICITLY, not left to the column
-- default of 'pending'. Existing accounts predate the gate; defaulting them
-- would lock the live owner out of their own product on deploy.

INSERT INTO "organization" ("id", "name", "business_type", "enabled_modules", "access_status", "approved_at", "created_at", "updated_at")
SELECT
	"id",
	COALESCE(NULLIF("name", ''), "email"),
	'LANDLORD',
	ARRAY['RENTAL']::text[],
	'approved',
	now(),
	"created_at",
	now()
FROM "user";
--> statement-breakpoint

-- ─── 3. Point users at their organization ─────────────────────────────────

ALTER TABLE "user" ADD COLUMN "organization_id" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "is_operator" boolean DEFAULT false NOT NULL;--> statement-breakpoint

UPDATE "user" SET "organization_id" = "id";--> statement-breakpoint

-- Every account that exists before the gate does is an owner-operator: the
-- product has not been sold yet, so these are the people who will be doing
-- the approving. New signups get false from the column default.
UPDATE "user" SET "is_operator" = true;--> statement-breakpoint

ALTER TABLE "user" ADD CONSTRAINT "user_organization_id_organization_id_fk"
	FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id")
	ON DELETE set null ON UPDATE no action;--> statement-breakpoint

-- ─── 4. Drop the FKs that pin owner_id to user ────────────────────────────

ALTER TABLE "tenant" DROP CONSTRAINT "tenant_owner_id_user_id_fk";--> statement-breakpoint
ALTER TABLE "bill_type" DROP CONSTRAINT "bill_type_owner_id_user_id_fk";--> statement-breakpoint
ALTER TABLE "document" DROP CONSTRAINT "document_owner_id_user_id_fk";--> statement-breakpoint

-- ─── 5. owner_id → org_id, nine tables ────────────────────────────────────
-- Catalog-only. Indexes and constraints follow the column automatically.

ALTER TABLE "tenant" RENAME COLUMN "owner_id" TO "org_id";--> statement-breakpoint
ALTER TABLE "rent_payment" RENAME COLUMN "owner_id" TO "org_id";--> statement-breakpoint
ALTER TABLE "bill_type" RENAME COLUMN "owner_id" TO "org_id";--> statement-breakpoint
ALTER TABLE "bill" RENAME COLUMN "owner_id" TO "org_id";--> statement-breakpoint
ALTER TABLE "lease" RENAME COLUMN "owner_id" TO "org_id";--> statement-breakpoint
ALTER TABLE "communication_log" RENAME COLUMN "owner_id" TO "org_id";--> statement-breakpoint
ALTER TABLE "document" RENAME COLUMN "owner_id" TO "org_id";--> statement-breakpoint
ALTER TABLE "audit_log" RENAME COLUMN "owner_id" TO "org_id";--> statement-breakpoint
ALTER TABLE "receipt_counter" RENAME COLUMN "owner_id" TO "org_id";--> statement-breakpoint

-- ─── 6. Re-point the three real FKs at organization ───────────────────────

ALTER TABLE "tenant" ADD CONSTRAINT "tenant_org_id_organization_id_fk"
	FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id")
	ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_type" ADD CONSTRAINT "bill_type_org_id_organization_id_fk"
	FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id")
	ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_org_id_organization_id_fk"
	FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id")
	ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

-- ─── 7. Rename indexes to match ───────────────────────────────────────────
-- Postgres keeps the original index name through a column rename, so these
-- would otherwise read "owner" forever while indexing a column called org_id.

ALTER INDEX "tenant_owner_active_idx" RENAME TO "tenant_org_active_idx";--> statement-breakpoint
ALTER INDEX "tenant_owner_id_idx" RENAME TO "tenant_org_id_idx";--> statement-breakpoint
ALTER INDEX "rent_payment_owner_tenant_idx" RENAME TO "rent_payment_org_tenant_idx";--> statement-breakpoint
ALTER INDEX "rent_payment_owner_paid_idx" RENAME TO "rent_payment_org_paid_idx";--> statement-breakpoint
ALTER INDEX "bill_type_owner_idx" RENAME TO "bill_type_org_idx";--> statement-breakpoint
ALTER INDEX "bill_type_owner_name_unique" RENAME TO "bill_type_org_name_unique";--> statement-breakpoint
ALTER INDEX "bill_owner_tenant_idx" RENAME TO "bill_org_tenant_idx";--> statement-breakpoint
ALTER INDEX "lease_owner_tenant_idx" RENAME TO "lease_org_tenant_idx";--> statement-breakpoint
ALTER INDEX "communication_log_owner_tenant_idx" RENAME TO "communication_log_org_tenant_idx";--> statement-breakpoint
ALTER INDEX "document_owner_tenant_idx" RENAME TO "document_org_tenant_idx";--> statement-breakpoint
ALTER INDEX "audit_log_owner_entity_idx" RENAME TO "audit_log_org_entity_idx";--> statement-breakpoint
ALTER INDEX "receipt_counter_owner_year" RENAME TO "receipt_counter_org_year";
--> statement-breakpoint

-- ─── 8. Widen audit_log.entity_id ─────────────────────────────────────────
-- It was uuid, which only ever fit tenant/payment/bill ids. Approval events
-- reference an organization, whose id is a Better-Auth user id and not a
-- UUID — inserting one would fail the type check. uuid → text is a widening
-- cast that preserves every existing value.

ALTER TABLE "audit_log" ALTER COLUMN "entity_id" SET DATA TYPE text USING "entity_id"::text;
