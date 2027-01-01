# T-002 — One answer for what each customer owes
**Depends on:** T-001     **Layer:** logic     **Size:** S     **Owner:** lead

## Goal
`lib/ledger.ts` turns a customer and their payment rows into obligations and an account summary, for every frequency, and its tests pass.

## Read first
- docs/spec/reference/contracts.md §lib/ledger.ts (copy the types exactly)
- lib/schedule.ts (`buildSchedule`, `Frequency`) and lib/dates.ts (`dueDateFor`, `wasOnTime`, `isLateFeeDue`, `computeLateFee`, `parseISO`, `differenceInCalendarDays`, `format`)

## Files
| Path | Action | Must export |
|---|---|---|
| lib/ledger.ts | CREATE | everything in §lib/ledger.ts |
| lib/ledger.test.ts | CREATE | |

## Spec
1. `import type` for `Tenant` and `RentPayment` from `@/lib/db/schema`. Never import `@/lib/db` (it is server-only). Never call `todayMX()` or `new Date()` without arguments.
2. **Fixed term** (`paymentCount !== null`): obligations are exactly the rows. No rows: empty list.
3. **Perpetual, frequency `MENSUAL`**: one obligation per calendar month from the month of `rentSince` to the month after `today`, both included. A row with the same `periodYear` and `periodMonth` supplies the values; otherwise a virtual one: `paymentId null`, `numero null`, the year and month, `dueDate = dueDateFor(rentSince, year, month)`, `expectedCentavos = rentAmountCentavos`, zeros and nulls for the rest. Rows outside that range are included too.
4. **Perpetual, any other frequency**: `buildSchedule({ frequency, anchorDayA, anchorDayB, count: null, amountCentavos: rentAmountCentavos, firstDueDate, through: <today + 40 days> })` (pass `undefined` for a null anchor). Keep every installment due on or before today and the first one after it. Match rows by `numero`; unmatched installments are virtual with that `numero` and null period. Rows that match no installment are included too.
5. Values from a row: `dueDate = String(row.dueDate)`, `paidCentavos = row.paidAmountCentavos ?? 0`, `paidAt` as a `Date` or null, `method = row.paymentMethod`, `reference = row.paymentReference`.
6. `owedCentavos`: 0 when `paidAt` is set, otherwise `Math.max(expected + lateFee - paid, 0)`.
7. `state`, first match wins: `paidAt` set and `method === "opening"` gives `opening`; `paidAt` set gives `settled` when `wasOnTime(dueDate, paidAt)` and `settled-late` otherwise; `paidCentavos > 0` gives `partial`; `dueDate < today` gives `overdue`; `dueDate === today` gives `today`; else `upcoming`.
8. Sort by `dueDate`, then by `numero ?? 0`.
9. `accountFor`: as the type comments say. "Unsettled" is `paidAt === null`. `overdueCentavos`, `dueTodayCentavos` and `laterCentavos` are sums of `owedCentavos`. A partial that is past due is in `overdue`. `punctuality = Math.round(100 * settledOnTime / (settledOnTime + settledLate))`. `progress.paid` counts obligations with `paidAt`; `progress.total` is `paymentCount`. `daysUntilNext = differenceInCalendarDays(parseISO(next.dueDate), parseISO(today))`.
10. `lateFeeOn`: `o.lateFeeCentavos` when `o.paidAt` is set or `o.lateFeeCentavos > 0`; 0 when `!isLateFeeDue(o.dueDate, tenant.lateFeeGraceDays ?? 0, receivedOn)`; else `computeLateFee(o.expectedCentavos, String(tenant.lateFeePercent ?? "0"))`.
11. `obligationName`, first match wins: `paymentCount !== null && numero !== null` gives `Pago 19 de 78`; `periodYear` and `periodMonth` set gives `Enero 2027` (Spanish month, capital first letter); else `Pago del 11 dic 2026` (`formatES(parseISO(dueDate), "d MMM yyyy")`).

## Tests (vitest, `today = "2027-01-01"`), one `it` each
- Monthly rent 8500.00 since 2025-06-28, rows paid up to October 2026: overdue is November and December, `overdueCentavos` 1700000, January and February are virtual and not overdue, `laterCentavos` null.
- Same tenant, December has a partial of 300000: `overdueCentavos` 1400000 and that state is `partial`.
- Due today: rentSince 2026-02-01, all of 2026 paid: `dueTodayCentavos` equals the rent, `overdue` is empty, `daysUntilNext` 0.
- Fixed weekly plan of 78 from 2026-08-07, 18 paid on time, number 19 with a partial: `progress` 18 of 78, `next.numero` 19, overdue numbers 19, 20 and 21, number 22 is due today, `laterCentavos` is 56 payments.
- Perpetual weekly (`paymentCount` null, `SEMANAL`, first due 2026-12-04, no rows): numbers 1 to 4 overdue, number 5 is due today.
- `opening` rows count in `progress` but not in `punctuality`.
- Late fee: 5 percent, 3 grace days, due 2026-12-28: 0 when received 2026-12-31, 5 percent when received 2027-01-01.
- Fixed plan fully paid: `next` null, `overdueCentavos` 0.
- Month-end clamp: rentSince 2026-08-31, November obligation is due 2026-11-30.
- `obligationName` for its three shapes.

## Done when
- `yarn -s vitest run lib/ledger.test.ts` passes
- `yarn -s tsc --noEmit` and `yarn -s eslint lib/ledger.ts lib/ledger.test.ts` pass

## If blocked
Append to docs/spec/BLOCKED.md and stop. If an expected number in a test seems wrong, that is a block: do not change the number.
