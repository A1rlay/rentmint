# T-013 — Cobranza, the first screen
**Depends on:** T-011, T-012     **Layer:** frontend     **Size:** M     **Owner:** lead

## Goal
The owner opens the app and sees who owes, how much and since when, in the order to collect, with the two actions beside each person.

## Read first
- docs/spec/mock/index.html lines 637 to 650, 770 to 797 (markup of this screen). Never read line 5.
- lib/month.ts, lib/queue.ts, lib/money.ts, lib/pay-target.ts (types and signatures)
- docs/spec/reference/contracts.md §Data layer additions

## Files
| Path | Action | Must export |
|---|---|---|
| app/(app)/dashboard/page.tsx | REPLACE the whole content | default page, `metadata` |
| app/(app)/dashboard/_components/month-panel.tsx | CREATE | default `MonthPanel` |
| app/(app)/dashboard/_components/queue-row.tsx | CREATE | default `QueueRowItem` |
| app/(app)/dashboard/_components/claim-card.tsx | CREATE | default `ClaimCard` |
| app/(app)/dashboard/_components/reject-button.tsx | CREATE | default `RejectButton` |
| app/(app)/dashboard/_components/dashboard-controls.tsx | DELETE | |
| app/globals.css | EDIT: append the block in Exact values at the end | |

## Spec
1. Server component. `metadata.title` = `Cobranza · RentMind`. Load in ONE `Promise.all`: `tenants.list()`, `payments.forActiveTenants()`, `groups.list()`, `reminders.lastByTenant()`, `paymentReports.pending()`, `leases.endingBy(today plus 60 days)`. Then one `accountFor` per customer. No query inside a loop.
2. Head: `Cobranza`, under it the date `EEEE d 'de' MMMM` with its first letter in upper case. Action: `rm-btn rm-btn--line` link to `/tenants/new` with icon `nuevo` and the text `copy.addCustomer`.
3. With no customers at all: no month and no sequence, one `rm-panel rm-empty` with the drawing of rule 11, `copy.emptyTitle`, `copy.emptyHint` and a primary link `copy.addCustomer`.
4. `MonthPanel`, props `{ strip: MonthStrip; customer: string; customerPlural: string }`, draws it as mock lines 771 to 779. It has no hooks, no `async` and no server import, so server and client components can both use it. Headings `Cobrado de {enero}` and `Vencido`. Under the first, `de {expected} esperados`. Under the second, `{n} {customerPlural}, {m} pagos` with singulars `copy.customer` and `pago`; when nothing is overdue the amount is `$0` without the danger ink and the text is `Nadie está atrasado`. The progress bar's `scaleX` is collected / expected, 0 when expected is 0.
5. Bars: height = amount / (largest total of a day or of one `before` bar) × 80 percent, at least 3 percent. `data-s` of state `due` is empty. Label over a cell: the initials when the cell has one person, else the number of different people. Cells before the month with no bars stay empty; with no `before` bars at all, leave out those four columns and the gap column from both grids, and give both grids the attribute `data-plain=""`. Both grids always get the inline style `{ "--days": {number of days} } as CSSProperties`; the columns themselves come from the block in Exact values.
6. Tooltip (`data-tip`) of a cell, one block per person, blocks separated by a blank line, at most 5 and then `y {n} más`: name, a line break, then `Pagado`, `Dice que ya pagó`, `Vence hoy`, `Vence el {d MMM}` or `Venció el {d MMM}`, then ` · {amount}`. `data-tip-side="left"` for the `before` cells and days 1 to 8, `"right"` from day 24 on.
7. Axis: `Hoy` under today; 5, 10, 15, 20, 25 and the last day, without any that is today or one day beside it. The plot has `role="img"` and `aria-label` `Pagos de {enero} por día. {overdue} vencidos.` The legend lists only the states that are drawn, in the order Cobrado, Por confirmar, Hoy, Falta, Vencido.
8. Sequence, groups in this order, each only when it has rows:

| Heading | tone | Right side | Rows |
|---|---|---|---|
| Por confirmar | info | number of reports | `ClaimCard` |
| Vencidos | danger | sum of `owedCentavos` | `queue.overdue` |
| Hoy | warning | sum | `queue.today` |
| Próximos 7 días | neutral, `data-size="sm"` | sum | `queue.week` |
| Más adelante | neutral, `data-size="sm"` | sum | `queue.later`, inside `<details className="rm-panel rm-more">` |

9. The summary of Más adelante: the first two names joined with `y`; with more than two, `{a}, {b} y {n} más`.
10. `QueueRowItem`: name links to `/tenants/{id}`; second line is the address, or the group's name without one; amount `formatPesos(owedCentavos)`. Reason and note:
   - overdue, count 1: `{obligationName} · venció hace {n} días` (`venció ayer` when 1). Count above 1: `{count} pagos · el más viejo venció hace {n} días`. Ink danger.
   - today: `{obligationName} · vence hoy`. Ink warning.
   - others: `{EEEE d 'de' MMMM}` of the due date, first letter upper case, no ink; note `En {n} días` or `Mañana`, followed by ` · {obligationName}`.
   - note for overdue and today: `Le recordaste hoy`, `Le recordaste ayer`, `Le recordaste el {d MMM}` or `Sin recordatorio todavía`.
   - Buttons `RemindButton` and `PayButton` with `payTarget(…)`.
11. When there are customers and no reports, overdue or today rows, the first group is `Hoy` with tone success, no sum, and the empty box of mock line 788: `Nadie te debe hoy`; `El siguiente es {name}, el {EEEE d 'de' MMMM}.`, or `No hay pagos pendientes.` without a next one.
12. `ClaimCard` props: the report, its customer's `PayTarget`, today. Title `{name} dice que ya pagó`; second line address. Facts: Monto, Fecha (`d MMM`), Método (label as in the sheet), and Referencia when it has one. Buttons `RejectButton` and a primary `PayButton` labelled `Confirmar`, with `report`, which opens the sheet filled in.
13. `RejectButton` (client): `No me llegó`, asks with `useConfirm`: title `¿No te llegó este pago?`, message `{name} verá en su página que no lo encontraste y podrá avisarte de nuevo.`, confirm label `No me llegó`. Then `rejectReport`; an error goes to a toast.
14. Aside, each panel only when it has rows:
   - `Contratos por terminar`, right `60 días`. Row: initials, name (link to `/tenants/{id}?tab=contrato`), `{d 'de' MMMM}, en {n} días`, `Termina hoy`, or `Terminó el {d 'de' MMMM}` in danger ink; and a quiet link `Renovar` to the same place.
   - `Cobrado de {enero}`: the 6 latest obligations with `paidAt` in this month, latest first, state not `opening`. Row: initials, name, `{d MMM} · {method label}`, link `Recibo` to `/recibo/{paymentId}` in a new tab. Right of the heading, the sum of every one of them in success ink.
15. When the aside has no panels, `rm-work` holds only the sequence and gets the inline style `gridTemplateColumns: "minmax(0, 1fr)"`.
16. Method labels: `methodLabel` of lib/money.ts; null is left out with its separator.

## Exact values
```css
/* The month strip has as many columns as the month has days. */
.rm-strip__plot, .rm-strip__axis { grid-template-columns: repeat(4, minmax(0, 1.3fr)) 10px repeat(var(--days, 31), minmax(0, 1fr)); }
.rm-strip__plot[data-plain], .rm-strip__axis[data-plain] { grid-template-columns: repeat(var(--days, 31), minmax(0, 1fr)); }
```
The inline percentages of rule 5, the `scaleX` of rule 4 and the inline column of rule 15 are allowed: they are data, not design values.

## Done when
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint "app/(app)/dashboard"` passes
- `curl -s -o /dev/null -w "%{http_code}" http://localhost:3100/dashboard` prints 307 (it asks for a session and does not crash)

## If blocked
Append to docs/spec/BLOCKED.md and stop.
