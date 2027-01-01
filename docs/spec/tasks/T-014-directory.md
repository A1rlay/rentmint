# T-014 — The directory of customers
**Depends on:** T-013     **Layer:** frontend     **Size:** S     **Owner:** lead

## Goal
The owner finds any customer by name, address, group or state, and sees at a glance how each one is doing.

## Read first
- docs/spec/mock/index.html lines 652 to 662, and 790 (`directory`). Never read line 5.
- app/(app)/dashboard/page.tsx (the same loading pattern), lib/ledger.ts: `Account`, lib/money.ts

## Files
| Path | Action | Must export |
|---|---|---|
| app/(app)/tenants/page.tsx | CREATE | default page, `metadata` |
| app/(app)/tenants/_components/directory.tsx | CREATE | default `Directory`, type `DirectoryRow` |
| app/(app)/tenants/archived/page.tsx | EDIT: the back link only | |

## Spec
1. The page (server) loads in one `Promise.all`: `tenants.list()`, `payments.forActiveTenants()`, `groups.list()`, `tenants.listArchived()`, `paymentReports.pending()`. `metadata.title` = `Clientes · RentMind`.
2. Head: the plural of `copyFor` with its first letter in upper case; under it `{n} activos`, and when there are archived ones ` · ` and a `rm-link` `{m} archivados` to `/tenants/archived` (`1 activo`, `1 archivado`). Action: primary link to `/tenants/new`, icon `nuevo`, text `copy.addCustomer`.
3. `DirectoryRow = { id; name; subject: string; group: string | null; tone: "danger" | "warning" | "info" | "success" | "neutral"; status: string; owes: boolean; next: string; onTime: number | null; paidCount: string; amount: string }`, built on the server so the browser receives no accounts.
4. Status, first match: a pending report: info `Por confirmar`; overdue: danger `Debe {n} pagos` (`Debe 1 pago`); due today: warning `Vence hoy`; no `next`: success `Liquidado`; else neutral `Al corriente`. `owes` is true for danger and warning, and for info when something is overdue or due today.
5. `next`: the due date of `account.next` as `d MMM`, or `Sin pagos pendientes`. `onTime` = `account.punctuality`. `paidCount`: with `progress`, `{paid} de {total}`, else empty. `amount` = `formatPesos(rentAmountCentavos)`.
6. `Directory` (client) has the three tools of the mock: the search (`Buscar por nombre o dirección`, matches name, subject and group, ignoring case and accents), `Todos` / `Deben` / `Al corriente` (the last shows `owes === false`), and the group select with `Todos los grupos`, each group, and `Sin grupo`; the select only when there is at least one group. Filters work in the browser with no navigation.
7. Columns as the mock: customer, `Grupo`, `Estado`, `Próximo pago`, `Paga a tiempo`, and `copy.amountLabel`. `Paga a tiempo`: the `rm-meter` with `onTime` percent and `{onTime}%`; when null, `Sin historial` in `rm-muted` and no meter. On a narrow screen that column shows the same.
8. Rows are ordered by name (`localeCompare` with `es`). The whole row is the link (the style does it).
9. No result: inside the panel, a `rm-empty` with `Nadie coincide con tu búsqueda` and a quiet button `Quitar filtros` that clears the three.
10. No customers at all: no tools, one `rm-panel rm-empty` with `copy.emptyTitle`, `copy.emptyHint` and the primary link.
11. Archived page: its back link goes to `/tenants` and its text is the plural of `copyFor` with its first letter in upper case.

## Done when
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint "app/(app)/tenants/page.tsx" "app/(app)/tenants/_components/directory.tsx" "app/(app)/tenants/archived/page.tsx"` passes

## If blocked
Append to docs/spec/BLOCKED.md and stop.
