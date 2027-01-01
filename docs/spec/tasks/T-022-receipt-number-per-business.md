# T-022 — A receipt number belongs to its business
**Depends on:** T-006     **Layer:** backend     **Size:** S     **Owner:** lead

## Goal
Two businesses can each have a receipt `RM-2027-000001`. Today the second one gets an error.

## Files
| Path | Action | Must export |
|---|---|---|
| drizzle/migrations/0015_receipt_number_per_business.sql | CREATE: exact copy of docs/spec/reference/0015.sql | |
| drizzle/migrations/meta/_journal.json | EDIT: one entry | |
| lib/db/schema.ts | EDIT: `rentPayment` only | |

## Spec
1. The journal entry follows the one of `0014_pay_info_and_reports`: `idx` 15, `version` `"7"`, `when` 1798831000000, `tag` `"0015_receipt_number_per_business"`, `breakpoints` true.
2. In `rentPayment`, the column becomes `receiptNumber: text("receipt_number")`, without `.unique()`, and the table gets `uniqueIndex("rent_payment_org_receipt_unique").on(t.orgId, t.receiptNumber)` with the comment `Receipts are counted per business, so the number is unique per business.`
3. Do not run the migration and do not connect to a database. It reaches production when the owner runs `yarn db:migrate`, before the new version is deployed; the old version keeps working with it.

## Done when
- `diff docs/spec/reference/0015.sql drizzle/migrations/0015_receipt_number_per_business.sql` prints nothing
- `node -e "JSON.parse(require('fs').readFileSync('drizzle/migrations/meta/_journal.json','utf8'))"` passes
- `yarn -s tsc --noEmit` and `yarn -s eslint lib/db/schema.ts` pass

## If blocked
Append to docs/spec/BLOCKED.md and stop.
