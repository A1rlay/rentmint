# T-024 — "Paga a tiempo" counts what is overdue
**Depends on:** T-014, T-017     **Layer:** frontend     **Size:** S     **Owner:** lead

## Goal
A customer who owes three payments no longer reads 100%, and `Próximo pago` is never a date in the past.

## Files
| Path | Action | Must export |
|---|---|---|
| lib/ledger.ts | EDIT: how `punctuality` is calculated, and its comment | |
| lib/ledger.test.ts | EDIT | |
| app/(app)/tenants/page.tsx | EDIT: rules 3 and 4 | |
| app/(app)/reports/page.tsx | EDIT: one text | |
| docs/spec/reference/contracts.md | EDIT: the line that defines `punctuality`, when there is one | |

## Spec
1. `punctuality` = obligations paid on time / (obligations paid, on time or late, plus overdue obligations), as a whole percent rounded as today. An overdue obligation is one with a balance and a due date before today; one with a partial payment counts as overdue too. `opening` obligations never count. When the divisor is 0 it is null.
2. Tests: 18 on time and 3 overdue gives 86; 2 on time, 1 late and 1 overdue gives 50; nothing paid and 1 overdue gives 0; nothing paid and nothing overdue gives null; an obligation due today and unpaid does not count. Existing tests whose number changes because of rule 1 are corrected, and listed in CHOICES.
3. In the directory, `next` is the due date of the first obligation with `paidAt === null` and `dueDate >= today`; without one, `Sin pagos pendientes` when nothing is overdue, else `—`.
4. In the directory, the heading of the last column is `Pago` for every kind of business.
5. In the reports, `Pagos hechos a tiempo` becomes `Pagos a tiempo`.

## Done when
- `yarn -s vitest run lib/ledger.test.ts lib/report-data.test.ts` passes
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint lib/ledger.ts lib/ledger.test.ts "app/(app)/tenants/page.tsx" "app/(app)/reports/page.tsx"` passes

## If blocked
Append to docs/spec/BLOCKED.md and stop.
