# T-012 — The data of the month strip
**Depends on:** T-002     **Layer:** logic     **Size:** S     **Owner:** lead

## Goal
One pure function turns every customer's account into the bars and figures of the current month.

## Read first
- lib/ledger.ts: `Obligation`, `Account`

## Files
| Path | Action | Must export |
|---|---|---|
| lib/month.ts | CREATE | types and `monthStrip` below |
| lib/month.test.ts | CREATE | |

## Exact values
```ts
export type BarState = "paid" | "claim" | "today" | "late" | "due";
export type Bar = { state: BarState; centavos: number; people: { name: string; dueDate: string; centavos: number }[] };
export type MonthItem = { tenantId: string; name: string; account: Account; claimed: boolean };
export type MonthStrip = {
  year: number; month: number;          // month 1 to 12
  today: number;                        // day of the month
  before: Bar[];                        // at most 4, all "late", from before this month
  days: Bar[][];                        // one list per day of the month; index 0 is day 1
  collectedCentavos: number; expectedCentavos: number;
  overdueCentavos: number; overduePeople: number; overdueCount: number;
};
export function monthStrip(items: readonly MonthItem[], today: string): MonthStrip;
```

## Spec
1. Obligations in state `opening` are ignored everywhere.
2. An obligation due this month gives: when `paidAt` is not null, a part `paid` of `paidCentavos`; otherwise a part `paid` of `paidCentavos` when that is above 0, and a part of `owedCentavos` whose state is `claim` when `claimed` and it is the account's `next`, else `late` when `dueDate < today`, `today` when equal, `due` when later. Parts of 0 are dropped.
3. In each day, parts of the same state become one `Bar`: `centavos` is the sum, `people` the parts in order of amount, largest first. Bars of a day are ordered paid, claim, today, due, late.
4. `before`: one part per unsettled obligation due before the first day of this month, with `owedCentavos`. With 4 or fewer, one bar each, oldest first, then by name. With more, group them by customer, keep the 3 customers who owe most as one bar each (largest first) and join everyone else in a fourth bar. A customer claimed as paid is still `late` here.
5. `collectedCentavos` = sum of `paidCentavos` of the obligations due this month. `expectedCentavos` = that plus their `owedCentavos`.
6. `overdueCentavos` = sum of `account.overdueCentavos`; `overduePeople` = accounts with at least one overdue; `overdueCount` = sum of `account.overdue.length`.
7. Tests, with today `2027-01-15`, accounts built by `accountFor` from small tenants: a full payment due the 5th is one `paid` bar on index 4; a partial 300000 of 850000 due the 10th gives `paid` 300000 and `late` 550000 on index 9; due the 15th is `today`; due the 20th is `due`, and `claim` when claimed; two customers due the same day with the same state give one bar with two people and the summed amount; 4 old obligations give 4 bars and 5 from 5 customers give 4 bars whose last has 2 people; January has 31 days and, with today `2027-02-10`, `days` has 28; the collected and expected sums of these cases; an `opening` row adds nothing.

## Done when
- `yarn -s vitest run lib/month.test.ts` passes
- `yarn -s tsc --noEmit` and `yarn -s eslint lib/month.ts lib/month.test.ts` pass

## If blocked
Append to docs/spec/BLOCKED.md and stop.
