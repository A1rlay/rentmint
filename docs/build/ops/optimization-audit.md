# Optimization and defect audit — RentMind

Architect, 2026-12-07. Read-only audit of the committed state at `977f832` (PRD Slice 4).
All `path:line` references are to that commit (`git show 977f832:<path>`); the working
tree was being edited by two other agents while this was written.

Evidence grades: **MEASURED** (I ran something and report its output), **EVIDENCED**
(provable from the code as written), **SUSPECTED** (plausible, not proven here).
Nothing in this document was run against Postgres or in a browser — there is no `.env`
and no database in this checkout.

Next-specific claims cite the bundled docs under
`node_modules/next/dist/docs/01-app/` (abbreviated `docs:` below).

---

## 1. Overall health

The foundation is sound for Stage 0. Tenant isolation is enforced structurally (every
query goes through an org-scoped DAL that only accepts a branded, gate-checked session),
every server action and route handler re-checks the gate itself, uploads are validated
by size, MIME allowlist and magic bytes, and the portal serves documents from a category
allowlist. The client bundle is clean: no server library reaches the browser.

The weaknesses are of three kinds:

1. **The financing vertical (commit 977f832) sits on monthly-rent assumptions.** The
   dashboard, the portal status card, reports, the WhatsApp reminder, the ZIP/CSV export
   and the edit form all still walk calendar months. For a weekly or quincenal plan
   several of them show wrong information (F07, F08, F09, F20), not merely slow
   information.
2. **Round trips.** The driver is HTTP-per-query, so query count is latency. The gate is
   resolved twice per page, the dashboard and reports are N+1, and the customer page
   loads all five tabs' data to render one.
3. **No loading, error or not-found UI exists anywhere**, and the only automated tests
   are 135 pure-function unit tests. There is no test of the DAL, of any action, or of
   any page; correctness of everything below the pure functions rests on reading.

Baseline reproduced on a clean copy of HEAD: TypeScript clean, vitest 135/135, eslint
0 errors / 3 warnings. `next build` **fails** without `DATABASE_URL` and succeeds with a
dummy one (section 3).

---

## 2. Security-relevant items (read these first)

| ID | Item | Grade |
|---|---|---|
| F13 | CSV export writes a portal visitor's self-typed name into a spreadsheet cell unescaped — formula injection against the owner | EVIDENCED |
| F14 | Login goes through a server action that bypasses Better-Auth's rate limiter; no throttle on password guessing | EVIDENCED |
| F12 | Unauthenticated portal `GET` of a receipt PDF performs a write (issues a folio) which then locks that payment against correction | EVIDENCED |
| F30 | A real email and password literal are still in git history (`b7d657b`, `tests/`), on a GitHub remote. The current test file says to treat it as burned; I cannot verify it was rotated | EVIDENCED (history), rotation unknown |
| F31 | Portal pages carry no `noindex`; tokenised PDF/CSV/ZIP responses set no `Cache-Control`; document responses are cached `private, max-age=3600`, so a revoked link keeps serving from that browser's cache for up to an hour | EVIDENCED |
| F24 | No `import "server-only"` on the DAL, db, auth or session modules | EVIDENCED (no leak today — MEASURED) |
| F26 | Several actions accept unvalidated bound arguments; `recordAbono` does not check the obligation belongs to the customer it is filed under (same organization only) | EVIDENCED |

What held: I found **no cross-organization read or write path**. Every action calls
`requireApprovedSession()` / `requireOperator()` and every DAL statement carries
`org_id`. The portal functions scope by the token's tenant id. `isOperator` and
`organizationId` are not declared as Better-Auth `additionalFields` (`lib/auth.ts:26`),
so the public `/api/auth` sign-up and update endpoints should ignore them — read from
the config, not tested against a live endpoint.

---

## 3. Measurements taken

Run on `git archive 977f832` extracted to a scratch directory with a hard-linked copy of
`node_modules` (so `.next` in the repo was never touched).

**Build.** `npx next build` with no environment: exit 1 at "Collecting page data",
`Error: No database connection string was provided to neon()` (`lib/db/index.ts:32`
evaluates `neon(process.env.DATABASE_URL!)` at module load). With an inline dummy
`DATABASE_URL` and `BETTER_AUTH_SECRET` it completes (compile 5.1 s, TypeScript 6.0 s)
and warns ten times that `BETTER_AUTH_URL` is not set.

Next 16.2.10 with Turbopack does **not** print a per-route size column. Its route table:

```
┌ ƒ /                         ├ ƒ /reports
├ ○ /_not-found               ├ ƒ /settings
├ ƒ /admin/cuentas            ├ ƒ /signup
├ ƒ /api/auth/[...all]        ├ ƒ /tenants/[id]
├ ƒ /api/documents/[id]       ├ ƒ /tenants/[id]/edit
├ ƒ /dashboard                ├ ƒ /tenants/[id]/export
├ ○ /icon.png                 ├ ƒ /tenants/[id]/export-csv
├ ƒ /login                    ├ ƒ /tenants/[id]/payments/[year]/[month]
├ ƒ /pendiente                ├ ƒ /tenants/[id]/payments/[year]/[month]/recibo
├ ƒ /portal/[token]           ├ ƒ /tenants/[id]/payments/[year]/[month]/recibo/pdf
                              ├ ƒ /tenants/archived
                              └ ƒ /tenants/new
○ static   ƒ server-rendered on demand
```

Every page is dynamic, including the public landing page (F25).

**Client JavaScript**, computed from `.next/build-manifest.json` and each route's
client-reference manifest (gzip, an upper bound per route):

| Route | Route chunks | With shared runtime |
|---|---|---|
| shared runtime (7 files) | — | 132.8 KB |
| `/tenants/[id]` | 49.8 KB | 182.6 KB |
| `/tenants/new`, `/tenants/[id]/edit` | 40.6 KB | 173.5 KB |
| `/portal/[token]` | 32.7 KB | 165.5 KB |
| `/dashboard` | 25.5 KB | 158.3 KB |
| `/reports`, `/settings` | 24.6 KB | 157.5 KB |
| `/` (landing) | 22.2 KB | 155.0 KB |
| `/login`, `/signup` | 21.7 KB | 154.5 KB |

Total client JS on disk 863 KB raw. Markers for `@react-pdf/renderer`, `pdfkit`,
`jszip`, `drizzle`, `@neondatabase`, `better-auth`, `zod`, `nanoid` appear in **0**
client chunks. `date-fns` ships exactly two locales (`es`, and the default `en-US`) in
one 10 KB-gzip chunk.

**Fonts.** 10 woff2 files emitted; 4 are preloaded on every route: Inter latin 48.4 KB,
Inter latin-ext 85.3 KB, Fraunces latin 36.6 KB, Fraunces latin-ext 33.6 KB. The two
latin-ext files are 118.9 KB of the 204.5 KB preloaded (F15).

**Static assets.** `app/icon.png` 354,234 B (served as the favicon);
`public/logo-light.png` 338,310 B; `public/logo.png` 338,493 B (unreferenced).

**Server time zone.** Running the app's own formatting calls under `TZ=UTC` versus
`TZ=America/Ciudad_Juarez` for a payment the owner dated 5 March (stored as local noon):
receipt prints `5 de marzo 2026, 19:00` instead of `12:00`; a payment at 18:30 local on
31 December prints as `1 de enero 2027, 01:30` and takes a 2027 folio year (F11).

**Lockfiles.** `package-lock.json` has no entry for `@playwright/test` or `vitest`
(both in `package.json`), so `npm ci` cannot succeed. `yarn.lock` resolves every
dependency and `node_modules/.yarn-integrity` shows yarn did the install (F22).

**Round trips per full page load** (EVIDENCED by reading; one round trip = one HTTPS
request to Neon). The gate costs 3: Better-Auth's `findSession` asks for a join that is
executed as two queries unless `experimental.joins` is on
(`@better-auth/core/dist/db/adapter/factory.mjs:549`), plus the org lookup in
`lib/session.ts:66`. Layout and page each run the gate.

| Page | Gate | Data | Total now | After F01–F03 |
|---|---|---|---|---|
| `/dashboard`, N active customers | 6 | 1 + N | 7 + N | 5 |
| `/reports` | 6 | 1 + N | 7 + N | 5 |
| `/tenants/[id]` (any tab) | 6 | 12 | 18 | 7 on the default tab |
| `/tenants/[id]/payments/y/m` | 6 | 2 | 8 | 5 |
| `…/recibo` | 6 | 3 (5 on first view) | 9–11 | 6–8 |
| `/tenants/[id]/edit`, `/tenants/archived` | 6 | 1 | 7 | 4 |
| `/portal/[token]` | 0 | 1 + 4 parallel | 5 | 5 |
| each avatar `<Image>` on the dashboard | 3 | 1 (with file bytes) | 4 per photo | 0 on repeat views (F05) |

---

## 3b. Ranked findings

Ranked by gain ÷ risk. "No-DB" = the change can be verified without a database
(typecheck, unit test, build, or reading). Owner column names the file boundary from
`HANDOFFS.md`; anything in `lib/dal.ts`, `lib/db/schema.ts` or `tenants/actions.ts` is a
proposal to the backend owner.

| # | ID | Finding | Sev | Gain | Risk | Reversible | No-DB | Grade |
|---|---|---|---|---|---|---|---|---|
| 1 | F01 | Gate resolved twice per render (layout + page) | high | 6 → 3 round trips on every authenticated page | very low | yes, 2 lines | yes | EVIDENCED |
| 2 | F02 | Customer page loads all five tabs' data, incl. a 5-query timeline, for every tab | high | 12 → 4 data round trips on the default tab | low | yes | yes (tsc) | EVIDENCED |
| 3 | F13 | CSV formula injection from portal-supplied name | high (sec) | closes it | very low | yes | yes | EVIDENCED |
| 4 | F06 | No `loading` / `error` / `not-found` / `global-error` files at all | high | error and wait states exist; dynamic routes become prefetchable | low (new files) | yes | yes (build) | EVIDENCED |
| 5 | F07 | Weekly / quincenal customers show as "Vencido" on dashboard and portal | high | correct status for the whole financing vertical | low–med | yes | yes (unit test) | EVIDENCED |
| 6 | F04 | Dashboard search re-renders the server page on every keystroke | med | 6 keystrokes: 6 renders → 1 | low | yes | yes | EVIDENCED |
| 7 | F11 | Receipt dates, times and folio year depend on the server's time zone | high | correct printed receipts | low | yes | yes (unit test, `TZ=UTC`) | MEASURED |
| 8 | F15 | latin-ext font subsets preloaded on every route | med | −118.9 KB preloaded per first visit | low | yes | yes (build) | MEASURED |
| 9 | F16 | 354 KB favicon; 338 KB logo source with no `sizes`; dead public assets | med | −350 KB first visit; smaller logo variants | low | yes | yes | MEASURED |
| 10 | F03 | Dashboard and reports are N+1 over an HTTP driver | high | 1 + N → 2 round trips | med | yes | no | EVIDENCED |
| 11 | F05 | Avatars: up to 5 MB originals, unoptimized, each behind 4 round trips | high | ~100× fewer bytes per new photo; zero requests on repeat | low–med | yes | partly | EVIDENCED |
| 12 | F10 | Unmarking a payment that has a folio makes it impossible to re-mark | high | removes a dead-end state | low | yes | yes (reading) | EVIDENCED |
| 13 | F09 | Edit form shows plan fields and a live preview, then saves none of it | high | no silent discard | med | yes | partly | EVIDENCED |
| 14 | F08 | Reports omit every non-monthly obligation; on-time rate recomputes due dates | high | correct reports for financing | med | yes | partly | EVIDENCED |
| 15 | F18 | Multi-statement writes that are not atomic; one validates after inserting | med | no half-written records, fewer round trips | low–med | yes | partly | EVIDENCED |
| 16 | F12 | `GET`s that issue folios (page, PDF, portal PDF, ZIP export) | med (sec) | folio issuance becomes deliberate | med (needs a product decision) | yes | no | EVIDENCED |
| 17 | F14 | No rate limit on login | med (sec) | throttles guessing | med | yes | no | EVIDENCED |
| 18 | F17 | Portal and timeline queries filter on `tenant_id` where indexes lead with `org_id` | low | index use without a migration | very low | yes | no (plan needs DB) | EVIDENCED |
| 19 | F20 | WhatsApp reminder never includes the portal link; rental wording for all verticals | med | reminder works as designed | low | yes | partly | EVIDENCED |
| 20 | F22 | `package-lock.json` unusable; unused direct dependency | low | one package manager, reproducible installs | very low | yes | yes | MEASURED |
| 21 | F21 | Build needs `DATABASE_URL` at import; no `.env.example`; boilerplate README | low | CI can build; onboarding | very low | yes | yes | MEASURED |
| 22 | F24 | Missing `server-only` guards | low (sec) | leak becomes a build error | low | yes | yes (build) | EVIDENCED |
| 23 | F31 | `noindex` and cache headers on portal / tokenised responses | low (sec) | hygiene | very low | yes | yes | EVIDENCED |
| 24 | F26 | Input-validation gaps across actions | low–med | 500s become messages; integrity | low | yes | yes (unit tests) | EVIDENCED |
| 25 | F19 | `upsert` nulls `numero`; monthly rows never get an ordinal | low–med | schema comment becomes true | med | yes | no | EVIDENCED |
| 26 | F27 | Magic-byte check reads a whole 15 MB file to inspect 12 bytes | low | one fewer full read per upload | very low | yes | yes | EVIDENCED |
| 27 | F23 | Dead code and stale artefacts | low | less surface | very low | yes | yes | EVIDENCED |
| 28 | F28 | Migration snapshots stop at 0007; index and FK notes | low (process) | avoids a bad generated migration | n/a | n/a | yes (reading) | EVIDENCED |
| 29 | F25 | Landing page is dynamic | low | static, CDN-cacheable `/` | low–med | yes | yes (build) | MEASURED |
| 30 | F30 | Credentials in git history | sec | — | — | — | — | EVIDENCED |

---

## 4. Per-finding detail

### F01 — The access gate is resolved twice per page render
- **Evidence.** `app/(app)/layout.tsx:11` and every page under it (e.g.
  `dashboard/page.tsx:82`, `tenants/[id]/page.tsx:37`) call `requireApprovedSession()`.
  `lib/session.ts:32-37` and `:62-91` are plain async functions, so each call repeats
  `auth.api.getSession` (2 queries) and the org join (1 query): 6 round trips, 3 of them
  duplicates.
- **Change.** In `lib/session.ts`, `import { cache } from "react"` and wrap `getSession`
  and `checkAccess`: `export const checkAccess = cache(async () => { … })`. Nothing
  else changes. `docs: 02-guides/caching-without-cache-components.md` §"Deduplicating
  requests" (line 264) and `02-guides/data-security.md:57-80` show exactly this pattern.
- **Gain.** 3 round trips removed from every authenticated full render and every
  post-action refresh.
- **Risk.** Very low. `cache()` memoises per server render only; server actions and
  route handlers behave as today. The status is still read from the database on every
  request, so suspension still takes effect immediately.
- **No-DB.** Yes for safety (tsc, build). The count itself needs a database or a query log.

### F02 — The customer page loads every tab's data for every tab
- **Evidence.** `app/(app)/tenants/[id]/page.tsx:41-54` awaits eight DAL calls
  regardless of `tab`. `scoped.timeline(id)` alone is 5 round trips
  (`lib/dal.ts:966-987`: four id lookups, then the audit query) and returns every audit
  row with full JSON snapshots, unbounded — it is rendered only at line 320 when
  `tab === "cronologia"`. `leases` is used only by the Contrato tab (line 309),
  `billTypes` only by Recibos (line 304).
- **Change.** Fetch `tenant`, `payments`, `bills`, `communications` always (the last two
  feed the count badges at lines 237 and 248); fetch `timeline` only for `cronologia`,
  `leases` only for `contrato`, `billTypes` only for `recibos`, `documents` only for
  `recibos | contrato | comunicaciones`. Also delete the comment at lines 58-69: it says
  `documents.forTenant` is a bare `SELECT *`, which stopped being true
  (`lib/dal.ts:637-656` projects metadata).
- **Gain.** Default tab: 12 → 4 data round trips. Timeline rows stop being read on four
  of five tabs.
- **Risk.** Low; each tab's props are unchanged. **No-DB.** Yes (tsc).

### F03 — Dashboard and reports are N+1
- **Evidence.** `dashboard/page.tsx:87` then `:94-106` call
  `scoped.payments.allForTenant(t.id)` once per customer; `reports/page.tsx:58` then
  `:79-83` do the same with `forTenant`. Each is a separate HTTPS request returning full
  rows (25 columns, all history). 50 customers = 51 concurrent requests per render.
- **Change.** Add one DAL method, e.g. `payments.listForActiveTenants()`: one `SELECT`
  of `tenant_id, numero, period_year, period_month, due_date,
  expected_amount_centavos, paid_amount_centavos, paid_at` from `rent_payment` joined to
  `tenant` on `active = true`, filtered by `org_id` (served by
  `rent_payment_org_tenant_idx`). Run it in `Promise.all` with `tenants.list()` and
  group by `tenant_id` in the page.
- **Gain.** 1 + N → 2 parallel round trips; narrower rows.
- **Risk.** Medium-low: new query, results must match the per-tenant ones. **No-DB.** No.

### F04 — Dashboard search runs a server render per keystroke
- **Evidence.** `dashboard/_components/dashboard-controls.tsx:31` —
  `onChange={(e) => push("q", e.target.value)}`, and `push` calls `router.replace`
  (line 15). Each keystroke re-runs the whole dashboard (F01 + F03 cost).
- **Change.** Debounce the search input by ~250 ms (a `setTimeout` ref; no dependency).
  The two `<select>`s can stay immediate.
- **Gain.** Typing a six-letter name: 6 server renders → 1. **Risk.** Low. **No-DB.** Yes.

### F05 — Customer photos are served as full-size originals behind four round trips
- **Evidence.** `dashboard/page.tsx:338-348` renders a 48 px avatar from
  `/api/documents/{id}` with `unoptimized`. Uploads are accepted up to 5 MB
  (`tenants/actions.ts:114`). Each request runs the gate (3 round trips) and
  `documents.get` (`lib/dal.ts:594-601`), which pulls the bytea through the HTTP driver.
  `api/documents/[id]/route.ts:22` caches for one hour only.
- **Change.** (a) In `tenants/_components/tenant-photo-input.tsx`, downscale the picked
  file on a canvas to at most 512 px on the long edge and re-encode as JPEG before it
  goes into the form (no new dependency). (b) Document content is immutable per id —
  there is no update path for `content`, and replacing a photo mints a new id
  (`lib/dal.ts:164`) — so for session-authenticated responses send
  `Cache-Control: private, max-age=31536000, immutable`. For `?token=` responses send
  `private, no-store` so revocation is immediate (see F31).
- **Gain.** New photos fall from megabytes to tens of kilobytes; repeat dashboard views
  make no avatar requests. Existing large photos are unaffected until re-uploaded.
- **Risk.** Low–medium (canvas output quality; verify EXIF orientation on a phone).
  The `unoptimized` flag itself is correct and should stay — see "held up".
- **No-DB.** Partly: (b) by reading, (a) needs a browser.

### F06 — No loading, error or not-found UI exists
- **Evidence.** `git ls-files` contains no `loading.tsx`, `error.tsx`, `not-found.tsx`
  or `global-error.tsx`. A thrown DAL error on any page, including the customer-facing
  portal, falls through to Next's default English error screen. `docs:
  02-guides/prefetching.md:26-29, 54-55`: a dynamic page is not prefetched "unless
  `loading.js`", so every navigation in this all-dynamic app waits for the server with
  no feedback. `docs: 02-guides/production-checklist.md` lists error handling, global
  error UI and streaming as pre-production items. PRD Slice 2 requires that an error
  never renders as an empty state.
- **Change.** Add, with Spanish copy: `app/(app)/loading.tsx`, `app/(app)/error.tsx`
  (client component with a retry button — `docs:
  03-api-reference/03-file-conventions/error.md`), `app/portal/[token]/loading.tsx`,
  `error.tsx` and `not-found.tsx` ("Este enlace ya no está activo"), `app/not-found.tsx`,
  `app/global-error.tsx`.
- **Gain.** Error and wait states; layout-to-boundary prefetch on every `<Link>`.
- **Risk.** Low, new files only. Note: with a loading boundary, prefetch stops at the
  boundary and does not execute the page, so the write-on-render in F12 is not triggered
  by prefetch. **No-DB.** Yes (build).

### F07 — Non-monthly customers are shown as overdue
- **Evidence.** `dashboard/page.tsx:33-64` (`getNextCollectionInfo`) walks calendar
  months from `rentSince` and looks each up in a map that line 99 fills **only** from
  rows with a non-null period. `lib/schedule.ts:186-208` sets `periodYear/Month` only
  for `MENSUAL`. So for a weekly, catorcenal, quincenal or único plan the map is empty,
  the first month is "unpaid", its due date is `rentSince` itself, and
  `collectionColor` (`lib/dates.ts:53-60`) returns red as soon as that date has passed —
  for every such customer, however current they are. It feeds the card badge
  (line 427), `overdueCount` (line 140) and the `overdue` / `unpaid` filters
  (lines 188-194). The portal repeats it: `portal/[token]/page.tsx:91-108` builds the
  same month map (without even the null guard, so all rows collide on the key
  `"null-null"`) and drives the "Pago vencido" card at lines 190-212 even when the plan
  summary directly below says the customer is up to date.
- **Change.** Extract one pure function to `lib/` — given the customer and their
  obligations, return the next unsettled obligation by `due_date` when
  `tenant.paymentCount` is set, and the existing month walk otherwise — and use it in
  both pages. Unit-test weekly, quincenal, fully-paid and perpetual cases.
- **Gain.** Correct status for the whole financing vertical. **Risk.** Low–medium.
  **No-DB.** Yes (unit tests).

### F08 — Reports ignore the financing vertical
- **Evidence.** `reports/page.tsx:81` uses `payments.forTenant`, which
  `lib/dal.ts:248-261` restricts to rows with a period — monthly only. A dealership's
  "Ingresos cobrados" chart therefore shows nothing for weekly plans, and partial
  payments (abonos) are never counted. Line 140 recomputes the due date from
  `rentSince`, which `dashboard/page.tsx:152-155` explicitly rejects in favour of the
  snapshotted `due_date`; the two screens can disagree on the same customer's
  punctuality.
- **Change.** Feed reports from the F03 query (all obligations), bucket income by the
  month of `paid_at`, and use `p.dueDate` for on-time.
- **Risk.** Medium — figures on screen change. **No-DB.** Partly (bucketing is unit-testable).

### F09 — The edit form discards plan edits silently
- **Evidence.** `tenants/[id]/edit/page.tsx:28` renders the same `TenantForm` as
  creation, with frequency, number of payments, price, down payment, rate and a live
  schedule preview. `updateTenant` (`tenants/actions.ts:251-263`) writes seven fields:
  name, address, phone, amount, `rentSince`, late-fee percent and grace days. Everything
  else the owner changed is dropped without a message, `validatePlan` is never called,
  and `firstDueDate` is left behind while `rentSince` moves (the schema says they are
  equal for rentals, `lib/db/schema.ts:205-211`). Separately `titleStatus` is rendered
  (`tenant-form.tsx:179-180`), parsed (`actions.ts:47, 73`) and has no column at all.
- **Change.** Persist the captured-only fields (`assetValueCentavos`,
  `downPaymentCentavos`, `annualRatePercent`, `vehicleDescription`, and `firstDueDate`
  for perpetual plans); render frequency and payment count read-only in edit mode with
  one sentence explaining that a plan with recorded payments cannot be re-cut; remove
  the `titleStatus` input or add the column.
- **Risk.** Medium. **No-DB.** Partly.

### F10 — Unmarking a receipted payment cannot be undone
- **Evidence.** `unmarkPayment` (`tenants/actions.ts:470-499`) has no folio check and
  sets `paid_amount` and `paid_at` to null (`lib/dal.ts:458-472`). `markPaymentPaid`
  then refuses at `:425-437`, because `existingPayment.paidAmountCentavos` (now null)
  never equals the new total. The period is stuck unpaid with a folio.
- **Change.** Refuse `unmarkPayment` when `receiptNumber` is set, with the same message
  `markPaymentPaid` uses. **Risk.** Low. **No-DB.** Yes (by reading; a unit test needs a
  mocked DAL).

### F11 — Dates on receipts depend on the server's time zone
- **Evidence.** MEASURED, section 3. Sites: `tenants/[id]/payments/[year]/[month]/page.tsx:134`,
  `recibo/page.tsx:129` and `:173`, `lib/receipt-pdf.tsx:73` and `:94`,
  `export/route.ts:69`, `export-csv/route.ts:42` and `:47`, and the folio year at
  `lib/dal.ts:557` (`new Date().getFullYear()`). `lib/dates.ts` already converts
  correctly for `todayMX` and `wasOnTime`; these call sites bypass it.
- **Change.** Add `formatInAppTZ(date, fmt)` to `lib/dates.ts`
  (`formatES(toZonedTime(date, TIMEZONE), fmt)`) and use it at each site; take the folio
  year from `todayMX().slice(0, 4)`. Consider dropping `HH:mm` where the time is the
  synthetic noon anchor.
- **Risk.** Low. **No-DB.** Yes (vitest with `TZ=UTC`).

### F12 — `GET` requests that issue receipt numbers
- **Evidence.** `getOrAssignReceiptNumber` (`lib/dal.ts:536-582`) is called while
  rendering `recibo/page.tsx:52`, in the PDF route for an owner (`pdf/route.ts:44`),
  in the PDF route for an **unauthenticated portal visitor** (`:55`), and once per paid
  period in the ZIP export (`export/route.ts:119-127`, up to 3 round trips each).
  A folio then freezes the payment's amounts (`tenants/actions.ts:425-437`,
  `:714-719`). So a customer opening a PDF, or the owner downloading an "Expediente",
  permanently locks payments the owner may still need to correct, and nothing records it
  in `audit_log`.
- **Change.** Needs a product decision. Minimum: the export and the portal should only
  render receipts whose folio already exists; issuing becomes an explicit owner action
  ("Emitir recibo") that writes an audit row.
- **Risk.** Medium (behaviour change). **No-DB.** No.

### F13 — CSV formula injection
- **Evidence.** `export-csv/route.ts:14-17` quotes only `"`, `,` and newline. Line 47
  writes `acknowledgedByName`, which an unauthenticated portal visitor types
  (`portal/[token]/actions.ts:17`). A name beginning with `=`, `+`, `-` or `@` executes
  as a formula when the owner opens the file. `note` and `paymentReference` have the
  same shape but are owner-entered.
- **Change.** In `csvEscape`, prefix `'` when the value matches `/^[=+\-@\t\r]/`, then
  apply the existing quoting. **Risk.** Very low. **No-DB.** Yes (unit test).

### F14 — Login has no rate limit
- **Evidence.** `app/(auth)/actions.ts:19` calls `auth.api.signInEmail` directly.
  Better-Auth applies its limiter in the HTTP handler
  (`better-auth/dist/api/index.mjs:168`, `onRequestRateLimit`), which a direct API call
  never enters. Even on `/api/auth/*` the default store is in-memory, per instance.
  `docs: 02-guides/production-checklist.md` (Security → Server Actions) and
  `02-guides/backend-for-frontend.md:783` recommend rate limiting.
- **Change.** Options at this stage, no new infrastructure: enable Better-Auth
  `rateLimit` with `storage: "database"` and route the form through the handler, or keep
  the action and count failed attempts per email + IP in a small Postgres table, or use
  the host's limiter. **Risk.** Medium. **No-DB.** No.

### F15 — latin-ext font subsets preloaded everywhere
- **Evidence.** `app/_components/marketing/fonts.ts:25` and `:31` request
  `["latin", "latin-ext"]`; `docs: 03-api-reference/02-components/font.md:148` — every
  listed subset gets a preload tag. `app/layout.tsx:31` applies both families at the
  root, so the portal on a phone preloads all four files. Spanish (á é í ó ú ñ ü ¿ ¡) is
  entirely in `latin`.
- **Change.** `subsets: ["latin"]` for both. **Gain.** −118.9 KB preloaded (MEASURED).
- **Risk.** Low: a name containing a character outside Latin-1 (ő, ł, ş) renders in the
  fallback face. **No-DB.** Yes (build, compare `static/media`).

### F16 — Oversized icon and logo; dead public assets
- **Evidence.** MEASURED sizes in section 3. `app/_components/logo.tsx:10-17` declares
  `width={462} height={480}` with `priority` and no `sizes` for a mark displayed 36–48 px
  tall, so the optimizer's candidates are sized for a 462 px slot (`docs:
  03-api-reference/02-components/image.md:199`). `public/logo.png`, `file.svg`,
  `globe.svg`, `next.svg`, `vercel.svg`, `window.svg` have no reference in `app/` or
  `lib/`.
- **Change.** Replace `app/icon.png` with a ≤ 64 px export (a few KB); give `Logo`
  `sizes="48px"` (or intrinsic dimensions at 2× display size); delete the six unused
  files. **Risk.** Low. **No-DB.** Yes.

### F17 — Queries that cannot use the existing composite indexes
- **Evidence.** `lease_org_tenant_idx`, `document_org_tenant_idx` and
  `communication_log_org_tenant_idx` lead with `org_id`
  (`lib/db/schema.ts:400, 446, 419`). `getPortalByToken` filters `lease` and `document`
  on `tenant_id` alone (`lib/dal.ts:1053-1083`); `timeline` does the same for `lease` and
  `communication_log` (`:970-971`). The audit lookup (`:982-986`) filters
  `org_id` + `entity_id IN (…)` against an index on `(org_id, entity_type, entity_id)`,
  has no `LIMIT`, and returns both JSON snapshot columns.
- **Change.** Add `eq(X.orgId, t.orgId)` to the portal queries and `eq(X.orgId, orgId)`
  to the timeline id lookups — the value is already in hand, no migration, and it is
  defence in depth. Add `.limit(200)` to the audit query.
- **Gain.** Small now (tables are tiny); free. **Risk.** Very low. **No-DB.** tsc only.

### F18 — Writes that should be one `db.batch`
- **Evidence.**
  - `payments.recordTransaction` (`lib/dal.ts:297-334`): `INSERT` then `UPDATE` as two
    requests. A failure between them leaves a ledger row the cached total does not
    reflect, and the action reports failure for money that was recorded.
  - `createTenant` (`tenants/actions.ts:123-182`): customer, then schedule. A failure
    between leaves a fixed-term customer with zero installments.
  - `renewLease` (`lease/actions.ts:143-151`): old lease marked `renewed`, then the new
    one created.
  - `deleteBill` (`bills/actions.ts:238-241`): bill, then its document.
  - `createCommunication` (`communications/actions.ts:38-53`): the row is inserted
    **before** the attachment is validated, so "El archivo no puede exceder 10 MB" is
    returned after the communication already exists; a retry duplicates it.
  - `deleteCommunication` (`communications/actions.ts:92`): attachments are never
    deleted. They disappear from the UI but are still written into the ZIP export
    (`export/route.ts:186-188`).
- **Change.** Batch each pair (ids pre-generated, the pattern `createWithPhoto` already
  uses). In `createCommunication`, move the three file checks above the insert — a pure
  reorder. In `deleteCommunication`, delete documents with
  `related_type = 'communicationLog' AND related_id = id` in the same batch.
- **Risk.** Low–medium. **No-DB.** The reorder yes; the batches no.

### F19 — Monthly rows never receive an ordinal
- **Evidence.** `lib/db/schema.ts:264-267` states every row written going forward
  carries `numero`. `markPaymentPaid` never passes one (`tenants/actions.ts:439-452`),
  `upsert` writes `numero: data.numero ?? null` on conflict (`lib/dal.ts:442`) — which
  would also erase the ordinal of a generated monthly installment — and
  `monthlyNumero` (`lib/schedule.ts:297-305`) is referenced only by its tests.
- **Change.** Pass `monthlyNumero(t.firstDueDate, year, month)`; drop `numero` from the
  conflict `set` when the caller did not supply it. Resolve F09's `firstDueDate` drift
  first, or the unique index on `(tenant_id, numero)` can reject a legitimate payment.
- **Risk.** Medium. **No-DB.** No.

### F20 — WhatsApp reminder
- **Evidence.** `tenants/actions.ts:654` includes the portal link only when
  `inviteExpiresAt` is in the future. That column is deprecated and never written
  (`lib/db/schema.ts:237-239`), so links created since 0009 are never included; the
  condition also ignores `inviteRevokedAt`. Lines 646-658 always say "tu renta" and
  compute a monthly due date, for dealerships and weekly plans alike.
- **Change.** Condition becomes `t.inviteToken && !t.inviteRevokedAt`; take the noun
  from `copyFor(session.org.businessType)` and the date from the F07 helper.
- **Risk.** Low. **No-DB.** Partly.

### F21 — Build and onboarding
- **Evidence.** MEASURED build failure, section 3. There is no `.env.example`; `.gitignore`
  ignores `.env*`, which would ignore one. `README.md` is the create-next-app template.
  Variables read by the code: `DATABASE_URL`, `DATABASE_URL_UNPOOLED`,
  `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (the build warns it is unset),
  `BETTER_AUTH_TRUSTED_ORIGINS`, `NEXT_PUBLIC_APP_URL`, `E2E_BASE_URL`, `E2E_EMAIL`,
  `E2E_PASSWORD`.
- **Change.** Commit `.env.example` (add `!.env.example` to `.gitignore`) and replace
  the README with setup, the variable list and the note that `next build` needs
  `DATABASE_URL` set (any syntactically valid URL; no query runs at build).
- **Risk.** None. **No-DB.** Yes.

### F22 — Lockfiles and dependencies
- **Evidence.** MEASURED, section 3. `playwright.config.ts` runs `yarn dev`.
  `@better-auth/drizzle-adapter` is a direct dependency that no file imports
  (`lib/auth.ts:3` imports `better-auth/adapters/drizzle`; `better-auth` already depends
  on it).
- **Change.** Delete `package-lock.json`; add a `packageManager` field for yarn; remove
  the unused direct dependency. **Risk.** Very low. **No-DB.** Yes.

### F23 — Dead code and stale artefacts
- `restoreTenant` (`tenants/actions.ts:329-346`) — unused, and as an export of a
  `"use server"` file it is still a callable endpoint. The live one is
  `archived/actions.ts:9`.
- `dal.leases.getCurrent`, `dal.documents.forEntity`, `dal.payments.transactionsFor`
  (the abono ledger is written but never displayed anywhere), `requireSession` — no
  callers.
- `portal/[token]/page.tsx:11` — unused `isLateFeeDue` import (the eslint warning).
- `tests/example.spec.ts` — the Playwright template; it tests `playwright.dev` and
  makes CI depend on an external site.
- `tenants/[id]/page.tsx:58-69` — comment describing a `SELECT *` that no longer exists.
- `portal/[token]/page.tsx` — the month cell is written twice (`:389-432`, `:449-492`)
  and the installment row twice (`:301-329`, `:345-373`).
- `recibo/page.tsx:115` prints `user.name` as "Propietario" while the PDF for the same
  folio prints `session.org.name` (`pdf/route.ts:42`).
- `export/route.ts:71` prints `Dirección: null` for a customer without an address.
- **`app/globals.css` §8 shims are not deletable yet.** MEASURED: all 16 shim classes
  are still referenced (`badge-paid` in 9 files, `badge-warning` 8, `badge-overdue` 7,
  down to `accent-yellow` and `portal-text-red` in 1). They need call-site migration
  first; that file belongs to the frontend owner.

### F24 — `server-only`
- **Evidence.** No file imports it. `docs: 02-guides/data-security.md:243-255` and the
  production checklist recommend it on the DAL; Next resolves the import itself, no
  package install is required.
- **Change.** Add `import "server-only"` to `lib/db/index.ts`, `lib/dal.ts`,
  `lib/admin-dal.ts`, `lib/session.ts`, `lib/auth.ts`, `lib/audit.ts`.
- **Risk.** Low. Vitest does not go through Next's resolver, so a unit test that imports
  one of these modules would need the package installed or an alias; none does today.
- **No-DB.** Yes (build).

### F25 — Landing page is dynamic
- **Evidence.** MEASURED `ƒ /`. `app/page.tsx:6` calls `getSession()` (which reads
  `headers()`) to redirect signed-in owners.
- **Change (not now).** See section 6.

### F26 — Input validation gaps
- `parsePesosToCentavos` (`lib/dates.ts:159-165`) accepts `-5`, `12abc` and `1e9`. Bills
  and leases call it unguarded (`bills/actions.ts:46`, `lease/actions.ts:46, 54`), so a
  negative amount is stored and an oversized one becomes an integer-overflow 500.
- `markPaymentPaid` parses the rent override with `parseFloat` (`tenants/actions.ts:399`).
- `year` / `month` are unvalidated bound arguments in `unmarkPayment`,
  `verifyPaymentAcknowledgment`, `rejectPaymentAcknowledgment`
  (`tenants/actions.ts:470-550`) and in the public `acknowledgePayment`
  (`portal/[token]/actions.ts:10-14`).
- `recordAbono` checks the customer and the obligation are each in the organization but
  not that `existing.tenantId === tenantId` (`tenants/actions.ts:702-713`); the ledger
  row is written with the wrong `tenant_id`.
- `uploadLeaseDocument` never looks up `leaseId` (`lease/actions.ts:193-232`);
  `deleteLeaseDocument` deletes a document of any category (`:248-258`), so it can remove
  a photo or bill attachment and leave a dangling pointer.
- `updateName` has no length bound (`settings/actions.ts:9`).
- **Change.** One zod schema per action, as `createTenant` and `recordAbono` already do;
  apply the `MONEY` regex before `parsePesosToCentavos`. **No-DB.** Yes (unit tests).

### F27 — Magic-byte check
- **Evidence.** `lib/uploads.ts:23` — `await file.arrayBuffer()` then `.slice(0, 12)`;
  every caller then reads the file again.
- **Change.** `await file.slice(0, 12).arrayBuffer()`. **No-DB.** Yes.

### F28 — Schema and migration notes for the database owner
- `drizzle/migrations/meta/` has snapshots `0000`–`0007` only, while the journal runs to
  `0012` (and `0013` in the working tree). `yarn db:generate` diffs against the latest
  snapshot, so it would emit a migration repeating everything since `0008`. Migrations
  must keep being hand-written, or the snapshots regenerated. Not run here — it writes
  files.
- The denormalised `org_id` on `rent_payment`, `bill`, `lease`, `communication_log`,
  `payment_transaction` and `audit_log` has no foreign key;
  `payment_transaction.tenant_id` has none either.
- `session.user_id` and `account.user_id` are unindexed.
- `bill_type_org_idx` is a prefix of `bill_type_org_name_unique`.
  `rent_payment_org_paid_idx` serves no query in `lib/dal.ts`. Both are harmless at this
  size. `tenant_org_id_idx` looks redundant with the primary key but may be what a
  composite foreign key for groups needs — leave it to that work.

### F30 — Credentials in history
- **Evidence.** `git log --all -p -- tests` shows `.fill("<literal>")` for the email and
  password inputs added in `b7d657b` and removed in `977f832`. The remote is GitHub.
- **Change.** Confirm the password was rotated. Rewriting history is optional once it is.

### F31 — Portal indexing and cache headers
- **Evidence.** `portal/[token]/page.tsx` exports no metadata; there is no `robots`
  file. `pdf/route.ts:91-96`, `export/route.ts:197-202` and `export-csv/route.ts:54-59`
  set no `Cache-Control`. `api/documents/[id]/route.ts:22` sends
  `private, max-age=3600` for token requests too.
- **Change.** `export const metadata = { robots: { index: false, follow: false } }` on
  the portal page and an `X-Robots-Tag: noindex` header for `/portal/:path*` in
  `next.config.ts`; `Cache-Control: private, no-store` on the PDF, CSV, ZIP and
  token-authorised document responses. **No-DB.** Yes.

---

## 5. Apply-now shortlist (safe without a running database)

Ordered. Each is verifiable by `tsc`, `vitest`, `eslint`, `next build` with a dummy
`DATABASE_URL`, or reading.

1. **F01** — `cache()` around `getSession` and `checkAccess` in `lib/session.ts`.
2. **F02** — per-tab fetching in `app/(app)/tenants/[id]/page.tsx`; remove the stale comment.
3. **F13** — formula-safe `csvEscape`, with a unit test.
4. **F06** — the seven `loading` / `error` / `not-found` / `global-error` files.
5. **F07** — shared next-collection helper with unit tests; use it on dashboard and portal.
6. **F04** — debounce the dashboard search input.
7. **F11** — `formatInAppTZ` helper and folio year from `todayMX()`, with a `TZ=UTC` test.
8. **F15** — `subsets: ["latin"]`.
9. **F16** — small favicon, `sizes` on the logo, delete six unused public files.
10. **F10** — refuse `unmarkPayment` when a folio exists.
11. **F18 (part)** — move attachment validation above the insert in `createCommunication`.
12. **F27**, **F31**, **F24**, **F22**, **F21**, **F23** — the small ones, in any order.

File ownership: items touching `lib/dal.ts`, `lib/db/schema.ts` or
`app/(app)/tenants/actions.ts` (F10, and the DAL half of F17/F18) go to the backend
owner; `app/layout.tsx`, the logo and `globals.css` (F16, the §8 shims) to the frontend
owner. F01, F02, F04, F06, F13, F15 touch files neither owner listed.

**Needs a database before it can be called done:** F03, F05(a end-to-end), F08, F09,
F12, F14, F17 (plan check), F18 (batches), F19.

---

## 6. Not now — revisit at a numeric trigger

| Item | Revisit when |
|---|---|
| Move document bytes out of Postgres `bytea` to object storage | `document` table > 2 GB, or one organization > 500 MB, or p95 of `/api/documents/[id]` > 1 s |
| Paginate the dashboard and archived lists | any organization > 200 active customers |
| Aggregate dashboard / report figures in SQL (`GROUP BY`) instead of in the page | `rent_payment` > 20,000 rows for one organization, or dashboard server time p95 > 500 ms after F03 |
| Session cookie cache (skip the DB on the gate) | gate round trips > 30 % of p95 server time after F01 — and only with an accepted delay on suspension |
| Interactive transactions (`neon-serverless` + `Pool`) | the first write that must read and branch inside a transaction; `db.batch` covers everything today |
| Static landing page with the signed-in redirect moved to `proxy.ts` (`docs: 03-api-reference/03-file-conventions/proxy.md`) | landing > 10,000 visits / month, or landing TTFB p75 > 800 ms |
| Per-tab code splitting on the customer page | its route JS > 100 KB gzip (49.8 KB today) |
| `audit_log (org_id, entity_id)` index and timeline pagination | `audit_log` > 100,000 rows, or one customer's timeline > 500 entries |
| Background generation of the ZIP export | an export takes > 10 s or exceeds 50 MB |
| Content-Security-Policy with nonces | before the first third-party script, or at 1,000 users |
| Drop the two redundant indexes | any table > 1,000,000 rows |
| Granular `<Suspense>` per dashboard section | dashboard data time p95 > 1 s after F03 |

Explicitly not recommended at this stage: Redis or any cache tier, queues, read
replicas, service extraction, `use cache` / Cache Components, a rewrite of the DAL.

---

## 7. Held up — leave alone

- **Org scoping and the branded session.** `dalFor(session)` takes an `ApprovedSession`
  that only `checkAccess` can mint (`lib/session.ts:21-29`); operator queries are
  quarantined in `lib/admin-dal.ts`. Route handlers return 403 instead of redirecting.
- **The gate reads status from the database on every request** (`lib/session.ts:52-61`).
  Do not enable Better-Auth's cookie cache to save a query; F01 gets the saving without
  the two-week suspension hole.
- **Portal document allowlist** (`lib/dal.ts:1102-1107`), metadata-only document
  projections, the 190-bit token (`tenants/actions.ts:563`), `Referrer-Policy:
  no-referrer` on `/portal`, and the global security headers in `next.config.ts`.
- **The client bundle.** No server library leaks; `@react-pdf/renderer` and `jszip` are
  imported only by route handlers; `date-fns` is tree-shaken. No `next/dynamic` is
  needed anywhere today.
- **`"use client"` placement.** Every page and layout is a server component; client
  components are leaves. The tab-strip scroll is an inline script and the portal uses
  `<details>` rather than a client component.
- **`unoptimized` on authenticated images** and the two plain `<img>` tags. The optimizer
  cannot forward the cookie or token, and blob previews cannot be optimised. The two
  eslint warnings are correct to ignore. Fix photo weight at upload (F05), not here.
- **`db.batch` for photo and bill attachment writes, single multi-row insert for
  schedules, idempotency by unique index** (`lib/dal.ts:104-200, 386-406`).
- **`recordAudit` is awaited.** Do not make it fire-and-forget to save a round trip.
- **Upload validation**: size caps, MIME allowlist, magic bytes; the `bodySizeLimit`
  comment in `next.config.ts` is accurate.
- **Receipt-number race handling** (`lib/dal.ts:568-581`).
- **`next/font` self-hosting with `display: swap`**; only the subset list changes (F15).
- **The 135 unit tests** on `lib/dates.ts`, `lib/schedule.ts`, `lib/verticals.ts`,
  `lib/timeline.ts` and `plan-view.ts`.
- **`revalidatePath` after each mutation** — correct for an all-dynamic app.

---

## 8. What was not checked

- Nothing ran against Postgres: no `EXPLAIN`, no real query counts, no timings. Every
  round-trip figure is a count from the code.
- Nothing ran in a browser: no Lighthouse, no hydration check, no visual check.
- Better-Auth's two-query session lookup is read from its adapter factory, not traced.
- Deployment target is unknown. If it is Vercel, request and response bodies are capped
  near 4.5 MB, which would make the 15 MB upload path and large ZIP exports fail
  regardless of `bodySizeLimit` — SUSPECTED, worth one manual test on the real host.
- The working-tree changes by the other two agents (groups, announcements, dark mode)
  are not covered.
