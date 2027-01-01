# T-017 — Reports
**Depends on:** T-006, T-013     **Layer:** frontend     **Size:** S     **Owner:** lead

## Goal
The owner sees what came in each month against what was expected, how old the debt is, and who pays on time.

## Read first
- docs/spec/mock/index.html lines 687 to 694, and `bars`, `aging`, `punct` at 797 to 799. Never read line 5.
- lib/report-data.ts, lib/ledger.ts: `Account`, lib/money.ts

## Files
| Path | Action | Must export |
|---|---|---|
| app/(app)/reports/page.tsx | REPLACE the content | default page, `metadata` |

## Spec
1. Server component. One `Promise.all`: `tenants.list()`, `payments.forActiveTenants()`, `payments.movements(from)` with `from` = `fromZonedTime` of the first day, 11 months back, at 00:00 in `TIMEZONE`. `metadata.title` = `Reportes · RentMind`.
2. Head: `Reportes`; under it `{MMM yyyy} a {MMM yyyy}` of the 12 months, first letter upper case. Action: line link `Descargar CSV` to `/reports/csv`, icon `bajar`, attribute `download`.
3. First panel: `Cobrado en 12 meses`, the sum of `collectedCentavos`, `de {sum of expected} esperados`; legend `Cobrado`, `Esperado`. The mock's bars, with `rows = monthly(…)` and `max` = the largest of every collected and expected (at least 1). Each column: the outer bar is the larger of collected and expected, as a percent of `max`; the inner one is collected as a percent of the outer. Both 0: the outer bar has 0 height.
4. Tooltip of a column: `{MMMM yyyy}: {collected} de {expected}` and, when collected is lower, a line break and `Faltan {difference}`. Sides: first four `left`, last four `right` (with two, the tooltip makes a phone scroll sideways). Under each column `MMM` and the collected amount as the mock.
5. After the chart, a visually hidden table (`sr-only`) with caption `Cobrado y esperado por mes` and the columns Mes, Cobrado, Esperado. The drawing is `aria-hidden="true"`.
6. `Vencido por antigüedad`, right the sum in danger ink (`$0` without it): the 4 buckets with the labels `1 a 30 días`, `31 a 60 días`, `61 a 90 días`, `Más de 90 días`; beside the label, in `rm-muted`, `{n} {customer or customerPlural}` when above 0; bar width = bucket / total. With nothing overdue, one line: `Nadie está atrasado.`
7. `Quién paga a tiempo`, right `Pagos hechos a tiempo`: customers whose `punctuality` is not null, highest first, then by name; name linked to `/tenants/{id}`, meter, `{p}%`. Without any: `Se llena cuando registres los primeros pagos.`
8. No customers at all: head without the action and one `rm-panel rm-empty`: `Aún no hay nada que reportar`, `Aquí verás cuánto entra cada mes y quién paga a tiempo.`, primary link `copy.addCustomer`.

## Done when
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint "app/(app)/reports"` passes

## If blocked
Append to docs/spec/BLOCKED.md and stop.
