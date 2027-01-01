# T-028 — One payment that covers several obligations
**Depends on:** T-023, T-026, T-027     **Layer:** frontend     **Size:** M     **Owner:** lead

## Goal
Someone who owes two months and pays both in one transfer is registered once: the sheet says what the money covers, and each month gets its own movement and receipt.

## Read first
- app/(app)/_components/payment-sheet.tsx, lib/pay-target.ts, lib/ledger.ts: `Obligation`, `lateFeeOn`, `obligationName`
- app/(app)/cobranza/actions.ts: `registerPayment`

## Files
| Path | Action | Must export |
|---|---|---|
| lib/pay-split.ts | CREATE | `splitPayment`, types `PaySplit`, `PayPart` |
| lib/pay-split.test.ts | CREATE | |
| app/(app)/cobranza/actions.ts | EDIT: add `registerPayments`; `registerPayment` does not change | `registerPayments` |
| app/(app)/_components/payment-sheet.tsx | EDIT: rules 6 to 11 | |

## Spec
### lib/pay-split.ts (pure)
1. `PayPart = { obligation: Obligation; centavos: number; chargeLateFee: boolean; settles: boolean }`. `PaySplit = { parts: PayPart[]; maxCentavos: number; leftCentavos: number }`.
2. `splitPayment(p: { options: Obligation[]; selectedDue: string; amountCentavos: number; firstDueCentavos: number; firstChargesFee: boolean }): PaySplit`. It walks the options from the selected one onward, in the order given, and never one before it. The first needs `firstDueCentavos`; each other needs its `owedCentavos` and has `chargeLateFee = o.lateFeeCentavos > 0` (only a fee already stored: a new fee is never added to the others). Options that need 0 are skipped. Each part takes `min(money left, need)`; `settles` is true when it takes all of its need. It stops when no money is left. `maxCentavos` = the sum of every need from the selected one on; `leftCentavos` = the money that fitted nowhere.
3. Tests: 1700000 over two of 850000 gives two parts that settle; 1000000 over the same gives 850000 settled and 150000 not settled; 850000 gives one part; 1000 more than the total leaves 1000 in `leftCentavos`; starting from the second option never touches the first; a first need of 892500 with 1700000 gives 892500 and 807500 not settled; the centavos of the parts plus `leftCentavos` always equal the amount.

### Action
4. `registerPayments(input: { tenantId: string; receivedOn: string; method: string; reference: string; note: string; reportId: string | null; parts: { requestId: string; dueDate: string; amountPesos: string; chargeLateFee: boolean }[] }): Promise<{ ok: true; payments: { paymentId: string; dueDate: string; settled: boolean; remainingCentavos: number }[]; whatsappUrl: string | null } | { ok: false; error: string; registered: number }>`. Starts with `requireApprovedSession()`. `parts` must have 1 to 24 elements with different `dueDate` and different `requestId`, else `GENERIC_READ` with `registered: 0`. It calls `registerPayment` once per part, in order, one after the other (never in parallel), with `settle: false` and with `reportId` only in the first. At the first failure it stops and returns that error with `registered` = how many were done; when that is above 0 the text is `Se registraron {registered} de {total} pagos. Actualiza la página antes de seguir.`
5. `whatsappUrl`: with one part, the one `registerPayment` gave. With more, when the customer has a phone: `Hola {first}, recibí tu pago de {formatMXN(total)}. Cubre {names}.` + ` ¡Gracias!`, where `names` joins the `obligationName` of each settled part with commas and `y`, and a last part that is not settled adds ` Falta cubrir {formatMXN(remaining)} de {its name}.` before `¡Gracias!`. When the customer has an active invite, a blank line and `Tus recibos: {appUrl}/portal/{token}`. The customer is read with `tenants.get` of the session's data layer.

### Sheet
6. The split is calculated from the amount typed, the selected option, `due` and `chargeFee`. When it has one part and `leftCentavos` is 0, everything in the sheet is as today.
7. With two or more parts and `leftCentavos` 0, the hint under the amount is `Cubre {names}.`, or `Cubre {names} y abona {formatPesos(centavos)} a {name}.` when the last one is not settled. `names` is joined with commas and `y`. With more than three settled, `names` is `{n} pagos`. Ink muted.
8. With `leftCentavos` above 0, the hint is `Son {formatPesos(leftCentavos)} de más. Lo más que puedes registrar aquí es {formatPesos(maxCentavos)}.` in danger ink, and the button is disabled. The old text about `el siguiente pago` goes away.
9. Foot with two or more parts: `{n} pagos liquidados` (`1 pago liquidado`) in success ink, or when the last is not settled `Faltan {its need minus its centavos} de {name}`. `Dar por pagado con este monto` appears only with one part, as today.
10. Saving with two or more parts calls `registerPayments`, with one `requestId` per part. The ids live in state and follow the rule of today: the same ids for an immediate retry of the same data, new ones when anything changed after a failure. When an error comes back with `registered` above 0, the error is shown and the save button stays disabled. With one part it calls `registerPayment` as today.
11. Success with several parts: the amount is the whole amount; the line says `{name} · {names of rule 7} · {method label}`; the line of what is missing refers to the last part when it is not settled; instead of one `Ver recibo` there is one line link per settled part: `Recibo de {obligationName}`.

## Done when
- `yarn -s vitest run lib/pay-split.test.ts` passes
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint lib/pay-split.ts lib/pay-split.test.ts "app/(app)/cobranza" "app/(app)/_components"` passes

## If blocked
Append to docs/spec/BLOCKED.md and stop.
