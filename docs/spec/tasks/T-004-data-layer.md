# T-004 — Data layer for payments, reports and reminders
**Depends on:** T-001, T-002, T-003     **Layer:** data     **Size:** M     **Owner:** lead

## Goal
`lib/dal.ts` offers every function in contracts.md §Data layer additions, each scoped to one business, and the functions they replace still exist.

## Read first
- docs/spec/reference/contracts.md §Data layer additions
- lib/dal.ts: lines 200 to 290 (`atomic`), the `payments` and `leases` sections, `timeline`, `auditLog` use in `timeline`, and everything from `getPortalByToken` to the end

## Files
| Path | Action | Must export |
|---|---|---|
| lib/dal.ts | EDIT: add the functions in their sections, edit `getPortalByToken` and `getOrAssignReceiptNumber` | `RegisterParams`, `RegisterResult`, `UndoResult`, `OpeningRow`, `getReceiptForPortal`, `createPaymentReportByToken` |

## Spec
1. `forActiveTenants`: one query, `rent_payment` inner join `tenant` on id with `tenant.active = true`, both filtered by `orgId`. Group in memory by `tenantId`. Customers without rows are simply absent from the map.
2. `movements(from)`: `payment_transaction` where `org_id = orgId`, `reversed_at IS NULL`, `received_at >= from`. No filter on `source`: imported history (`migracion`) is collected money too, and payments settled before the account existed have no ledger rows. Archived customers are included: that money was collected.
3. `register`: run the SQL in Exact values through `atomic(...)`, statements in that order, leaving out the one marked optional when its condition is false. `receivedAt` is passed as `p.receivedAt.toISOString()` cast `::timestamp`. Statement 5 gives the row, statement 6 the reasons; find them by position counted from the end, because 0, 1 and 4 are optional. First match wins: `recorded` true: load the row by id and org and return `{ ok: true, payment, replayed }` with `replayed` true when statement 2 returned no row; `paid_at` not null: `already-settled`; `id_used` or `report_closed`: `changed`; no row and `p.target.paymentId !== null`: `not-found`; else `too-much`. Compare booleans with the file's `bool()` helper.
4. Statements find the obligation only by `org_id`, `tenant_id` and KEY. `p.target.paymentId` is used for two things: whether statement 1 runs, and the `not-found` rule above.
5. `undo`: load the row by id and org. No row: `not-found`. `paidAt === null` and `(paidAmountCentavos ?? 0) === 0`: `not-paid`. Else `atomic` of the three UNDO statements, and return `voidedReceipt = previous.receiptNumber` and `previous`.
6. `receiptNumberFor(paymentId)`: the logic of `getOrAssignReceiptNumber`, found by id and org instead of by month, and returning null when the row has no `paidAt` or its `paymentMethod` is `opening`. Make `getOrAssignReceiptNumber` find its row and then call `this.receiptNumberFor(row.id)` after its own "no row" check, so the numbering code exists once. The UPDATE that stores the number also requires `paid_at IS NOT NULL`; when it changes no row, return the re-read `receipt_number` or null, never the number that was not stored.
7. `createOpening(tenantId, rows)`: empty list returns 0. One multi-row insert into `rent_payment` with the row's fields, `paidAmountCentavos = expectedAmountCentavos`, `paidAt = fromZonedTime(dueDate + "T12:00:00", TIMEZONE)`, `paymentMethod: "opening"`. `onConflictDoNothing()`. No ledger rows. Returns `rows.length`. `settleOpening(ids: string[])`: empty list returns 0; update rows with those ids, this org and `paid_at IS NULL`: `paid_amount_centavos = expected_amount_centavos`, `payment_method = 'opening'`, `paid_at = ("due_date" + time '12:00') AT TIME ZONE ${TIMEZONE} AT TIME ZONE 'UTC'`; returns the number of rows changed.
7b. `materialize(tenantId, rows, lateFeePercent)`: one multi-row insert of unpaid `rent_payment` rows, `onConflictDoNothing()`; empty list returns 0; returns `rows.length`.
8. `exportRows`: all payments of the business joined with their customer, archived included, ordered by customer name, then due date.
9. `paymentReports.pending`: status `pending`, joined with active customers, oldest first. `paymentReports.reject`: update to `rejected` with `resolvedAt: new Date()` and `resolvedBy`, where id, org and `status = 'pending'`; no row gives null.
10. `leases.endingBy(date)`: for each active customer only the lease with the latest `startDate` counts; keep it when `status = 'active'`, `endDate` is not null and `endDate <= date`. Ended ones are included. Order by `endDate`.
11. `reminders.lastByTenant`: `max(created_at)` of `audit_log` rows of this org with action `reminder.opened`, grouped by `entity_id`. Use `max(auditLog.createdAt)` from drizzle-orm, never a raw `sql` template, so values are `Date`.
12. `organization.updatePayInfo`: update the four columns and `updatedAt` where `organization.id = orgId`; true when one row changed.
13. `getReceiptForPortal(token, paymentId)`: same guards as `getReceiptDataForPortalToken` (active customer, token not revoked), payment by id AND `tenantId` of the token's customer. Joins organization only, not user. Null otherwise.
14. `getPortalByToken`: add `pay` from the organization columns and `pendingReport` (the customer's pending report or null), the latter inside the existing `Promise.all`.
15. `createPaymentReportByToken`: same guards, else `not-found`. Load the customer's payments, `accountFor(tenant, rows, todayMX())`. `next === null` gives `nothing-owed`. Insert with `dueDate = next.dueDate`, `onConflictDoNothing()`, `.returning()`. No row returned gives `pending-exists`.
16. Delete nothing in this card. `recordTransaction`, `transactionsFor` and the acknowledgment functions stay for now.

## Exact values
`register`, with `t = p.tenant.id`, `o = p.target`. `KEY` is `"period_year" = y AND "period_month" = m` when `o.periodYear !== null`, else `"numero" = n`.
```sql
-- 0. OPTIONAL: only when p.reportId !== null. Two confirmations of one report wait for each other
SELECT "id" FROM "payment_report" WHERE "id" = reportId::uuid AND "org_id" = orgId AND "tenant_id" = t::uuid FOR UPDATE
-- 1. OPTIONAL: only when o.paymentId === null
INSERT INTO "rent_payment" ("tenant_id","org_id","numero","period_year","period_month","due_date","expected_amount_centavos","late_fee_percent")
SELECT t::uuid, orgId::text, o.numero::int, o.periodYear::smallint, o.periodMonth::smallint, o.dueDate::date, o.expectedCentavos::int, p.tenant.lateFeePercent::numeric
WHERE settle::boolean OR amount::int <= o.expectedCentavos::int + lateFee::int
ON CONFLICT DO NOTHING
-- 2. the movement. FOR UPDATE makes a second, simultaneous payment wait and then see the first one
INSERT INTO "payment_transaction" ("id","payment_id","org_id","tenant_id","amount_centavos","received_at","method","reference","note","source","created_by")
SELECT requestId::uuid, x."id", x."org_id", x."tenant_id", amount::int, receivedAt::timestamp, method::text, reference::text, note::text, 'captura', createdBy::text
FROM "rent_payment" x
WHERE x."org_id" = orgId AND x."tenant_id" = t::uuid AND (KEY) AND x."paid_at" IS NULL
  AND (settle::boolean OR COALESCE(x."paid_amount_centavos",0) + amount::int <= x."expected_amount_centavos" + lateFee::int)
  -- this line OPTIONAL: only when p.reportId !== null
  AND EXISTS (SELECT 1 FROM "payment_report" pr WHERE pr."id" = reportId::uuid AND pr."org_id" = orgId AND pr."tenant_id" = x."tenant_id" AND pr."status" = 'pending')
FOR UPDATE OF x
ON CONFLICT ("id") DO NOTHING
RETURNING "id"
-- 3. recompute from the ledger. Runs only when the movement exists, so a refused payment changes nothing
WITH s AS (
  SELECT x."id", SUM(l."amount_centavos")::int AS total, MAX(l."received_at") AS last_at
  FROM "rent_payment" x JOIN "payment_transaction" l ON l."payment_id" = x."id" AND l."reversed_at" IS NULL
  WHERE x."org_id" = orgId AND x."tenant_id" = t::uuid AND (KEY)
    AND EXISTS (SELECT 1 FROM "payment_transaction" r WHERE r."id" = requestId::uuid AND r."amount_centavos" = amount::int AND r."payment_id" = x."id" AND r."reversed_at" IS NULL)
  GROUP BY x."id"
), f AS (
  SELECT s.*, CASE WHEN settle::boolean THEN LEAST(lateFee::int, s.total) ELSE lateFee::int END AS fee FROM s
)
UPDATE "rent_payment" u SET
  "late_fee_amount_centavos" = f.fee,
  "agreed_amount_centavos" = CASE WHEN settle::boolean AND u."expected_amount_centavos" <> f.total - f.fee THEN COALESCE(u."agreed_amount_centavos", u."expected_amount_centavos") ELSE u."agreed_amount_centavos" END,
  "expected_amount_centavos" = CASE WHEN settle::boolean THEN f.total - f.fee ELSE u."expected_amount_centavos" END,
  "paid_amount_centavos" = f.total,
  "paid_at" = CASE WHEN settle::boolean OR f.total >= u."expected_amount_centavos" + f.fee THEN f.last_at ELSE NULL END,
  "payment_method" = method::text, "payment_reference" = reference::text, "note" = COALESCE(note::text, u."note"),
  "updated_at" = now()
FROM f WHERE u."id" = f."id" AND u."paid_at" IS NULL
-- 4. OPTIONAL: only when p.reportId !== null
UPDATE "payment_report" SET "status" = 'confirmed', "resolved_at" = now(), "resolved_by" = createdBy::text
WHERE "id" = reportId::uuid AND "org_id" = orgId AND "tenant_id" = t::uuid AND "status" = 'pending'
  AND EXISTS (SELECT 1 FROM "payment_transaction" r WHERE r."id" = requestId::uuid AND r."amount_centavos" = amount::int AND r."org_id" = orgId)
-- 5. the outcome
SELECT x."id", x."paid_at", EXISTS (SELECT 1 FROM "payment_transaction" r WHERE r."id" = requestId::uuid AND r."amount_centavos" = amount::int AND r."payment_id" = x."id" AND r."reversed_at" IS NULL) AS recorded
FROM "rent_payment" x WHERE x."org_id" = orgId AND x."tenant_id" = t::uuid AND (KEY)
-- 6. the reasons
SELECT EXISTS (SELECT 1 FROM "payment_transaction" WHERE "id" = requestId::uuid) AS id_used,
  (reportId::uuid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "payment_report" WHERE "id" = reportId::uuid AND "org_id" = orgId AND "tenant_id" = t::uuid AND "status" = 'pending')) AS report_closed
```
UNDO:
```sql
-- the lock makes undo wait for a registration in progress
SELECT "id" FROM "rent_payment" WHERE "id" = id::uuid AND "org_id" = orgId FOR UPDATE
UPDATE "payment_transaction" SET "reversed_at" = now() WHERE "payment_id" = id::uuid AND "org_id" = orgId AND "reversed_at" IS NULL
UPDATE "rent_payment" SET "paid_amount_centavos" = NULL, "paid_at" = NULL, "late_fee_amount_centavos" = 0,
  "expected_amount_centavos" = COALESCE("agreed_amount_centavos","expected_amount_centavos"), "agreed_amount_centavos" = NULL,
  "payment_method" = NULL, "payment_reference" = NULL, "receipt_number" = NULL, "updated_at" = now()
WHERE "id" = id::uuid AND "org_id" = orgId
```

## Forbidden
`db.transaction` (the driver throws). Interpolating values into SQL text: every value is a `sql` template parameter with the cast shown.

## Done when
- `yarn -s tsc --noEmit` and `yarn -s eslint lib/dal.ts` pass
- `yarn -s vitest run` passes

## If blocked
Append to docs/spec/BLOCKED.md and stop.
