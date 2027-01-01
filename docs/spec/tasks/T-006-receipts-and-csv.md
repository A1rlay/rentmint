# T-006 — Receipts for every plan, and one CSV
**Depends on:** T-004     **Layer:** backend     **Size:** M     **Owner:** lead

## Goal
Any settled payment has a PDF receipt at `/recibo/{paymentId}`, the ZIP export covers every plan, and `/reports/csv` holds all payments of the business.

## Read first
- app/(app)/tenants/[id]/payments/[year]/[month]/recibo/pdf/route.ts, app/(app)/tenants/[id]/export/route.ts, app/(app)/tenants/[id]/export-csv/route.ts
- lib/receipt-pdf.tsx

## Files
| Path | Action | Must export |
|---|---|---|
| lib/receipt-pdf.tsx | EDIT | `ReceiptDocument`, `ReceiptPdfProps`, `receiptProps` |
| app/recibo/[paymentId]/route.ts | CREATE | `GET` |
| app/(app)/reports/csv/route.ts | CREATE | `GET` |
| app/(app)/tenants/[id]/export/route.ts | EDIT | |
| app/(app)/tenants/[id]/payments/ | DELETE the whole directory: the month page, the HTML receipt and the old PDF route are replaced by `/recibo/[paymentId]` and by T-015 | |
| lib/dal.ts | EDIT: `getReceiptForPortal` only | |

## Spec
1. `ReceiptPdfProps`: replace `monthLabel` and `year` with `concept: string`; replace `ownerEmail: string` with `ownerEmail: string | null`; add `customerLabel: string`. The page subtitle and the "Período" row (now labelled `Concepto`) show `concept`. The label `Inquilino` shows `customerLabel`; `Propietario` becomes `Recibido por`; the amount row label `Renta` becomes `Monto`. The owner email line is drawn only when not null. `tenantAddress` line only when not empty.
2. `receiptProps(p: { tenant: Tenant; payment: RentPayment; receiptNumber: string; ownerName: string; ownerEmail: string | null; businessType: string }): ReceiptPdfProps`: `concept = obligationName(payment, tenant.paymentCount)` from `@/lib/ledger`, `dueDate = String(payment.dueDate)`, `paidOnTime = wasOnTime(dueDate, paidAt)`, `totalCentavos = payment.paidAmountCentavos ?? payment.expectedAmountCentavos + payment.lateFeeAmountCentavos`, `issuedAt = new Date()`, `customerLabel` = `copyFor(businessType).customer` with a capital first letter. Throws `Error("unpaid")` when `paidAt` is null.
3. `/recibo/[paymentId]`: `paymentId` must match a uuid regex, else 404. With a session (`getApprovedSession()`): `payments.getById`, then `tenants.get(payment.tenantId)`, owner email from the session. If there is no session, or the session's business has no such payment, and `?token=` is present: `getReceiptForPortal(token, paymentId)`, owner email null, business type by adding `businessType: string` to what `getReceiptForPortal` returns (edit that function in lib/dal.ts). Missing, unpaid, or `receiptNumberFor` null: 404 `Not found`. Headers exactly as the old PDF route.
4. Change nothing else in `lib/dal.ts`.
5. `/reports/csv`: 403 without session, like `export-csv`. Rows come from one call to `payments.exportRows()` in `lib/dal.ts`, never one query per customer. Columns: `Nombre`, `Referencia`, `Concepto`, `Vence`, `Monto`, `Recargo`, `Pagado`, `Fecha de pago`, `Método`, `Referencia de pago`, `Recibo`, `Nota`. Values as in `export-csv` (two decimals, empty string for null), `Concepto` = `obligationName`, `Método` `opening` becomes `Antes de RentMind`. Same BOM, `toCsv` and headers; file name `pagos-{todayMX()}.csv`.
6. ZIP export: `payments.allForTenant` instead of `forTenant`. Receipts for rows with `paidAt` and `paymentMethod !== "opening"`, through `receiptNumberFor` and `receiptProps`. In `resumen.txt`: `Expediente de {customer}`, `Cliente desde` instead of `Inquilino desde`, `Monto por pago` instead of `Renta mensual`, `Recibe: {business}` instead of `Propietario`, and `Saldo pendiente` = the account's `overdueCentavos + dueTodayCentavos` from `accountFor`. The header line keeps `— {tenant.name}` after `Expediente de {customer}`; `{business}` is `session.org.name`. The local month names stay, because the bills section uses them.

7. Column `Referencia` of the CSV is `tenant.address`, empty string for null.
8. Links in old screens to the deleted pages stay broken until T-015 and T-016 replace those screens. Do not edit them.
9. Copy the response headers of the old PDF route before deleting it.

## Done when
- `yarn -s tsc --noEmit`, `yarn -s vitest run --testTimeout=60000` (the schedule property test is slow while other agents work), and `yarn -s eslint` on the files pass
- `grep -n "monthLabel" lib/receipt-pdf.tsx` prints nothing (the constant of the same name in `payment-calendar.tsx` is unrelated; leave it)

## If blocked
Append to docs/spec/BLOCKED.md and stop.
