# Contract — Groups and the announcement board

Owner: dbms/backend. Consumers: frontend (`/groups`, `/groups/[id]`, tenant form,
portal section). Everything below is implemented; nothing is a proposal. If the code
and this file disagree, that is a bug in one of them — report it, do not guess.

Vocabulary: a **live** group has `archivedAt === null`. A **member** is an *active*
tenant (`tenant.active = true`) whose `groupId` is the group.

## 0. Rules that apply to everything here

- **Plain text.** `group.name`, `announcement.title` and `announcement.body` are stored
  as typed, after the normalisation in §1.1. `<script>` is stored as the nine
  characters `<script>`. Render them as React text children. Never
  `dangerouslySetInnerHTML`. `body` contains `\n`; use `white-space: pre-wrap`
  (or split on `\n`) to show line breaks.
- **Dates are `Date` objects** on the server and are UTC instants. Format them in
  `America/Mexico_City` with the helpers in `lib/dates.ts`, as the rest of the app does.
- **Never import `db`.** Reads go through `dalFor(session)`; writes go through the
  server actions. Do not call DAL write methods from a page.
- **Ids are never trusted.** You may bind any id into an action; the action re-checks
  that it belongs to the signed-in organization. An id from another organization is
  answered exactly like an id that does not exist.

## 1. Constants and client-safe helpers — `@/lib/groups`

Safe to import from Client Components (no server code in this module).

```ts
import {
  GROUP_NAME_MAX,          // 80
  ANNOUNCEMENT_TITLE_MAX,  // 120
  ANNOUNCEMENT_BODY_MAX,   // 4000
  BULK_ASSIGN_MAX,         // 200  tenants per addTenantsToGroup call
  OWNER_BOARD_LIMIT,       // 200  announcements returned to the owner board
  PORTAL_BOARD_LIMIT,      // 50   announcements returned to a portal visitor
  PINNED_MAX,              // 3    pinned announcements per group
  textLength,              // (s: string) => number of characters, as the server counts them
  GROUP_ERRORS,            // every error string, see §5
  sortAnnouncements, compareAnnouncements,
} from "@/lib/groups";
import type { ActionResult } from "@/lib/groups";
```

- **Lengths are counted in Unicode code points** — by Zod and by the database alike —
  so the limit in the error message is the limit that is applied: 80 emoji are an
  80-character name. The HTML `maxLength` attribute counts UTF-16 units instead, so it
  stops an emoji-heavy text EARLY (an emoji counts as 2). `maxLength={*_MAX}` is
  therefore safe but conservative; for a live counter use `textLength(value)`.
- `sortAnnouncements<T extends { id: string; pinned: boolean; createdAt: Date | string }>(items: readonly T[]): T[]`
  returns a new array in board order: pinned first, then newest `createdAt`, then `id`
  descending. It is the same order the server returns. Use it only if you reorder
  optimistically; server data is already sorted.

```ts
type ActionResult<Extra extends object = object> =
  | ({ ok: true; error?: undefined } & Extra)
  | { ok: false; error: string };   // error is es-MX, ready to show
```

### 1.1 Text normalisation (names, titles, bodies)

Applied by the server before validating, before the uniqueness check and before
storing. What is stored is what you get back, so re-render from server data after a
save rather than from the input's value.

1. Unicode NFC (`e` + combining accent and `é` are the same text).
2. Removed entirely: control characters (Unicode `Cc`, so NUL, ESC, …), format
   characters (`Cf`: zero-width space/joiner, soft hyphen, bidi marks and overrides such
   as U+202E, word joiner, BOM), variation selectors, tag characters, and the "blank"
   letters U+2800, U+3164, U+115F, U+1160, U+FFA0, U+034F.
3. **Names and titles:** every whitespace run (spaces, tabs, newlines, NBSP, U+3000 …)
   becomes one space; ends trimmed.
   **Bodies:** `\r\n`, `\r`, U+2028/2029/0085 become `\n`; a tab becomes a space;
   ends trimmed; interior spaces and blank lines are kept.
4. Rejected as empty unless at least one letter, digit, punctuation mark or symbol is
   left.

Consequences to know about: `"Depto A"`, `"Depto  A"`, `"Depto A\u200B"` and
`"Depto\u00A0A"` are ONE name (the second is refused as a duplicate). Emoji joined with
ZWJ are stored as their separate emoji (👨‍👩 → 👨👩) and the emoji-presentation selector
is dropped (some symbols then render in text style). Look-alike letters from other
scripts (Cyrillic `А`, full-width `Ｄ`) and accents are NOT folded: `"Depto А"` with a
Cyrillic A is a different name from `"Depto A"`.

## 2. Reading — `dalFor(session)` from `@/lib/dal`

```ts
import { requireApprovedSession } from "@/lib/session";
import { dalFor } from "@/lib/dal";
import type { GroupSummary, GroupMember, PortalData, PortalAnnouncement } from "@/lib/dal";
import type { Announcement, Tenant } from "@/lib/db";

const session = await requireApprovedSession();
const scoped = dalFor(session);
```

All read methods throw on a database failure (let the route's `error.tsx` handle it).
None throws for an unknown or foreign id — those return `null` / `[]`.
Ids passed to these methods **must be UUID-shaped**: a route param such as
`/groups/abc` reaches Postgres as a malformed uuid and throws. Guard route params with
`isUuid(id)` from `@/lib/groups` and call `notFound()` when it is false.

### Types

```ts
type GroupSummary = {
  id: string;
  name: string;
  archivedAt: Date | null;     // null = live
  createdAt: Date;
  updatedAt: Date;
  memberCount: number;         // active tenants in the group
  announcementCount: number;   // not-deleted announcements
};

type GroupMember = {
  id: string;                  // tenant id → link to /tenants/{id}
  name: string;
  address: string | null;
  phone: string | null;
  photoDocumentId: string | null;
};

// `Announcement` (from @/lib/db) — the owner-side row
type Announcement = {
  id: string;
  orgId: string;
  groupId: string;
  title: string | null;        // null = no title; never ""
  body: string;                // 1..4000 chars, may contain "\n"
  pinned: boolean;
  createdBy: string;           // user id of the author
  createdAt: Date;
  updatedAt: Date;             // changes ONLY when title/body are edited
  deletedAt: Date | null;      // always null in anything a read returns
};
```

"Edited" indicator: `a.updatedAt.getTime() > a.createdAt.getTime()`. Pinning and
unpinning do not move `updatedAt`.

### Methods

| Call | Returns | Notes |
|---|---|---|
| `scoped.groups.list()` | `Promise<GroupSummary[]>` | Live groups only, A→Z case-insensitive. One query, counts included. `[]` = the owner has no groups (true empty state). |
| `scoped.groups.listArchived()` | `Promise<GroupSummary[]>` | Archived groups, most recently archived first. `memberCount` is always 0 for these. |
| `scoped.groups.get(id)` | `Promise<GroupSummary \| null>` | Live **or archived** — check `archivedAt`. `null` → `notFound()`. |
| `scoped.groups.members(groupId)` | `Promise<GroupMember[]>` | Active tenants in the group, A→Z. `[]` for an archived or unknown group. |
| `scoped.announcements.board(groupId)` | `Promise<{ rows: Announcement[]; hasMore: boolean }>` | Not deleted; pinned first (at most 3), then newest. `rows` has at most `OWNER_BOARD_LIMIT` (200); `hasMore` is `true` exactly when older rows exist beyond that — show "there are older announcements not shown". No pagination. Works for archived groups (read-only history). |
| `scoped.announcements.forGroup(groupId)` | `Promise<Announcement[]>` | `board(groupId).rows`. Kept for callers that do not need the flag. |
| `scoped.announcements.get(id)` | `Promise<Announcement \| null>` | One not-deleted announcement (e.g. for an edit page). |
| `scoped.tenants.list()` / `.get(id)` | existing | `Tenant` now has `groupId: string \| null`. |

Recipes:

- **Group selector on the tenant form:** options = `scoped.groups.list()`; selected =
  `tenant.groupId`. If `tenant.groupId` is not among the options, treat it as "no group".
- **"Add customers" picker on a group page:** candidates =
  `(await scoped.tenants.list()).filter(t => t.groupId !== group.id)`. Tenants with another
  `groupId` are in another group and will be **moved**; label them with that group's name
  (look it up in `scoped.groups.list()`).
- **Group name next to a tenant:** build `new Map(groups.map(g => [g.id, g.name]))` from
  `scoped.groups.list()` once per page; do not call `groups.get` per row.

Other DAL methods exist under `scoped.groups` / `scoped.announcements` (`create`,
`rename`, `archive`, `assignTenants`, `unassignTenants`, `update`, `setPinned`,
`softDelete`). They are the actions' building blocks: each takes an `AuditContext`
(`auditContext(session)` from `@/lib/audit`) and writes its audit rows in the same
statement as the change. They skip input validation and revalidation — **the frontend
must not call them.** (`tenantRefs`, `namesById` and `recordAuditMany` no longer exist.)

## 3. Writing — server actions in `@/app/(app)/groups/actions`

```ts
import {
  createGroup, renameGroup, archiveGroup,
  setTenantGroup, addTenantsToGroup, removeTenantFromGroup,
  createAnnouncement, updateAnnouncement, setAnnouncementPinned, deleteAnnouncement,
} from "@/app/(app)/groups/actions";
```

Common behaviour:

- Each starts with `requireApprovedSession()`: an unauthenticated call redirects to
  `/login`, an unapproved account to `/pendiente`.
- Expected failures **return** `{ ok: false, error }`. Nothing is written and nothing is
  audited when `ok` is false.
- **Write and audit are one database transaction.** If an action returns `ok: true`
  after changing something, its audit row is committed; if it throws, neither the change
  nor the audit row exists, and retrying is safe.
- **Repeating a request is not an error.** Asking for the state that already holds
  (same group, already pinned, already removed, same draft published) returns
  `ok: true`, writes nothing and audits nothing.
- A call whose `formData` is not a `FormData` (`null`, a string, a plain object) gets
  the ordinary "required" validation message, never a thrown `TypeError`.
- Unexpected failures (database down) **throw**. With `useActionState` that surfaces in
  the nearest error boundary; with a direct call, wrap in `try/catch` and show a generic
  "No se pudo guardar. Intenta de nuevo."
- **None of them redirects.** On success they return and the current route re-renders
  with fresh data in the same response (they call `revalidatePath`). Navigate yourself
  where needed (e.g. `router.push(`/groups/${result.groupId}`)` after `createGroup`).
- Actions with `(…, _prev, formData)` are shaped for
  `useActionState(action.bind(null, id), null)`. The others are plain calls: invoke them
  inside `startTransition` or a `<form action={async () => { … }}>`.
- Next.js runs a client's server actions one at a time. Do not `Promise.all` them; for
  several tenants use `addTenantsToGroup` once.
- Every write that changes something is recorded in `audit_log` (see §7).

### 3.1 `createGroup`

```ts
createGroup(_prev: unknown, formData: FormData): Promise<ActionResult<{ groupId: string }>>
```

Fields: `name` (required). Normalised as in §1.1; 1–80 characters after that.

| Result | When |
|---|---|
| `{ ok: true, groupId }` | Created. Member count is 0. |
| `"El nombre del grupo es requerido"` | Missing, empty or only whitespace/invisible characters. |
| `"El nombre del grupo no puede tener más de 80 caracteres"` | Longer than 80 after normalisation. |
| `"Ya existe un grupo con ese nombre"` | A **live** group of this organization has the same normalised name, compared **case-insensitively** (`"Depto A"` = `"depto a"` = `"Depto  A"`). Accents are significant (`"Área"` ≠ `"Area"`). An archived group's name is free. |

Revalidates: `/groups`, `/groups/{groupId}`.

### 3.2 `renameGroup`

```ts
renameGroup(groupId: string, _prev: unknown, formData: FormData): Promise<ActionResult>
```

Fields: `name`, same rules as `createGroup`.

| Result | When |
|---|---|
| `{ ok: true }` | Renamed — or the name was already exactly that (no write, no audit entry). Changing only the letter case is a real rename. |
| `"Grupo inválido"` | `groupId` is not UUID-shaped. |
| name errors | As in `createGroup`. |
| `"Grupo no encontrado"` | No such group in this organization. |
| `"Este grupo está archivado"` | The group is archived. |
| `"Ya existe un grupo con ese nombre"` | Another live group has that name. |

Revalidates: `/groups`, `/groups/{groupId}`, `/dashboard`, every `/tenants/[id]`,
every `/portal/[token]`.

### 3.3 `archiveGroup`

```ts
archiveGroup(groupId: string): Promise<ActionResult<{ ungroupedCount: number }>>
```

**Semantics (decided): archiving UNGROUPS the members, in the same database
transaction.** It is never refused because the group has members. After it:

- every tenant that was in the group has `groupId === null` (`ungroupedCount` of them,
  counting inactive tenants too);
- the group disappears from `groups.list()` and appears in `groups.listArchived()`;
- its announcements are kept and still readable through
  `announcements.forGroup(groupId)`, but no portal shows them any more;
- its name can be reused by a new group;
- **there is no un-archive.** Say so in the confirmation dialog. Suggested copy:
  "Se archivará el grupo «{name}». Sus {n} clientes quedarán sin grupo y dejarán de ver
  los avisos. Esta acción no se puede deshacer."

| Result | When |
|---|---|
| `{ ok: true, ungroupedCount }` | Archived. The `group.archived` audit row and one `tenant.group_changed` row per ungrouped customer (naming the group they were in) are written in the same transaction, whatever the group's size (verified with 7,000 members). |
| `"Grupo inválido"` | `groupId` is not UUID-shaped. |
| `"Grupo no encontrado"` | No such group in this organization, **or it is already archived**. |

Revalidates: as `renameGroup`.

### 3.4 `setTenantGroup` — one customer: add, move or remove

```ts
setTenantGroup(tenantId: string, groupId: string | null): Promise<ActionResult>
```

`groupId` = a group to put the customer in (leaving any previous group), or `null` for
no group. Use this for a selector on the customer page.

| Result | When |
|---|---|
| `{ ok: true }` | Done — or the customer was already there (no write, no audit entry). A double click, or two tabs asking for the same thing at once, both get this. |
| `"Cliente inválido"` / `"Grupo inválido"` | Id not UUID-shaped. |
| `"Cliente no encontrado"` | No such tenant in this organization. |
| `"Grupo no encontrado"` | No such group in this organization. |
| `"Este grupo está archivado"` | Target group IS archived (including: archived a moment ago by another tab). Never returned for a live group. |

Revalidates: `/groups`, `/groups/{previous}`, `/groups/{new}`, `/dashboard`, every
`/tenants/[id]`, every `/portal/[token]`.

### 3.5 `addTenantsToGroup` — bulk

```ts
addTenantsToGroup(
  groupId: string,
  tenantIds: string[]
): Promise<ActionResult<{ added: number; alreadyMembers: number; inactive: number }>>
```

`tenantIds`: 1–200 ids; duplicates are ignored. From a checkbox form:
`addTenantsToGroup(groupId, formData.getAll("tenantId") as string[])`.

One atomic statement: either every eligible customer is moved or none is. Customers in
another group are **moved** into this one.

| Result | When |
|---|---|
| `{ ok: true, added, alreadyMembers, inactive }` | `added` = **active** customers whose group changed — exactly how many more rows `members()` now returns. `alreadyMembers` = active customers already in it. `inactive` = archived customers among the ids (they are placed in the group but are not members until restored). The three add up to the number of distinct ids sent. Say "Se agregaron {added}" — never `added + inactive`. |
| `"Grupo inválido"` | `groupId` not UUID-shaped. |
| `"Selecciona al menos un cliente"` | `tenantIds` is empty or not an array. |
| `"No se pueden agregar más de 200 clientes a la vez"` | More than 200 ids (counted before de-duplication). |
| `"Cliente inválido"` | Any id is not UUID-shaped. |
| `"Grupo no encontrado"` / `"Este grupo está archivado"` | As above. |
| `"Cliente no encontrado"` | **Any** id is not a tenant of this organization. The whole call is refused; nobody is added. |

Archived (inactive) tenants can be sent; they are reported under `inactive`, not `added`,
do not count in `memberCount` and are not listed by `members()` until restored.

Revalidates: `/groups`, `/groups/{groupId}`, `/groups/{each previous group}`,
`/dashboard`, every `/tenants/[id]`, every `/portal/[token]`.

### 3.6 `removeTenantFromGroup` — from a group's member list

```ts
removeTenantFromGroup(groupId: string, tenantId: string): Promise<ActionResult>
```

Removes the customer **only if they are still in `groupId`**. Prefer it over
`setTenantGroup(id, null)` on a member list: if the list is stale and the customer was
moved elsewhere, this refuses instead of pulling them out of their new group.

| Result | When |
|---|---|
| `{ ok: true }` | Removed — or the customer already has no group (a repeated click). |
| `"Grupo inválido"` / `"Cliente inválido"` | Id not UUID-shaped. |
| `"Grupo no encontrado"` / `"Cliente no encontrado"` | Not in this organization. |
| `"El cliente ya no pertenece a este grupo"` | The customer is now in a DIFFERENT group. Refresh the list. |

Revalidates: `/groups`, `/groups/{groupId}`, `/dashboard`, every `/tenants/[id]`, every
`/portal/[token]`.

### 3.7 `createAnnouncement`

```ts
createAnnouncement(
  groupId: string, _prev: unknown, formData: FormData
): Promise<ActionResult<{ announcementId: string }>>
```

| Field | Rule |
|---|---|
| `body` | Required. Normalised as in §1.1. 1–4000 characters after that, with at least one visible character. |
| `title` | Optional. One line, normalised as in §1.1, ≤ 120. Empty, blank or invisible-only → stored as `null`. |
| `pinned` | Checkbox. `"on"`, `"true"` or `"1"` → pinned; absent or anything else → not pinned. |
| `draftId` | Optional **idempotency key**: a UUID the form generates once per draft (`crypto.randomUUID()`). It becomes the announcement's id. |

**Idempotency.** Submitting the same `draftId` again — double click, retry after a lost
response or after "No se pudo guardar" — publishes nothing new and audits nothing new;
it returns `{ ok: true, announcementId }` with the same id (the FIRST submission's text
wins). Generate the id when the user submits, keep it while the draft is unchanged,
and drop it after a success or when the text changes; do not generate it during render
(hydration mismatch). Without `draftId` the post works but a double submit creates two
announcements.

Validation order: `groupId`, then `body`, `title`, `draftId` — one message at a time.

| Result | When |
|---|---|
| `{ ok: true, announcementId }` | Posted; it is on the board immediately and in members' portals on their next load. |
| `"Grupo inválido"` | `groupId` not UUID-shaped. |
| `"Escribe el aviso"` | Body missing or blank. |
| `"El aviso no puede tener más de 4000 caracteres"` | Body too long. |
| `"El título no puede tener más de 120 caracteres"` | Title too long. |
| `"Aviso inválido"` | `draftId` is present and not a UUID, or it is the id of an announcement that is not this draft's (another group's, or another organization's). |
| `"Grupo no encontrado"` | No such group in this organization. |
| `"Este grupo está archivado"` | Archived groups are read-only (including: archived while the post was in flight). |
| `"Solo puedes fijar 3 avisos por grupo. Desfija uno primero."` | `pinned` was set and the group already has 3 pinned announcements. Nothing is posted; the form keeps the text. |

At most `PINNED_MAX` (3) announcements per group may be pinned, so an unpinned
announcement is never further down than fourth. Revalidates: `/groups`, `/groups/{groupId}`,
every `/portal/[token]`.

### 3.8 `updateAnnouncement`

```ts
updateAnnouncement(announcementId: string, _prev: unknown, formData: FormData): Promise<ActionResult>
```

Fields: `body` and `title`, same rules as §3.7. **Send both** — an absent or empty
`title` clears the title. `pinned` is ignored here (use §3.9).

| Result | When |
|---|---|
| `{ ok: true }` | Saved — or nothing changed (no write, no audit entry). `updatedAt` moves only on a real change. |
| `"Aviso inválido"` | Id not UUID-shaped. |
| body/title errors | As in §3.7. |
| `"Aviso no encontrado"` | Not in this organization, or deleted. |
| `"Este grupo está archivado"` | Its group is archived. |

Revalidates: `/groups`, `/groups/{groupId}`, every `/portal/[token]`.

### 3.9 `setAnnouncementPinned`

```ts
setAnnouncementPinned(announcementId: string, pinned: boolean): Promise<ActionResult>
```

Idempotent: pinning something already pinned returns `{ ok: true }` and records nothing.
Errors: `"Aviso inválido"` (bad id, or `pinned` is not a boolean), `"Aviso no encontrado"`,
`"Este grupo está archivado"`, and — when pinning a fourth —
`"Solo puedes fijar 3 avisos por grupo. Desfija uno primero."`. The limit holds under
concurrent requests (six simultaneous pins with two already pinned: one succeeds).
Deleting or unpinning one frees a slot. Revalidates as §3.8.

### 3.10 `deleteAnnouncement`

```ts
deleteAnnouncement(announcementId: string): Promise<ActionResult>
```

Soft delete: the announcement vanishes from the board, the count and every portal; the
row stays in the database. There is no undo in the product — confirm first. Allowed in
archived groups.

Errors: `"Aviso inválido"`, `"Aviso no encontrado"` (not in this organization, **or
already deleted** — a double click yields this on the second call; treat it as done).
Revalidates as §3.8.

## 4. Tenant create / edit form — `@/app/(app)/tenants/actions`

`createTenant(_prev, formData)` and `updateTenant(tenantId, _prev, formData)` keep their
signatures and their `{ error?: string }` return (they redirect on success). They read
two extra, optional fields:

| `groupId` field in the FormData | `createTenant` | `updateTenant` |
|---|---|---|
| **not present at all** | no group | **group left unchanged** |
| present, empty string (`<option value="">Sin grupo</option>`) | no group | group removed |
| present, a group id | created in that group | moved to that group |

So: a form that does not render the field changes nothing. Render it as
`<select name="groupId">` with an empty-valued first option.

**`groupIdRendered`** (hidden, `updateTenant` only): the value the selector had when
the form was rendered — the tenant's group id, or `""`. Derive it from props, not from
the selector's state. When it is present, the group is changed **only if
`groupId !== groupIdRendered`**, i.e. only if the owner actually touched the selector.
A form opened before the customer was moved elsewhere, and saved to change a phone
number, therefore leaves the customer where they now are. When it is absent the
submitted `groupId` is compared with the current row (the previous behaviour). A
malformed value → `"Grupo inválido"`.

New errors (returned as `{ error }`, nothing is written — in particular the tenant is
not created): `"Grupo inválido"` (not UUID-shaped), `"Grupo no encontrado"` (not a group
of this organization), `"Este grupo está archivado"`.

`createTenant`: the customer, their photo and the `tenant.group_changed` audit row are
one transaction. If the chosen group is archived between the form's check and the
insert, the database refuses the row and the action returns `"Este grupo está
archivado"` — no customer is created.

`updateTenant`: the group change is applied FIRST, as its own audited statement (the
same one `setTenantGroup` uses). If it is refused the action returns the error and
nothing has been saved. If it succeeds and the following save of the other fields
throws, the group change (and its audit row) stand and the other fields are unchanged;
submitting again is safe. This replaces "one statement for everything": the group move
and its audit row now cannot be separated, which the old shape could not guarantee.

## 5. Every error string

Exported as `GROUP_ERRORS` from `@/lib/groups`. Compare against the constants if you
need to branch; never against a retyped literal.

| Key | Text |
|---|---|
| `nameRequired` | El nombre del grupo es requerido |
| `nameTooLong` | El nombre del grupo no puede tener más de 80 caracteres |
| `nameTaken` | Ya existe un grupo con ese nombre |
| `groupNotFound` | Grupo no encontrado |
| `groupArchived` | Este grupo está archivado |
| `groupInvalid` | Grupo inválido |
| `tenantNotFound` | Cliente no encontrado |
| `tenantInvalid` | Cliente inválido |
| `tenantsRequired` | Selecciona al menos un cliente |
| `tenantsTooMany` | No se pueden agregar más de 200 clientes a la vez |
| `tenantNotInGroup` | El cliente ya no pertenece a este grupo |
| `bodyRequired` | Escribe el aviso |
| `bodyTooLong` | El aviso no puede tener más de 4000 caracteres |
| `titleTooLong` | El título no puede tener más de 120 caracteres |
| `pinLimit` | Solo puedes fijar 3 avisos por grupo. Desfija uno primero. |
| `announcementNotFound` | Aviso no encontrado |
| `announcementInvalid` | Aviso inválido |

## 6. Portal — `getPortalByToken(token)` from `@/lib/dal`

Signature unchanged: `Promise<PortalData | null>`; `null` still means "no such link, the
tenant is archived, or the link was revoked" and nothing — including announcements — is
returned in that case. `PortalData` gained four fields; the existing ones are untouched.

```ts
type PortalData = {
  tenant: Tenant & { ownerName: string };   // Tenant now also has groupId
  payments: RentPayment[];
  bills: (Bill & { typeName: string })[];
  leases: Lease[];
  documents: DocumentMeta[];

  // NEW
  group: { id: string; name: string } | null;
  announcements: PortalAnnouncement[];
  announcementsHasMore: boolean;   // older announcements exist beyond the 50 returned
  announcementsFailed: boolean;
};

type PortalAnnouncement = {
  id: string;
  title: string | null;
  body: string;        // plain text with "\n"
  pinned: boolean;
  createdAt: Date;
  updatedAt: Date;     // > createdAt  ⇒  edited
};
```

`PortalAnnouncement` deliberately has no `orgId`, `groupId`, `createdBy` or `deletedAt`.

How to render — four states, decided by these three fields and nothing else:

| `group` | `announcementsFailed` | `announcements` | Render |
|---|---|---|---|
| `null` | `false` | `[]` | **No section at all.** The tenant has no group (or its group was archived). Not an empty state. |
| set | `true` | `[]` | **Error state**: "No pudimos cargar los avisos. Vuelve a intentarlo más tarde." Never "no hay avisos". The rest of the portal is valid — render it normally. |
| set | `false` | `[]` | **Empty state**: section titled with `group.name`, "Todavía no hay avisos." |
| set | `false` | non-empty | The list, **in the order given** (pinned first — at most 3 — then newest). Mark `pinned` ones. At most 50; when `announcementsHasMore` is `true`, add one line under the list: "Hay avisos más antiguos que no se muestran aquí." |

- Use `data.group`, never `data.tenant.groupId`, to decide whether there is a board.
- The loading state is the route's `loading.tsx` / Suspense boundary: all portal data
  arrives in one `getPortalByToken` call, there is no separate announcements fetch.
- A tenant sees the whole board of their current group, including announcements posted
  before they joined.
- The portal is read-only for announcements. There is no reply, no read receipt, no
  per-tenant "seen" state — do not design for them.

Cost: resolving the group adds **no** query (it is a join on the tenant lookup that
already ran). Announcements are **one** additional query, run in parallel with the four
existing ones, and only when the tenant has a live group — 6 queries instead of 5 for a
grouped tenant, still 5 for everyone else, still 2 sequential round trips.

## 7. Audit trail and timeline

Written by the DAL in the same transaction as the change they describe (an audit row
never exists without its change, nor a change without its row); the frontend only needs to know that these can appear in a
customer's timeline (`scoped.timeline(tenantId)` + `describeAuditEntry` from
`@/lib/timeline`, both unchanged in signature and already labelled in Spanish):

| action | entityType / entityId | Appears on a customer timeline? | Label |
|---|---|---|---|
| `group.created` | `group` / group id | no | Grupo creado |
| `group.updated` | `group` / group id | no | Nombre del grupo actualizado |
| `group.archived` | `group` / group id | no | Grupo archivado |
| `tenant.group_changed` | `tenant` / tenant id | **yes** | Agregado al grupo «X» / Quitado del grupo «X» |
| `announcement.created` | `announcement` / announcement id | no | Aviso publicado |
| `announcement.updated` | `announcement` / announcement id | no | Aviso editado / Aviso fijado / Aviso desfijado |
| `announcement.deleted` | `announcement` / announcement id | no | Aviso eliminado |

There is no DAL method yet that lists a *group's* audit entries; a group activity feed
is not available to build against.

## 8. Not available — do not build against these

A fourth pinned announcement; tenant replies; notifications of any kind when an announcement is posted; attachments;
read receipts; un-archiving a group; restoring a deleted announcement; pagination or
search of the board; multi-group membership; a group activity feed; rich text / Markdown
/ links in bodies (a URL is just text — if you linkify, do it at render time and only
for `https://`).
