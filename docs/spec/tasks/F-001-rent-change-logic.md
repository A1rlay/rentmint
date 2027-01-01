# F-001 — A new amount applies from a chosen payment: logic and save
**Depends on:** none     **Layer:** lib + action     **Size:** M     **Owner:** lead

## Goal
Saving a new amount changes only the payments from a chosen one onward. Every earlier payment, and every payment with money on it, keeps its amount.

## Read first
- lib/ledger.ts (`obligationsFor`, `obligationName`, `LedgerTenant`, `LedgerRow`, `Obligation`)
- app/(app)/tenants/actions.ts, `updateTenant`
- lib/dal.ts, `materialize` and the type `OpeningRow`
- lib/ledger.test.ts (the `tenant`, `unpaid`, `settled` test helpers to copy)

## Files
| Path | Action | Must export |
|---|---|---|
| lib/rent-change.ts | CREATE | `rentStarts`, `rentStartLabel`, `defaultRentStart`, `planRentChange`, `rentNow`, types `RentChange`, `RentNow` |
| lib/rent-change.test.ts | CREATE | |
| lib/dal.ts | EDIT: add `payments.reprice` right after `materialize` | |
| app/(app)/tenants/actions.ts | EDIT: `updateTenant` only, plus imports | |

## Exact signatures
```ts
export type RentChange = {
  write: { numero: number | null; periodYear: number | null; periodMonth: number | null; dueDate: string; expectedAmountCentavos: number }[];
  reprice: string[];
};
export type RentNow = { centavos: number; next: { centavos: number; from: string } | null };
export function rentStarts(tenant: LedgerTenant, rows: readonly LedgerRow[], today: string): Obligation[];
export function rentStartLabel(o: Obligation, paymentCount: number | null): string;
export function defaultRentStart(starts: readonly Obligation[], today: string): string | null;
export function planRentChange(tenant: LedgerTenant, rows: readonly LedgerRow[], today: string, from: string): RentChange | null;
export function rentNow(tenant: LedgerTenant, rows: readonly LedgerRow[], today: string): RentNow;
```
`lib/rent-change.ts` has no server import: it takes `addMonths` from `date-fns` and `format`, `formatES`, `parseISO` from `@/lib/dates`.

## Spec
1. Private helper `yearAhead(tenant, rows, today)`: `obligationsFor(tenant, rows, far)` where `far` is `today` plus 11 months as `yyyy-MM-dd`. Comment: `state` in this list is measured against `far`, so nothing here may read it.
2. `rentStarts`: the obligations of `yearAhead` after the last one that has `paidAt !== null` or `paidCentavos > 0`. None has money: all of them.
3. `rentStartLabel`: `obligationName(o, paymentCount)`. When `paymentCount !== null` or `o.periodMonth !== null`, followed by ` ({formatES(parseISO(o.dueDate), "d MMM yyyy")})`.
4. `defaultRentStart`: `dueDate` of the first start with `dueDate > today`; else of the last start; `null` when `starts` is empty.
5. `planRentChange`: `null` when no start has `dueDate === from`. Otherwise `write` = every obligation of `yearAhead` with `paymentId === null` and `dueDate < from`, with `expectedAmountCentavos` = its `expectedCentavos`; `reprice` = the `paymentId` of every start with `paymentId !== null` and `dueDate >= from`.
6. `rentNow`: `upcoming` = obligations of `yearAhead` with `paidAt === null` and `dueDate >= today`. With no first one, or when the first one's `expectedCentavos` equals `tenant.rentAmountCentavos`: `{ centavos: tenant.rentAmountCentavos, next: null }`. Otherwise find the first of `upcoming` whose `expectedCentavos` equals the tenant's amount: found → `{ centavos: first.expectedCentavos, next: { centavos: tenant.rentAmountCentavos, from: found.dueDate } }`; not found → `{ centavos: tenant.rentAmountCentavos, next: null }`.
7. `payments.reprice(tenantId: string, ids: string[], expectedAmountCentavos: number): Promise<void>`: returns at once for an empty list; updates `expectedAmountCentavos` and `updatedAt` of `rent_payment` where id is in the list, `tenantId` and `orgId` match, `paidAt` is null and `COALESCE(paid_amount_centavos, 0) = 0`. Doc comment: `New amount for unpaid obligations. One that received money meanwhile keeps its amount.`
8. `updateTenant`: right after `const d = parsed.data;` and before the Group block, compute the change, so a refusal saves nothing:
   - `newAmount = parsePesosToCentavos(d.amountPesos)`; only when it differs from `existing.rentAmountCentavos`:
   - read the rows with `scoped.payments.allForTenant(tenantId)`; `from` = the form's `rentFrom` when it is a non-empty string, else `defaultRentStart(rentStarts(existing, rows, today), today)`;
   - `from === null`: no change object. `planRentChange(...)` returns `null`: return `{ error: "Ese pago ya no se puede cambiar de monto. Recarga la página y elige otra vez desde cuál aplica." }`.
9. Replace the block under the comment "A new rent must not rewrite what is already owed" (its condition and body): when there is a change object, `materialize` its `write` rows with the same late-fee argument as today, then `reprice` its ids with `newAmount`. Keep this before `updateWithPhoto`. New comment: what is due before the chosen payment is written at the old amount first. It now applies to fixed-term customers too.
10. In the audit entry, `next` gains `rentFrom: from` only when there is a change object. Remove imports that end up unused.

## Tests (`today = "2027-01-01"`, monthly, rentSince 2025-01-07, amount 330000, 2025 and 2026 settled), one `it` each
starts run January 2027 through January 2028 and default is `2027-01-07` · label of the first is `Enero 2027 (7 ene 2027)` · December 2026 unpaid: it is a start, default stays `2027-01-07`, and a change from `2027-01-07` writes December at 330000 · change from `2027-03-07` writes January and February at 330000 and reprices nothing · a written unpaid February row is repriced by a change from `2027-01-07`, and not by one from `2027-03-07` · a January with a partial payment is not a start and planning from it gives `null` · `rentNow` with January and February written at 330000 and the tenant at 360000 gives 330000 now and 360000 from `2027-03-07` · `rentNow` without a pending change gives `next: null` · weekly customer: every start is later than the last paid one and planning from the second writes the first · fixed-term customer (3 rows, first paid): change from the third writes nothing and reprices only the third.

## Done when
- `yarn -s tsc --noEmit` prints nothing outside `.next/`
- `yarn -s eslint lib/rent-change.ts lib/rent-change.test.ts lib/dal.ts "app/(app)/tenants/actions.ts"` has no errors
- `yarn -s vitest run lib/rent-change.test.ts lib/ledger.test.ts` passes

## If blocked
Append to docs/spec/BLOCKED.md and stop.
