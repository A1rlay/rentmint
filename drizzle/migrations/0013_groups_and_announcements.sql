-- Groups and the per-group announcement board.
--
-- An owner partitions their customers into groups ("Departamento A"); each
-- tenant belongs to at most one. The owner posts announcements to a group and
-- that group's tenants read them in their portal.
--
-- Hand-written, like 0008–0012 (the meta snapshots stop at 0007, so
-- `drizzle-kit generate` must not be run).
--
-- EXPAND-ONLY and safe on a live database:
--   * two new tables;
--   * one new NULLABLE column with no default (catalog-only, no rewrite);
--   * new indexes and constraints.
-- No rename, no drop, no existing row is rewritten. Code deployed BEFORE this
-- migration keeps working after it; code that knows about `group_id` must not
-- be deployed until it has run.
--
-- Tenancy is enforced here and not only in the DAL: children reference the
-- PAIR (group_id, org_id), so a tenant or an announcement of one organization
-- cannot point at another organization's group.

-- Fail fast instead of queueing. `ALTER TABLE tenant` below needs ACCESS
-- EXCLUSIVE; behind any open transaction that has touched `tenant` (a pg_dump,
-- a console session, an analytics query) it would wait — and every reader and
-- writer of `tenant` would then queue behind IT, for as long as that
-- transaction lives. With this, the migration gives up after 5 seconds with
-- "canceling statement due to lock timeout", the whole file rolls back, and
-- nothing was blocked for longer than that. The remedy is simply to run it
-- again. SET LOCAL lasts until the end of the migrator's transaction; applied
-- by hand outside a transaction it is a no-op with a warning.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint

-- ─── 1. tenant_group ──────────────────────────────────────────────────────

CREATE TABLE "tenant_group" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"archived_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	-- Redundant as uniqueness (id is the PK); it exists to be the target of
	-- the composite foreign keys below.
	CONSTRAINT "tenant_group_id_org_unique" UNIQUE("id","org_id"),
	-- Bounds mirror lib/groups.ts. btrim's explicit character list is because
	-- the default trims spaces only, and "\n" is not a name.
	CONSTRAINT "tenant_group_name_check" CHECK (char_length(btrim("name", E' \t\n\r')) >= 1 AND char_length("name") <= 80)
);
--> statement-breakpoint
ALTER TABLE "tenant_group" ADD CONSTRAINT "tenant_group_org_id_organization_id_fk"
	FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id")
	ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

-- Unique per organization among LIVE groups, case-insensitively: "Depto A"
-- and "depto a" are one group to a person, and archiving frees the name.
CREATE UNIQUE INDEX "tenant_group_org_name_unique" ON "tenant_group" USING btree ("org_id",lower("name")) WHERE "archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX "tenant_group_org_idx" ON "tenant_group" USING btree ("org_id");--> statement-breakpoint

-- ─── 2. announcement ──────────────────────────────────────────────────────
-- Soft-deleted only. No direct FK to organization: the composite FK already
-- pins org_id to the group's organization, which is the stronger statement.

CREATE TABLE "announcement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"group_id" uuid NOT NULL,
	"title" text,
	"body" text NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "announcement_body_check" CHECK (char_length(btrim("body", E' \t\n\r')) >= 1 AND char_length("body") <= 4000),
	CONSTRAINT "announcement_title_check" CHECK ("title" IS NULL OR (char_length(btrim("title", E' \t\n\r')) >= 1 AND char_length("title") <= 120))
);
--> statement-breakpoint
-- RESTRICT: a group that has ever been posted in cannot be hard-deleted, so
-- announcement history cannot be lost through its parent.
ALTER TABLE "announcement" ADD CONSTRAINT "announcement_group_id_org_id_tenant_group_fk"
	FOREIGN KEY ("group_id","org_id") REFERENCES "public"."tenant_group"("id","org_id")
	ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
-- (group_id, org_id) backs the FK; the tail is the board's sort order.
CREATE INDEX "announcement_group_board_idx" ON "announcement" USING btree ("group_id","org_id","pinned" DESC,"created_at" DESC);--> statement-breakpoint

-- ─── 3. tenant.group_id ───────────────────────────────────────────────────
-- Nullable, no default: a catalog-only change. Every existing tenant starts
-- with no group, which is the correct backfill — there is nothing to compute.

ALTER TABLE "tenant" ADD COLUMN "group_id" uuid;--> statement-breakpoint

-- NOT VALID then VALIDATE: the ADD takes its lock without scanning, and the
-- VALIDATE scans under a lock that does not block reads or writes. On today's
-- table the difference is microseconds; it is written this way so the pattern
-- is already right the day the table is not small.
--
-- NO ACTION rather than RESTRICT: deleting an organization cascades to its
-- groups AND its tenants in one statement; NO ACTION is checked at the end of
-- the statement, when both are gone.
ALTER TABLE "tenant" ADD CONSTRAINT "tenant_group_id_org_id_tenant_group_fk"
	FOREIGN KEY ("group_id","org_id") REFERENCES "public"."tenant_group"("id","org_id")
	ON DELETE no action ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "tenant" VALIDATE CONSTRAINT "tenant_group_id_org_id_tenant_group_fk";--> statement-breakpoint

-- Backs the FK and "members of this group". Partial, because most tenants
-- have no group. Built without CONCURRENTLY (the migrator runs inside a
-- transaction, where CONCURRENTLY is illegal): it blocks writes to `tenant`
-- for the duration of the build, and since every indexed row is excluded by
-- the predicate at this point, that duration is one sequential scan.
CREATE INDEX "tenant_group_member_idx" ON "tenant" USING btree ("group_id","org_id") WHERE "group_id" IS NOT NULL;--> statement-breakpoint

-- ─── 4. Invariants the tables cannot express: triggers ────────────────────
--
-- These are the ONLY enforcement that holds for every writer — the app, the
-- console, a future importer. The DAL keeps its own guards so that a person
-- gets a Spanish sentence instead of one of these errors, and maps the
-- SQLSTATEs below for the cases where a race gets past its guard:
--
--   RMG01  the group is archived (tenant assignment or new announcement)
--   RMG02  an immutable announcement column was changed
--   RMG03  the group already has 3 pinned announcements
--   RMG04  announcements are never hard-deleted
--
-- drizzle-orm has no trigger support, so none of this is mirrored in
-- lib/db/schema.ts beyond a comment. This file is the source of truth.

-- 4a. A tenant cannot be put into an archived group.
--
-- The foreign key alone does not stop it: its check takes FOR KEY SHARE on the
-- group row, which does not conflict with the row lock an archive holds. This
-- takes FOR SHARE, which does. So an assignment and an archive of the same
-- group serialise: whichever commits second sees the first. Concurrent
-- assignments to the same group do not block each other (SHARE is shared).
-- An unknown or foreign group is left for the foreign key to reject.
CREATE FUNCTION "tenant_group_membership_guard"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
	group_archived_at timestamp;
BEGIN
	IF TG_OP = 'UPDATE'
		AND NEW."group_id" IS NOT DISTINCT FROM OLD."group_id"
		AND NEW."org_id" IS NOT DISTINCT FROM OLD."org_id" THEN
		RETURN NEW;
	END IF;
	SELECT g."archived_at" INTO group_archived_at
	FROM "public"."tenant_group" g
	WHERE g."id" = NEW."group_id" AND g."org_id" = NEW."org_id"
	FOR SHARE;
	IF FOUND AND group_archived_at IS NOT NULL THEN
		RAISE EXCEPTION 'tenant_group % is archived; a tenant cannot be assigned to it', NEW."group_id"
			USING ERRCODE = 'RMG01';
	END IF;
	RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "tenant_group_membership_guard"
	BEFORE INSERT OR UPDATE OF "group_id", "org_id" ON "tenant"
	FOR EACH ROW WHEN (NEW."group_id" IS NOT NULL)
	EXECUTE FUNCTION "tenant_group_membership_guard"();--> statement-breakpoint

-- 4b. Announcements: no posting into an archived group, at most 3 pinned per
-- group, and the columns that say WHO was told WHAT, WHEN, by WHOM are fixed.
--
-- Pin cap: a pinning write takes FOR NO KEY UPDATE on the group row, so two
-- of them cannot both count "2 pinned" and both proceed. (Not FOR UPDATE: that
-- would also block every foreign-key check against the group.) Each statement
-- in a plpgsql function gets a fresh snapshot under READ COMMITTED, so the
-- count below runs after the lock is held and sees what the other committed.
-- The row's own id is excluded so that replaying an INSERT ... ON CONFLICT DO
-- NOTHING for an already-pinned row is still a no-op rather than an error.
CREATE FUNCTION "announcement_guard"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
	group_archived_at timestamp;
	takes_pin boolean;
BEGIN
	IF TG_OP = 'UPDATE' THEN
		IF NEW."id" IS DISTINCT FROM OLD."id"
			OR NEW."group_id" IS DISTINCT FROM OLD."group_id"
			OR NEW."org_id" IS DISTINCT FROM OLD."org_id"
			OR NEW."created_by" IS DISTINCT FROM OLD."created_by"
			OR NEW."created_at" IS DISTINCT FROM OLD."created_at" THEN
			RAISE EXCEPTION 'announcement.id, group_id, org_id, created_by and created_at are immutable'
				USING ERRCODE = 'RMG02';
		END IF;
		IF OLD."deleted_at" IS NOT NULL AND NEW."deleted_at" IS DISTINCT FROM OLD."deleted_at" THEN
			RAISE EXCEPTION 'announcement.deleted_at cannot be cleared or changed once set'
				USING ERRCODE = 'RMG02';
		END IF;
		takes_pin := NEW."pinned" AND NOT OLD."pinned" AND NEW."deleted_at" IS NULL;
		IF NOT takes_pin THEN
			RETURN NEW;
		END IF;
		PERFORM 1 FROM "public"."tenant_group" g
		WHERE g."id" = NEW."group_id" AND g."org_id" = NEW."org_id"
		FOR NO KEY UPDATE;
	ELSE
		takes_pin := NEW."pinned" AND NEW."deleted_at" IS NULL;
		IF takes_pin THEN
			SELECT g."archived_at" INTO group_archived_at
			FROM "public"."tenant_group" g
			WHERE g."id" = NEW."group_id" AND g."org_id" = NEW."org_id"
			FOR NO KEY UPDATE;
		ELSE
			SELECT g."archived_at" INTO group_archived_at
			FROM "public"."tenant_group" g
			WHERE g."id" = NEW."group_id" AND g."org_id" = NEW."org_id"
			FOR SHARE;
		END IF;
		IF FOUND AND group_archived_at IS NOT NULL THEN
			RAISE EXCEPTION 'tenant_group % is archived; nothing can be posted to it', NEW."group_id"
				USING ERRCODE = 'RMG01';
		END IF;
	END IF;

	IF takes_pin AND (
		SELECT count(*) FROM "public"."announcement" a
		WHERE a."group_id" = NEW."group_id" AND a."org_id" = NEW."org_id"
			AND a."pinned" AND a."deleted_at" IS NULL AND a."id" <> NEW."id"
	) >= 3 THEN
		RAISE EXCEPTION 'tenant_group % already has 3 pinned announcements', NEW."group_id"
			USING ERRCODE = 'RMG03';
	END IF;
	RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "announcement_guard"
	BEFORE INSERT OR UPDATE ON "announcement"
	FOR EACH ROW EXECUTE FUNCTION "announcement_guard"();--> statement-breakpoint

-- 4c. Announcements are soft-deleted only. Neither trigger changes what
-- happens when an organization is deleted: there is no cascade path into this
-- table (the foreign key to tenant_group is RESTRICT), so that delete was
-- already refused while any announcement exists, and still is.
-- DROP TABLE does not fire these; a superuser can still disable them.
CREATE FUNCTION "announcement_no_hard_delete"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'announcement rows are never hard-deleted; set deleted_at instead'
		USING ERRCODE = 'RMG04';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "announcement_no_delete"
	BEFORE DELETE ON "announcement"
	FOR EACH ROW EXECUTE FUNCTION "announcement_no_hard_delete"();--> statement-breakpoint
CREATE TRIGGER "announcement_no_truncate"
	BEFORE TRUNCATE ON "announcement"
	FOR EACH STATEMENT EXECUTE FUNCTION "announcement_no_hard_delete"();
