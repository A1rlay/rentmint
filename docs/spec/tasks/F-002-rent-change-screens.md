# F-002 — A new amount applies from a chosen payment: screens
**Depends on:** F-001 (may be in progress in the same folder; code against its signatures)     **Layer:** frontend     **Size:** M     **Owner:** lead

## Goal
The edit form asks from which payment a new amount applies, and the screens show today's amount and the one that is coming.

## Read first
- docs/spec/tasks/F-001-rent-change-logic.md §Exact signatures
- app/(app)/tenants/_components/tenant-form.tsx

## Files
| Path | Action | Must export |
|---|---|---|
| app/(app)/tenants/_components/tenant-form.tsx | EDIT | |
| app/(app)/tenants/[id]/edit/page.tsx | EDIT | |
| app/(app)/tenants/[id]/page.tsx | EDIT: `amountLine` only | |
| app/(app)/tenants/page.tsx | EDIT: `amount` of the row only | |
| app/(app)/tenants/[id]/export/route.ts | EDIT: the `Monto por pago` line only | |
| app/portal/[token]/page.tsx | EDIT: the `Pago` value only | |

## Spec
1. Edit page: also load `scoped.payments.allForTenant(id)` in the `Promise.all`. `starts = rentStarts(tenant, payments, todayMX())`. Pass to the form `rentStarts={starts.map((o) => ({ dueDate: o.dueDate, label: rentStartLabel(o, tenant.paymentCount) }))}` and `defaultRentStart={defaultRentStart(starts, today)}`.
2. Form: optional props `rentStarts?: { dueDate: string; label: string }[]` (default `[]`) and `defaultRentStart?: string | null`. State `rentFrom`, starting at `defaultRentStart ?? ""`.
3. `newAmount`: when `defaultValues` exists, the parsed `amount` in centavos if it parses, is above zero and differs from `defaultValues.rentAmountCentavos`; else `null` (`parsePesosToCentavos` throws on bad text).
4. When `newAmount !== null` and `rentStarts.length > 0`, render right after the grid that holds the amount and the date, still inside the fieldset:
   `div.rm-field` with
   - `label` for `rentFrom`: `¿Desde qué pago aplica el nuevo monto?`
   - `select#rentFrom name="rentFrom" className="rm-input rm-select"`, controlled by `rentFrom`, `aria-describedby="rentFrom-hint"`, one option per start (value `dueDate`, text `label`)
   - `p#rentFrom-hint className="rm-small rm-muted" role="status"`: `Ese pago y los siguientes serán de {formatMXN(newAmount)}. Los anteriores se quedan como están.`
5. `<SchedulePreview>` renders only when there is no `defaultValues`: an existing customer's plan is on their page, and this preview would show past months at the new amount.
6. Customer page: `const rent = rentNow(tenant, payments, today)`. `amountLine` = `{formatPesos(rent.centavos)} {cadence(...)}` and, when `rent.next` exists, ` · {formatPesos(rent.next.centavos)} desde el {formatES(parseISO(rent.next.from), "d 'de' MMMM")}`.
7. Customer list: `amount` = `formatPesos(rentNow(tenant, paymentsByTenant.get(tenant.id) ?? [], today).centavos)`.
8. Export: the line uses `formatMXN(rentNow(tenant, payments, todayMX()).centavos)`.
9. Portal: `paymentRhythm` gets `formatPesos(rent.centavos)` with `rent = rentNow(tenant, payments, today)`; when `rent.next` exists, the same ` · … desde el …` text as in 6 follows it inside the `dd`.

## Done when
- `yarn -s tsc --noEmit` prints nothing outside `.next/`
- `yarn -s eslint` on the six files has no errors

## If blocked
Append to docs/spec/BLOCKED.md and stop.
