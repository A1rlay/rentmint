# T-007 — Late starters, and the late fee in the reminder
**Depends on:** T-002, T-003     **Layer:** logic     **Size:** S     **Owner:** lead

## Goal
A customer whose first payment is far ahead has it as an upcoming obligation, and the reminder states the late fee that would be charged.

## Files
| Path | Action | Must export |
|---|---|---|
| lib/ledger.ts | EDIT: `monthlyBases`, `openEndedBases` | |
| lib/ledger.test.ts | EDIT: add tests | |
| lib/queue.ts | EDIT: `reminderText` | |
| lib/queue.test.ts | EDIT | |

## Spec
1. `monthlyBases`: the last month is the later of the month after `today` and the month of `rentSince`.
2. `openEndedBases`: `through` is the later of today plus 40 days and `firstDueDate`.
3. `reminderText` gets the required parameter `lateFeeCentavos: number`. Only when something is overdue and it is above 0, after the sentence add one space and `Con el recargo por atraso son {total + lateFeeCentavos}.`
3b. Remove `paymentCount` from the parameters of `reminderText`: nothing uses it.
4. Tests to add: monthly rent since 2027-03-05 gives one obligation, due 2027-03-05, `daysUntilNext` 63; weekly without end from 2027-04-02 gives one obligation due that day; a reminder with a fee of 42500 on one overdue payment of 850000 contains `Con el recargo por atraso son $8,925.00.`; with fee 0 it does not contain `recargo`. Pass `lateFeeCentavos: 0` in the existing reminder tests.

## Done when
- `yarn -s vitest run lib/ledger.test.ts lib/queue.test.ts` passes
- `yarn -s tsc --noEmit` and `yarn -s eslint` on the four files pass

## If blocked
Append to docs/spec/BLOCKED.md and stop.
