# Red-team — groups and announcement board (migration 0013, DAL, actions)

Date: 2026-12-07. Target: working tree on top of `977f832` (uncommitted).
Nothing in the repository was modified except this file and one block in `HANDOFFS.md`.

## How it was executed

- Throwaway `postgres:16` on `127.0.0.1:55440` (removed afterwards). Migrations
  `0000 → 0013` applied in journal order, one transaction per file.
- Raw SQL attacks with `psql`; concurrency with separate backend sessions.
- DAL and server actions: the **real** `lib/dal.ts`, `app/(app)/groups/actions.ts` and
  `app/(app)/tenants/actions.ts`, driven through my own stand-in for Neon's HTTP endpoint
  (backed by `pg`, installed only in the scratch directory). The stand-in can pause one
  query inside its transaction (`gate`) and fail a matching query (`failMatching`), which
  is how every interleaving below is deterministic rather than timing-dependent.
  Mocked: `next/headers`, `next/cache`, `next/navigation`, `requireApprovedSession`.
- Scratch code and verbatim outputs:
  `/tmp/claude-1000/s/323304052914/scratchpad/redteam/` (`a1_tenancy.sql`, `a1.out`,
  `s1_races.itest.ts` → `s1.out`, `s2_misc.itest.ts` → `s2.out`/`s2x.out`,
  `s3_more.itest.ts` → `s3.out`, `s4_false.itest.ts` → `s4.out`).
  Re-run: start a `postgres:16` on 55440 (`POSTGRES_PASSWORD=pw`, db `rm`), `./fresh.sh rm`,
  then `./run.sh <file-stem>`.

Lines starting `>>>` are harness output, pasted verbatim.

---

## PROVED findings (ranked)

### 1. HIGH — A failed audit insert after the write loses the only record of a group's membership, and turns retries into duplicates

**Breaks:** PRD slice 2 "every write lands in `audit_log`"; the instrumented event
`announcement.created`; handoff decision "`audit_log` … is the only record of who was in
[an archived group]". The author named the non-atomicity as a risk; nothing bounds its cost.

**Repro** (`s2_misc.itest.ts` A1): `failMatching(/insert into "audit_log"/i, 1)` then call the action.

```
>>> A1 createAnnouncement (audit fails): THROWN: injected failure
>>> A1 user retries: {"ok":true,"announcementId":"df1a207d-…"}
>>> A1 announcements rows / announcement.created audits (the instrumented event): ["2",1]
>>> A1 createGroup (audit fails): THROWN: injected failure
>>> A1 user retries createGroup: {"ok":false,"error":"Ya existe un grupo con ese nombre"}
>>> A1 group.created audits naming Depto B: 0
>>> A1 archiveGroup with 2 members (audit fails): THROWN: injected failure
>>> A1 group archived? members now: ["t",null,null]
>>> A1 audit rows that record who was in the group: 0
>>> A1 retry archive: {"ok":false,"error":"Grupo no encontrado"}
```

Cost, as observed: (a) the user sees a 500 for a write that committed; (b) retrying a post
publishes it twice and the weekly metric counts 1 of 2; (c) a group is created with no
`group.created` row and the retry says the name is taken; (d) an archive ungroups every
member and **no row anywhere says who they were** — there is no un-archive, so the
membership is unrecoverable, and the retry answers "Grupo no encontrado".

**Deterministic trigger without any fault injection** (`s3_more.itest.ts` M2): archiving a
group with more than 6 552 members makes `recordAuditMany` exceed the 65 535 bind-parameter
limit (10 columns × rows) — after the archive batch has committed.

```
>>> M2 memberCount: 7000
>>> M2 archiveGroup: THROWN: bind message has 4474 parameter formats but 0 parameters
>>> M2 archived / still grouped / audit rows: ["t","0",0]
```

**Owner:** dbms/backend. Direction: the audit rows for `archive` (at least) belong in the same `db.batch()` as the write.

### 2. HIGH — The tenant form attaches a customer to an archived group (named risk, not enforced), and the cleanup path mutates silently

**Breaks:** schema-doc invariant "No tenant is attached to an archived group"; contract
line 118 "`memberCount` is always 0 for [archived groups]"; PRD "every write lands in
`audit_log`". Named in the handoff as "harmless by construction".

**Repro** (`s1_races.itest.ts` S1a/S1b): pause the form's `update "tenant" set …` (the
"group is live" check has passed), run `archiveGroup` to completion, release.

```
>>> S1a archiveGroup while form write pending: {"ok":true,"ungroupedCount":0}
>>> S1a updateTenant result: {"redirect":"/tenants/f7277830-…"}
>>> S1a tenant.group_id: f0d4ffcd-76fb-4a49-828b-29f09398f4db
>>> S1a group row: [{"archived":"t"}]
>>> S1a groups.get(archived).memberCount (contract: 'always 0'): 1
>>> S1a listArchived memberCount: [1]
>>> S1a members(archived group): ["Cliente"]
>>> S1a portal.group / portal.tenant.groupId: {"group":null,"tenantGroupId":"f0d4ffcd-…"}
>>> S1a archiveGroup AGAIN on archived group returns: {"ok":false,"error":"Grupo no encontrado"}
>>> S1a tenant.group_id after 'not found' archive: null
>>> S1a audit rows added by that mutation: 0
>>> S1b createTenant result: {"redirect":"/tenants/cab93887-…"}
>>> S1b tenants in archived group: [{"name":"Cliente","active":"t","archived":"t"}]
```

Not harmless: the audit log says "added to Depto A" after "Depto A archived"; the archived
group reports a member; and `archiveGroup` on an already-archived group **changes a
customer row, writes no audit entry, and returns an error** ("Grupo no encontrado").
Why the database does not stop it: the FK check takes `FOR KEY SHARE` on the group row,
which does not conflict with the archive's `FOR NO KEY UPDATE`. The raw-SQL form is also
accepted (`a1.out` T14: `UPDATE tenant SET group_id=<archived>` → `UPDATE 1`).

**Owner:** dbms/backend. Direction: the form's write needs the same guarded predicate as `assignTenants`, or the invariant needs a constraint trigger.

### 3. MEDIUM — The portal's 50-row cap is filled by pinned items; a new notice can be invisible to every tenant with no signal

**Breaks:** PRD "when the owner posts … it appears at the top of the group's board";
"they see that group's announcements". Named as "silent caps" but the interaction with
unlimited pins is not.

**Repro** (`s2_misc.itest.ts` P1): 50 old pinned rows, then `createAnnouncement` (unpinned).

```
>>> P1 50 old pinned + 1 new unpinned: portal count / new notice visible?: [50,false]
>>> P1 owner board shows it / announcementCount: [true,51]
>>> P1 51 pinned + 60 unpinned: portal count, pinned shown, oldest pinned visible?: [50,50,false]
>>> P1 owner board rows vs announcementCount (rows the owner can no longer reach to edit/delete): [200,311]
```

The owner sees the notice on their board and has no indication tenants do not. The cap is
applied after pinned-first ordering (so the cap does not hide pinned items until there are
more than 50 of them); the defect is that nothing limits pins and nothing reports truncation.
The owner board has the same shape at 200 (rows past it cannot be reached to edit or delete).

**Owner:** dbms/backend (a pin limit and/or a `hasMore` flag in `PortalData`); frontend renders it.

### 4. MEDIUM — A double-submitted assignment reports a live group as archived

**Breaks:** contract error semantics (`groupArchived` = "Este grupo está archivado").

**Repro** (`s4_false.itest.ts`): pause click 1's `update "tenant" set "group_id"`, let click 2 finish, release.

```
>>> F1 setTenantGroup click 2 / click 1: [{"ok":true},{"ok":false,"error":"Este grupo está archivado"}]
>>> F1 addTenantsToGroup click 2 / click 1: [{"ok":true,"added":1,"alreadyMembers":0},{"ok":false,"error":"Este grupo está archivado"}]
>>> F1 group really archived?: null
```

Also seen without any pause: `Promise.all` of two `addTenantsToGroup` (`s3.out` M4).
Cause: both actions infer "archived" from "guarded UPDATE changed zero rows", which is
also what "someone else already did it" looks like.

**Owner:** dbms/backend. Direction: on zero rows, re-read the group (as `announcementRefusal` already does) before naming the cause.

### 5. MEDIUM — "Publicar" has no idempotency: N clicks publish N identical notices to tenants

**Breaks:** nothing written — the contract documents idempotency for pin and delete only. Stated as a defect because the effect is tenant-visible and combines with finding 1 (a 500 invites a retry).

```
>>> S4 triple-clicked Publicar: [true,true,true]
>>> S4 announcements stored for one click-intent: 3
>>> S4 portal sees: ["Aviso único","Aviso único","Aviso único"]
```

**Owner:** dbms/backend (a client-generated id / idempotency key accepted by `createAnnouncement`); frontend supplies it. A disabled button alone does not cover the retry-after-500 case.

### 6. MEDIUM — Invisible-only names/bodies are accepted, and visually identical group names coexist

**Breaks:** PRD "Group names are unique per organization"; schema-doc claim that Zod "rejects invisible-only text"; `lib/groups.ts` comment on `hasVisibleText`.

**Repro** (`s2_misc.itest.ts` N1) through `createGroup` / `createAnnouncement`:

```
>>> N1 create [… U+0020 U+0041]: CREATED                      ("Depto A")
>>> N1 create [… U+0020 U+0041 U+200B]: CREATED               (trailing zero-width space)
>>> N1 create [… U+200B U+0020 U+0041]: CREATED
>>> N1 create [… U+0041 U+00AD]: CREATED                      (soft hyphen)
>>> N1 create [… U+0041 U+200E]: CREATED                      (LRM)
>>> N1 create [… U+0041 U+2060]: CREATED
>>> N1 create [… U+0041 U+FE0F]: CREATED
>>> N1 create [… U+0041 U+0085]: CREATED                      (C1 control NEL — not stripped)
>>> N1 live groups an owner sees: ["Depto​ A","Depto A","Depto A­","Depto A​","Depto A‎","Depto A⁠","Depto A️","Depto A","Ｄepto A","Dépto A","Depto А"]
>>> N1 invisible-only name [U+00AD]: CREATED      [U+2800]: CREATED   [U+202E]: CREATED
>>> N1 invisible-only name [U+3164]: CREATED      [U+200E]: CREATED   [U+115F]: CREATED
>>> N1 invisible-only name [U+FE0F]: CREATED      [U+0085]: CREATED   [U+180E]: CREATED
>>> N1 invisible-only name [U+2063]: CREATED      [U+E0020]: CREATED  [U+034F]: CREATED
>>> N1 invisible-only body+title [U+00AD]: PUBLISHED   [U+2800 U+2800]: PUBLISHED
>>> N1 invisible-only body+title [U+202E]: PUBLISHED   [U+3164]: PUBLISHED
>>> N1 stored titles: ["c2ad","e2a080e2a080","e280ae","e385a4"]
```

Eight groups render as "Depto A" in one organization; a group can have a blank name (an
unclickable row in a list); a notice with a blank title and blank body reaches the portal
(title is stored non-null, so it is not "no title"). Only U+200B–U+200D, U+2060, U+FEFF and
`\s` are treated as invisible; C1 controls (U+0080–U+009F) are not stripped at all.
Held: case, padding, inner runs of spaces, NBSP, U+3000 and NFD/NFC variants all collide correctly.

**Owner:** dbms/backend (`lib/groups.ts` normalisation: strip default-ignorable/format characters before the visibility and uniqueness checks).

### 7. LOW-MEDIUM — An announcement can be created inside an archived ("frozen") group; the DAL method has no liveness guard at all

**Breaks:** DAL comment "an archived group's board is frozen except for deletion". Named as "harmless".

```
>>> S2 archiveGroup: {"ok":true,"ungroupedCount":0}
>>> S2 createAnnouncement result: {"ok":true,"announcementId":"7a06d837-…"}
>>> S2 rows: [{"body":"Corte de agua mañana","created_after_archive":"t"}]
>>> S2 dal.announcements.create on archived group: INSERTED e28c3d6b-…
```

The owner is told "ok" for a notice no tenant will ever see. `update`/`setPinned` carry
`ANNOUNCEMENT_GROUP_LIVE`; `create` does not.
**Owner:** dbms/backend. Direction: `INSERT … SELECT … WHERE` the group is live.

### 8. LOW-MEDIUM — A stale tenant form silently moves the customer back to its old group

**Breaks:** the design intent stated on `removeTenantFromGroup` ("the member list may be stale, and it must not pull someone out of a group they were since moved to") is not applied to the form path.

```
>>> M1 group after stale form save (was moved to Dos): Uno
>>> M1 stale removeTenantFromGroup(Uno): {"ok":false,"error":"El cliente ya no pertenece a este grupo"}
```

Editing only the phone on a form rendered before the move undoes the move (audited as a
change, so it is traceable, but nobody asked for it).
**Owner:** dbms/backend + frontend. Direction: the form submits the group it was rendered with, and the write is conditional on it.

### 9. LOW-MEDIUM — Migration 0013 sets no `lock_timeout`: behind any open transaction on `tenant` it queues, and every tenant read queues behind it

**Breaks:** "EXPAND-ONLY and safe on a live database" (header of 0013). The schema doc mentions the queueing in one clause; the migration does nothing about it.

**Repro:** database at 0012 with 200 000 tenants. Session 1: `BEGIN; SELECT count(*) FROM tenant …; SELECT pg_sleep(6); COMMIT;`. Session 2: apply 0013. Session 3 (a portal-style read):

```
 pid | wait_event_type |                    q                              | state
 470 | Lock            | ALTER TABLE "tenant" ADD COLUMN "group_id" uuid;  | active
        mode         | granted | relname
 AccessShareLock     | t       | tenant
 AccessExclusiveLock | f       | tenant
SET
ERROR:  canceling statement due to statement timeout      -- SELECT name FROM tenant WHERE invite_token='tok5' with statement_timeout=2s
```

The app itself cannot hold such a transaction (neon-http), but `pg_dump`, a console
session, or an analytics query can; the outage lasts as long as that transaction.
**Owner:** dbms. Direction: `SET LOCAL lock_timeout` at the top of the file so it fails fast instead of queueing.

### 10. LOW — Things the database does not enforce (all reachable only with SQL access; listed because the docs use the words "never" and "set once")

Executed in `a1_tenancy.sql` (`a1.out` T7, T11–T14):

```
DELETE FROM announcement WHERE id='…aaa1' RETURNING id;            -> DELETE 1
TRUNCATE announcement;                                             -> TRUNCATE TABLE, count 0
UPDATE announcement SET deleted_at=NULL, body='rewritten', created_at='2020-01-01', created_by='someone-else' …
                                                                   -> UPDATE 1 (resurrected, re-authored, back-dated)
UPDATE tenant_group SET archived_at=NULL …                         -> UPDATE 1 (un-archived)
UPDATE announcement SET group_id='<another group, same org>' …     -> UPDATE 1 (notice moved to a different audience)
UPDATE tenant SET group_id='<archived group>' …                    -> UPDATE 1
INSERT INTO announcement … VALUES ('A','<archived group>', …)      -> INSERT 0 1
```

"Announcement history is never hard-deleted" and "`archived_at` set once" are application
conventions. The first two the author named; moving a notice to another group of the same
organization, and rewriting `created_at`/`created_by`, were not named.
**Owner:** dbms (decision: accept explicitly, or add triggers / column-level immutability).

### 11. LOW — An inactive (archived) customer is reported as "added" but is not a member

**Breaks:** PRD "when the owner assigns a tenant … the tenant shows as a member".

```
>>> B1 add INACTIVE tenant: {"ok":true,"added":1,"alreadyMembers":0}
>>> B1 memberCount / members after 'added:1': [1,["t"]]      -- "t" is a different, active customer
```

**Owner:** dbms/backend (`tenantRefs` does not filter on `active`; either refuse or report it).

### 12. LOW — Case-insensitive uniqueness depends on the database's ctype

Named in the schema doc, not guarded. On a database created with `LC_CTYPE 'C'`:

```
INSERT INTO tenant_group (org_id,name) VALUES ('A','ÁREA NIÑOS'),('A','área niños'),('A','Área Niños') RETURNING name, lower(name);
 ÁREA NIÑOS | Área niÑos
 área niños | área niños
 Área Niños | Área niños
INSERT 0 3
```

On `en_US.utf8` and `C.UTF-8` the same insert is refused (folds correctly). Which one
production Neon uses was not checked. **Owner:** dbms (confirm `SHOW lc_ctype` on the real database, or fold in the application before insert).

### 13. LOW — Length messages are wrong for astral characters; a non-FormData call is a 500

```
>>> B1 name 80 astral chars (80 code points, DB accepts): El nombre del grupo no puede exceder 80 caracteres
>>> B1 name 41 astral: El nombre del grupo no puede exceder 80 caracteres
>>> B1 body 4000 astral / 2000 astral / 2001 astral: ["El aviso no puede exceder 4000 caracteres","ok","El aviso no puede exceder 4000 caracteres"]
>>> B1 createGroup(formData=null): THROWN: Cannot read properties of null (reading 'get')
```

A 41-emoji name is refused as "more than 80 characters". Direction is safe (Zod is the
stricter side, so the CHECK never fires), the copy is false. Server actions are addressable
endpoints; a call with a non-`FormData` second argument throws a `TypeError` instead of
returning a Spanish error. **Owner:** dbms/backend.

### 14. Process finding — there is no regression protection for any of this in the repository

The integration harness the author's "25 scenarios" ran in was never in the repo, and
`lib/groups.test.ts` (the "35 tests" in the handoff) is **already absent from the working
tree** (`sed: can't read lib/groups.test.ts: No such file or directory`); only the 7 timeline
tests remain (`vitest run lib/timeline.test.ts` → 7 passed). Every invariant in this report —
including the ones that held — is therefore protected only by what the code and the schema
themselves enforce. That raises the value of moving findings 1, 2, 7 and 10 into database
constraints or single guarded statements rather than action-level checks.

---

## SUSPECTED (not executed)

- **Lone surrogates** in a name/body: not reachable through `FormData` (UTF-8 decoding
  replaces them), and my transport (`pg`) silently converts them to U+FFFD
  (`B1 stored: "x�y"`), so real Neon's behaviour (likely a driver error → 500) could not
  be observed. Only reachable through a bound argument, all of which are UUID-validated.
- **`announcementsFailed` logging:** the `console.error` prints drizzle's "Failed query"
  text (observed: SQL text, no rows). On real Neon the wrapped error may include
  parameters (group id, org id) in server logs. Log exposure only; nothing reaches the page.
- **Stale `previous` in `tenant.group_changed`** from `updateTenant`: `existing` is read
  before the write and the write is unconditional, so under two concurrent changes the
  audit entry's `previous.groupId` can be wrong. Reasoned from code; same mechanism as finding 8.
- **`reconcile-migrations.mjs --write` without `--through`** would mark 0013 applied
  without running it (pre-existing tool, its own header warns). After that, every tenant
  read fails on the missing `group_id` column. Not run: it needs a Neon URL.
- **`drizzle-kit push`** against a database at 0013 would drop the four `tenant_*_check`
  constraints and one `user` FK that exist in migrations but not in `schema.ts` (pre-existing
  drift, visible in the export diff below). Not caused by 0013; not executed.

---

## What HELD (attack → result)

- **DB tenancy (composite FKs).** Tenant of B → group of A; announcement org B → group of A;
  announcement with a non-existent org id; UPDATE of `announcement.org_id`,
  `announcement.group_id` to another org's group, `tenant.org_id` while grouped,
  `tenant_group.id` while referenced, `organization.id`: all rejected (`a1.out` T1–T6, T9, T17).
  Hard delete of a group with an announcement or with a member: rejected (T10).
  Deleting an organization with groups and grouped tenants but no announcements cascades
  cleanly; with an announcement it is refused, as documented (T15). No org-delete code path
  exists in the app, so that refusal has no caller today.
- **Action/DAL tenancy.** All 10 group actions plus `createTenant`/`updateTenant`, as org B
  with org A's real ids versus random UUIDs: identical message **and identical query count**
  in all 16 probes (`oracle:false`), and org A's rows and audit count byte-identical
  afterwards. All DAL reads return null/empty; all DAL writes change nothing (`s2x.out` X1).
- **Assign-vs-archive through the DAL lock, both orders, real sessions** (`s1.out` S3):
  the second statement blocks (`finished while … txn open?: false`) and then sees the first.
  Plan confirms `InitPlan → LockRows` under a one-time filter (`s3.out` M3).
- **Archive atomicity.** Second batch statement fails → group stays live, member stays (`A2`).
- **Simultaneous creates** of "Depto A" / "depto a" / "DEPTO A" / " Depto  A ": one ok, three
  "Ya existe…", one audit row. **Triple archive:** one ok, two "Grupo no encontrado", one
  `group.archived`. **Edit‖delete, pin‖delete:** the delete wins, the other returns
  "Aviso no encontrado", no orphan audit row. **Resurrect** a deleted notice by edit or pin:
  refused. **Archived group:** post, edit, pin, rename (un-archive attempt), `setTenantGroup`,
  bulk add, both tenant-form paths (sequentially) and `dal.assignTenants`: all refused;
  delete allowed; the name is freed (`s1.out` S4).
- **Portal.** Revoked link → null; inactive tenant → null; unknown/empty/SQL-ish token → null;
  no group → no board; moved tenant sees only the new group's board; deleted notice gone;
  archived group → `group: null`, including a raw-SQL member of an archived group;
  announcement rows carry exactly `id,title,body,pinned,createdAt,updatedAt` — no author id,
  org id or other members' names; a failing board query yields `failed:true` with the rest
  of the portal intact (`s2.out` P1). Note for the frontend: `data.tenant` still carries
  `orgId`, `inviteToken` and `groupId` (pre-existing shape) — do not pass the object to a
  client component.
- **Boundaries.** 1/80/81 name, 120/121 title, 4000/4001 body, whitespace-only, NUL-only,
  NUL inside (stripped; `61620a63` stored for `a\0b\r\nc`), `File` in place of a string,
  repeated keys (first wins), empty list, 200 duplicates, 201, non-array, array-like object,
  nested array, upper-case UUID, SQL in an id, non-boolean pin: clean Spanish errors or the
  documented result, never a throw (`s2.out` B1).
- **Migration.** Applies over 1 000 000 existing tenants in ≈ 230 ms total (validate 128 ms,
  index 99 ms) with `convalidated = t`; a re-run fails atomically on the first statement;
  the journal entry (`when` 1796601600000) is the maximum, so the migrator will apply it;
  `readMigrationFiles` splits it into 11 statements. `drizzle-kit export` applied to an
  empty database and `pg_dump -s`-diffed against the migrated one: no difference in any
  0013 object.
- **Timeline.** Every audit row written across all scenarios rendered a Spanish label
  (`group.created => Grupo creado`, `tenant.group_changed => Agregado al grupo «…» | Quitado
  del grupo «…»`, `announcement.* => Aviso publicado / fijado / eliminado`, `group.archived =>
  Grupo archivado`); none fell through to a raw identifier. Labels are rendered as React text.

## Not attacked, and why

- **Real Neon.** `db.batch()` atomicity, the SQLSTATE shape on `NeonDbError`, the HTTP
  endpoint's parameter limits and production `lc_ctype` were exercised only against a
  stand-in. Finding 1's M2 threshold (65 535 parameters) is Postgres's protocol limit and
  should carry over, but was not seen on Neon.
- **The Better-Auth gate.** `requireApprovedSession` was mocked; nothing here says a
  pending/suspended organization is refused by these actions.
- **A running Next server.** `revalidatePath` targets, server-action argument decoding,
  body-size limits, CSRF/origin checks and how the pages render announcement text
  (the "rendered as text, never as HTML" criterion) were not exercised. The stored value
  for `<img src=x onerror=alert(1)>` is literal text; rendering is the frontend's obligation.
- **Deadlocks between two overlapping bulk assigns to different groups** — reasoned unlikely
  (both scan `tenant` in index order), not executed.
- **`drizzle-kit migrate` itself** — no Postgres driver it accepts is installed in the repo;
  the journal was checked with `drizzle-orm`'s `readMigrationFiles` instead.
