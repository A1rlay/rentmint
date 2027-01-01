# T-025 — The same word never shows two amounts
**Depends on:** T-013     **Layer:** frontend     **Size:** M     **Owner:** lead

## Goal
In Cobranza, `Vencido` is one amount everywhere, and money registered today is visible at once under a name that says what it is.

## Files
| Path | Action | Must export |
|---|---|---|
| lib/queue.ts, lib/queue.test.ts | EDIT: the overdue rows | |
| lib/dal.ts | EDIT: one new function in `payments` | |
| app/(app)/dashboard/page.tsx | EDIT: rules 4 to 6 | |
| app/(app)/dashboard/_components/queue-row.tsx | EDIT: rule 3 | |
| app/(app)/dashboard/_components/month-panel.tsx | EDIT: rule 5 | |
| app/globals.css | EDIT: append the block in Exact values at the end | |

## Spec
1. In `buildQueue`, an overdue row has `owedCentavos = account.overdueCentavos` and `count = account.overdue.length`. `QueueRow` gets `todayCentavos: number`: `account.dueTodayCentavos` in an overdue row, 0 in the others. So the sum of the `Vencidos` group is the `Vencido` figure of the month panel.
2. Tests: a customer with 3 overdue of 150000 and one due today of 150000 is one overdue row with `owedCentavos` 450000, `count` 3 and `todayCentavos` 150000. Existing tests that expected the old sum are corrected and listed in CHOICES.
3. In `QueueRowItem`, kind overdue, when `todayCentavos > 0` the note starts with `Hoy vence otro de {formatPesos(todayCentavos)} · ` before the reminder note.
4. New `payments.receivedSince(from: Date): Promise<{ id: string; paymentId: string; tenantId: string; tenantName: string; amountCentavos: number; receivedAt: Date; method: string | null; settled: boolean }[]>` beside `movements`: the same filters (business, not reversed, received from that moment), joined with `tenant` (name) and `rent_payment` (`settled` = `paid_at` is not null), both joins also by business, newest first by `receivedAt` and then by `createdAt`.
5. Month panel: the line under the first figure becomes `de {expected} que vencen en {enero}`. Nothing else changes there.
6. Aside: the panel `Cobrado de {enero}` becomes `Recibido en {enero}`. Its rows are `payments.receivedSince(first moment of this month in TIMEZONE)`, added to the same `Promise.all`: the 6 latest, with the amount in `rm-money` at the right; under the name `{d MMM} · {method label}`, and ` · abono` at the end when it is not settled; link `Recibo` only when settled. The figure of the heading is the sum of every row, not only the 6. The row is a `rm-note` with name and line at the left, and at the right the amount with the link under it. The old calculation from `obligations` goes away.
7. `Contratos por terminar`: `en 1 días` becomes `mañana`.

## Exact values
```css
/* The page takes the focus when a sheet closes and its row is gone; it is a place, not a control. */
#contenido:focus, #contenido:focus-visible { outline: none; }
/* A legend does not take the gap of its grid. */
.rm-sheet__body .rm-legend { margin-bottom: var(--s-2); }
```

## Done when
- `yarn -s vitest run lib/queue.test.ts` passes
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint lib/queue.ts lib/queue.test.ts lib/dal.ts "app/(app)/dashboard"` passes

## If blocked
Append to docs/spec/BLOCKED.md and stop.
