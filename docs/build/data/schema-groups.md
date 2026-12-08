# Data — groups and announcements (migration 0013)

Source of truth: `lib/db/schema.ts` and `drizzle/migrations/0013_groups_and_announcements.sql`.
The two were compared with `drizzle-kit export` (schema.ts rendered as DDL) and agree
on every table, constraint and index below. **The triggers (see "Triggers") exist only
in the migration.** Drizzle has no representation for them; `schema.ts` carries a
comment pointing here and nothing else. `drizzle-kit generate`/`push` will neither
create nor drop them, and a database built from `schema.ts` alone (e.g. `drizzle-kit
push` to a scratch database) does NOT have them — build databases from the migrations.

## Shape

```
organization 1 ──< tenant_group 1 ──< announcement
                        1
                        │  (group_id, org_id)  nullable
                        └──< tenant
```

### `tenant_group`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK, `gen_random_uuid()` | |
| `org_id` | text NOT NULL → `organization(id)` ON DELETE CASCADE | scoping root |
| `name` | text NOT NULL | 1–80 chars, not blank |
| `archived_at` | timestamp NULL | set once by the application; no un-archive path exists in code (raw SQL can still clear it — see Deferred) |
| `created_at`, `updated_at` | timestamp NOT NULL DEFAULT now() | |

- `tenant_group_id_org_unique` UNIQUE (`id`, `org_id`) — exists only to be the target of
  the composite foreign keys.
- `tenant_group_org_name_unique` UNIQUE (`org_id`, `lower(name)`) WHERE `archived_at IS NULL`.
- `tenant_group_org_idx` (`org_id`) — backs the organization FK for all rows, archived included.
- `tenant_group_name_check` CHECK `char_length(btrim(name, E' \t\n\r')) >= 1 AND char_length(name) <= 80`.

### `announcement`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `org_id` | text NOT NULL | denormalized; half of the composite FK |
| `group_id` | uuid NOT NULL | |
| `title` | text NULL | NULL or 1–120 chars, not blank |
| `body` | text NOT NULL | 1–4000 chars, not blank; plain text |
| `pinned` | boolean NOT NULL DEFAULT false | |
| `created_by` | text NOT NULL | `user.id`; no FK (repo convention, cf. `document.uploaded_by`) |
| `created_at`, `updated_at` | timestamp NOT NULL DEFAULT now() | `updated_at` moves on content edits only |
| `deleted_at` | timestamp NULL | soft delete; once set it cannot be cleared or changed (trigger); `DELETE` and `TRUNCATE` are refused (trigger) |

- `announcement_group_id_org_id_tenant_group_fk` FK (`group_id`, `org_id`) →
  `tenant_group(id, org_id)` ON DELETE RESTRICT.
- `announcement_group_board_idx` (`group_id`, `org_id`, `pinned` DESC, `created_at` DESC) —
  the FK's index and the board's sort order in one.
- `announcement_body_check`, `announcement_title_check` — see the SQL.

### `tenant.group_id`

- New column `group_id uuid NULL`, no default.
- `tenant_group_id_org_id_tenant_group_fk` FK (`group_id`, `org_id`) →
  `tenant_group(id, org_id)` ON DELETE NO ACTION (MATCH SIMPLE: NULL `group_id` is unchecked).
- `tenant_group_member_idx` (`group_id`, `org_id`) WHERE `group_id IS NOT NULL`.

## Triggers (migration 0013, section 4)

All raise with a custom SQLSTATE so the application can tell them apart from
ordinary constraint errors (`pgErrorCode` in `lib/groups.ts`).

| Trigger | Fires | Does | SQLSTATE |
|---|---|---|---|
| `tenant_group_membership_guard` on `tenant` | BEFORE INSERT OR UPDATE OF `group_id`, `org_id`, when the new `group_id` is not NULL and actually changes | `SELECT archived_at … FOR SHARE` on the group row, then refuses if it is archived | `RMG01` |
| `announcement_guard` on `announcement` | BEFORE INSERT OR UPDATE | UPDATE: refuses any change to `id`, `group_id`, `org_id`, `created_by`, `created_at`; refuses changing `deleted_at` once it is set. INSERT: locks the group row (`FOR SHARE`; `FOR NO KEY UPDATE` when the row is pinned) and refuses if archived. INSERT or UPDATE leaving the row pinned and not deleted: refuses if 3 OTHER pinned, not-deleted rows exist in the group | `RMG02` immutable, `RMG01` archived, `RMG03` pin limit |
| `announcement_no_delete` (row) / `announcement_no_truncate` (statement) | BEFORE DELETE / TRUNCATE | always refuses | `RMG04` |

Why the locks are what they are:

- `archive` updates the group row, which takes `FOR NO KEY UPDATE`. That conflicts with
  the triggers' `FOR SHARE`, so an assignment/post and an archive of the same group can
  never overlap: whichever starts second waits for the first to commit, then sees its
  result. (The foreign key's own `FOR KEY SHARE` does NOT conflict with an archive —
  which is exactly why the FK alone was not enough.)
- Pinning takes `FOR NO KEY UPDATE` on the group, so two pins of the same group are
  serialised and the count each one reads is final.
- The pin count excludes the row itself, so re-pinning a pinned row and replaying an
  `INSERT … ON CONFLICT DO NOTHING` (BEFORE triggers fire before the conflict check)
  are no-ops rather than "limit reached".

Cost: one extra single-row lock + read of `tenant_group` per membership change and per
announcement insert; one index-range count (≤ a few rows, `announcement_group_board_idx`)
per pin. Nothing on reads. Bulk assignment of N tenants to one group locks the same row
N times in one statement (re-entrant, no wait).

The application keeps its own guards in front of these so that users get Spanish
messages and so that refusals are ordinary return values; `lib/dal.ts` maps `RMG01` →
"Este grupo está archivado" and `RMG03` → the pin-limit message for the cases where
only the trigger can see the truth (a concurrent archive or pin).

## Invariants and who enforces them

| Invariant | Enforced by |
|---|---|
| A tenant/announcement can only reference a group of its own organization | **Database**: composite FKs. Also refuses moving a referenced group, or a grouped tenant, to another organization. |
| A tenant is in at most one group | **Database**: it is one nullable column. |
| Live group names are unique per organization, case-insensitively | **Database**: partial unique index on `lower(name)`, over the name as normalised by the application (see below). |
| Name / title / body are non-blank and bounded | **Database** CHECKs (length in code points; "blank" = only space/tab/newline) + Zod (`lib/groups.ts`), which counts the same code points and is stricter about "blank" (see next row). |
| Name / title / body contain something a person can see; visually identical names collide | **Application only** (`normalizeSingleLine` / `normalizeBody`): NFC; `Cc`, `Cf`, variation selectors, tag characters and U+2800/3164/115F/1160/FFA0/034F removed; whitespace runs collapsed in names and titles; rejected unless a letter, digit, punctuation mark or symbol remains. The database does not know about any of this: raw SQL can still insert an invisible name. **Not covered at all**: cross-script look-alikes (Cyrillic `А`, full-width `Ｄ`) and accents — those remain distinct names. |
| An announcement always has a group, and never changes group, organization, author or creation time | **Database**: NOT NULL + FK + `announcement_guard` (`RMG02`). |
| Announcement history survives | **Database**: RESTRICT blocks deleting a group that has any announcement; `DELETE`/`TRUNCATE` on `announcement` are refused (`RMG04`); a soft delete cannot be undone (`RMG02`). Not enforced: raw SQL can still edit the `title`/`body` of any row, deleted ones included. |
| No tenant is attached to an archived group; nothing is posted to an archived group | **Database**: `tenant_group_membership_guard`, `announcement_guard` (`RMG01`), under a lock that serialises with archiving. Holds for every path, including the tenant form and raw SQL. |
| At most 3 pinned, not-deleted announcements per group | **Database**: `announcement_guard` (`RMG03`), serialised per group. |
| Archiving a group ungroups its members atomically | **Application**: two statements in one `db.batch()` (one transaction). The trigger above then keeps it true. |
| Archived groups' and deleted announcements never reach a portal | **Application**: `getPortalByToken` joins the group only `WHERE archived_at IS NULL` and filters `deleted_at IS NULL`. |
| Every group/announcement write is audited, and nothing is audited that did not happen | **Database transaction**: each write is one statement whose audit `INSERT … SELECT` reads from the write's own `RETURNING` (data-modifying CTE), or one `db.batch()`. A failing audit insert rolls the write back. No bind-parameter growth with group size: archiving 7,000 members uses 9 and 11 parameters. |
| Posting an announcement is idempotent per draft | **Database**: the client's draft UUID is the primary key; `INSERT … ON CONFLICT (id) DO NOTHING`, and the audit row is inserted only when the row was. |

### Deferred / not enforced, on purpose

- **Un-archiving by raw SQL** (`UPDATE tenant_group SET archived_at = NULL`) is still
  possible. Reason: it is the only repair path if a group is archived by mistake — there
  is no product feature for it — and it cannot create an inconsistent state (members
  were ungrouped; the partial unique index refuses it if the name was reused).
- **Editing `title`/`body` of a soft-deleted announcement by raw SQL** is possible; the
  application never does it (`deleted_at IS NULL` in every write).
- **Raw-SQL inserts of invisible names** — see the table. Moving this into the database
  needs a regex CHECK with Unicode classes that Postgres' regex engine does not have.

## Decisions

**Case-insensitive, accent-sensitive names.** `lower(name)` in the unique index.
"Depto A" and "depto a" collide; "Área" and "Area" do not. Rejected: `citext` or
`unaccent()` — both need an extension, and `unaccent` is not IMMUTABLE so it cannot be
used in an index without a wrapper function. Cost: two groups can differ only by an
accent. Names are NFC-normalised in Zod so precomposed and decomposed forms of the same
letter are the same name.

**Risk — `lower()` depends on the database's ctype (index left unchanged, by decision).**
On a database whose ctype is `C` or `POSIX`, `lower()` folds ASCII only: `"ÁREA"` and
`"área"` would be two different live names. Check production with:

```sql
SHOW lc_ctype;                       -- PostgreSQL ≤ 15
SELECT datctype, datlocprovider      -- PostgreSQL 16+ (lc_ctype is no longer a setting there;
  FROM pg_database                   --  on the 16.16 verification container SHOW fails with
 WHERE datname = current_database(); --  'unrecognized configuration parameter "lc_ctype"')
```

`C` or `POSIX` is the problem result. `en_US.UTF-8`, `C.UTF-8` or any other UTF-8 locale
(or `datlocprovider = i`, ICU) is fine. The verification container reports
`en_US.utf8 | c` and `lower('DÉPTO Á')` returns `dépto á`. If production is `C`, the fix
is a new migration that rebuilds the index on `lower(name COLLATE "und-x-icu")`.

**`ON DELETE` actions.** `announcement → tenant_group` is RESTRICT (history outlives its
parent). `tenant → tenant_group` is NO ACTION rather than RESTRICT: deleting an
organization cascades to its groups and its tenants in the same statement, and NO
ACTION is checked at statement end. Verified: an organization with a grouped tenant
and no announcements deletes cleanly. Consequence, also verified: **an organization
that has any announcement cannot be deleted** until those rows are removed — the same
situation `rent_payment` already creates for any organization with payments.

**No FK from `announcement.org_id` to `organization`.** The composite FK already pins
`org_id` to the group's organization. Matches `rent_payment`, `bill`, `lease`.

**One index on `announcement`, not two.** Its `(group_id, org_id)` prefix serves the FK
check; `pinned DESC, created_at DESC` serves the board. `deleted_at IS NULL` is a
filter, not part of the index: deleted rows are expected to be a small minority. If
that stops being true, make the index partial.

**Soft delete by timestamp, archive by timestamp.** Same idiom as `tenant.archived_at`.

## Migration safety (0013)

Expand-only. No rename, drop, type change or rewrite.

**`SET LOCAL lock_timeout = '5s'`** is the first statement. If any lock in the migration
(in practice the ACCESS EXCLUSIVE on `tenant`) cannot be obtained within 5 seconds —
a long-running transaction is holding `tenant` — the migration fails, rolls back
completely and changes nothing, instead of queueing and blocking every other query on
`tenant` behind it. **Just run it again**; nothing needs cleaning up. `SET LOCAL` ends
with the migration's transaction and does not leak into the session.

| Statement | Lock / cost on a live database |
|---|---|
| `CREATE TABLE` ×2, their indexes and FKs | New objects; the FK to `organization` takes a brief SHARE ROW EXCLUSIVE on `organization`. |
| `ALTER TABLE tenant ADD COLUMN group_id uuid` | ACCESS EXCLUSIVE, catalog-only (nullable, no default) — milliseconds, but it queues behind any long transaction on `tenant`. |
| `ADD CONSTRAINT … NOT VALID` then `VALIDATE CONSTRAINT` | The ADD does not scan; VALIDATE scans `tenant` under SHARE UPDATE EXCLUSIVE (reads and writes continue). Every row has NULL `group_id`, so nothing can fail. |
| `CREATE FUNCTION` ×3, `CREATE TRIGGER` ×4 | Catalog-only. The trigger on `tenant` takes SHARE ROW EXCLUSIVE on `tenant` (already held more strongly by this transaction). From then on every membership change pays one row lock + read of `tenant_group`. |
| `CREATE INDEX tenant_group_member_idx` (not CONCURRENTLY) | SHARE lock on `tenant` — **writes block for one sequential scan**. Not CONCURRENTLY because the drizzle migrator wraps the file in a transaction. Negligible at today's size; at ~1M tenants, split this statement into its own non-transactional `CREATE INDEX CONCURRENTLY`. |

All of it runs in one transaction, so the ACCESS EXCLUSIVE lock from `ADD COLUMN` is in
fact held until the index build finishes. At stage 0 that is well under a second.

**Deploy order:** run 0013 first, then deploy code. Old code is unaffected by the new
column and tables. New code selects `tenant.group_id` in every tenant read and would
fail on a database without it.

**Rollback:** code first, then (only if required)
`DROP TRIGGER tenant_group_membership_guard ON tenant; DROP FUNCTION tenant_group_membership_guard(); DROP INDEX tenant_group_member_idx; ALTER TABLE tenant DROP COLUMN group_id; DROP TABLE announcement; DROP TABLE tenant_group; DROP FUNCTION announcement_guard(); DROP FUNCTION announcement_no_hard_delete();`
— which destroys any groups and announcements created in the meantime. Rolling back
the code alone is safe and loses nothing.

**Backfill:** none. Every existing tenant correctly starts with no group.

## Timestamps

Every column here is `timestamp` (without time zone), matching the 30-odd existing
ones. They hold UTC by convention only: drizzle serialises a JS `Date` as its UTC ISO
string and reads the stored value back as UTC, and `DEFAULT now()` is UTC because the
database session time zone is UTC (true on Neon by default and in the verification
container). Nothing in the schema states it. See HANDOFFS for what changing it takes.

## Query inventory (new)

| Query | Where | Index |
|---|---|---|
| Live groups + 2 counts for an org | `groups.list` | `tenant_group_org_name_unique`; counts via `tenant_group_member_idx`, `announcement_group_board_idx` |
| Members of a group | `groups.members` | `tenant_group_member_idx` |
| Pinned count of a group (trigger, on pin only) | `announcement_guard` | `announcement_group_board_idx` |
| Board of a group (limit + 1 row, for `hasMore`) | `announcements.board`, portal | `announcement_group_board_idx` (index scan + incremental sort on the `id` tiebreak) |
| Tenant by portal token, with its live group | `getPortalByToken` | `tenant_invite_token_unique`, then `tenant_group_pkey` |
