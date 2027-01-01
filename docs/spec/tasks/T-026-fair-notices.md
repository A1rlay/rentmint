# T-026 — The customer is told the truth about their notice
**Depends on:** T-016, T-025     **Layer:** frontend     **Size:** S     **Owner:** lead

## Goal
A customer who paid what their page asked is not left owing a late fee nobody told them about, and a customer whose notice was rejected can see it.

## Files
| Path | Action | Must export |
|---|---|---|
| lib/dal.ts | EDIT: `PortalData` and `getPortalByToken` only | |
| app/(app)/_components/payment-sheet.tsx | EDIT: rule 1 | |
| app/portal/[token]/page.tsx | EDIT: rules 3 to 5 | |
| app/portal/[token]/_components/report-payment.tsx | EDIT: rules 3 and 4 | |

## Spec
1. In `PaymentSheet`, the late fee switch starts off when the sheet has a `report`, and on without one, as today. Nothing else changes: the owner can still turn it on, and a late fee already stored is still charged.
2. `PortalData` gets `rejectedReport: PaymentReport | null` beside `pendingReport`. Both come from ONE query for the latest report of the customer by `createdAt` (business and customer filters as today, any status): `pendingReport` is it when its status is `pending`; `rejectedReport` is it when its status is `rejected` and its `resolvedAt` is less than 30 days ago; otherwise null. It replaces the query that only looked for the pending one.
3. In the portal, when there is a `rejectedReport` and the account has something unsettled, this stands above the `Ya pagué` button, in a `rm-error` with `role="status"`: `{ownerName} no encontró tu pago de {amount} del {d 'de' MMMM}. Revisa tu comprobante y avísale de nuevo.` with the amount and `paidOn` of the report.
4. Every amount of the portal uses `formatPesos` of lib/money.ts instead of `formatMXN`, and the amount field starts as `formatPesos` of the suggested amount without the `$`.
5. Between an announcement's line of labels and date and its text there is a space: wrap nothing in `AnnouncementContent`; give the `div` around it in the portal the classes `grid gap-2`.

## Done when
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint lib/dal.ts "app/(app)/_components/payment-sheet.tsx" app/portal` passes
- `grep -rn "formatMXN" app/portal` prints nothing

## If blocked
Append to docs/spec/BLOCKED.md and stop.
