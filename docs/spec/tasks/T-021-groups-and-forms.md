# T-021 — The small pages in the same look
**Depends on:** T-018     **Layer:** frontend     **Size:** M     **Owner:** lead

## Goal
Empty, error, loading, archived and admin pages use the same headings, panels and buttons as the finished screens. Grupos is already done.

## Read first
- docs/spec/reference/design-system.md §Classes
- app/rm.css: the parts "Text and small parts", "Buttons", "Shell", "Fields"
- app/(app)/reports/page.tsx (an example of the finished look)

- app/(app)/groups/page.tsx and app/(app)/groups/_components/ui.ts (the finished look of a list and the class of each button)

## Files
| Path | Action | Must export |
|---|---|---|
| app/(app)/groups/not-found.tsx | EDIT: markup, classes and the texts of rule 10 | |
| app/(app)/groups/error.tsx | EDIT: markup, classes and the texts of rule 10 | |
| app/(app)/not-found.tsx | EDIT: markup, classes and the texts of rule 10 | |
| app/(app)/error.tsx | EDIT: markup, classes and the texts of rule 10 | |
| app/(app)/loading.tsx | EDIT: markup, classes and the texts of rule 10 | |
| app/_components/error-state.tsx | EDIT: markup, classes and the texts of rule 10 | |
| app/(app)/tenants/new/page.tsx | EDIT: markup, classes and the texts of rule 10 | |
| app/(app)/tenants/[id]/edit/page.tsx | EDIT: markup, classes and the texts of rule 10 | |
| app/(app)/tenants/archived/page.tsx | EDIT: markup, classes and the texts of rule 10 | |
| app/(app)/tenants/archived/_components/restore-button.tsx | EDIT: markup, classes and the texts of rule 10 | |
| app/(app)/tenants/[id]/_components/archive-button.tsx | EDIT: markup, classes and the texts of rule 10 | |
| app/(app)/admin/cuentas/page.tsx | EDIT: markup, classes and the texts of rule 10 | |
| app/pendiente/page.tsx | EDIT: markup, classes and the texts of rule 10 | |
| app/not-found.tsx | EDIT: markup, classes and the texts of rule 10 | |
| app/portal/[token]/loading.tsx | EDIT: markup, classes and the texts of rule 10 | |

## Spec
1. Only markup and classes change. No text, name, action, query, test id, validation or state changes, except what this card names.
2. Page heading: `header.rm-head` with `h1.rm-h1` and, under it, the sentence in `rm-muted`. Delete the links that go back to `Inicio`: the navigation is always on screen. Keep the links that go back to a parent (a group to Grupos, the archive to the customers, the form to its customer).
3. Page width: forms and single-column pages `max-w-3xl`, lists `max-w-5xl`; none has `mx-auto`. `pendiente` and `not-found` stay centred.
4. Cards (`app-card`, or border + background + radius) become `rm-panel rm-panel--pad`, without a border. A list of cards becomes one `rm-panel` with rows separated by a line, as `rm-row` or `rm-note`.
5. Inputs, selects and textareas take `rm-input` (`rm-select` for a select; a textarea adds `py-3`); label and input sit in `rm-field`. Hints are `rm-small rm-muted`. Errors `rm-error`.
6. Buttons: main action of the page or form `rm-btn rm-btn--primary`; other actions `rm-btn rm-btn--line`; small ones in rows `rm-btn rm-btn--quiet`; destructive ones add `rm-ink-danger`. Links inside text `rm-link`.
7. Status pills (`badge-*`) become `rm-status` with the matching `data-tone`: paid success, late caution, overdue danger, warning warning, pending neutral.
8. Headings inside a panel are `rm-h2`.
9. `rm-panel--pad` and `rm-field` put no space between siblings: every form and every panel with several children takes `grid gap-4`, and a lone button takes `justify-self-start`. Keep the spacing the old markup had between blocks unless a grid replaces it.
10. Texts that change, and no other: `Ir al inicio` and `Volver al inicio` become `Ir a Cobranza` in the files under app/(app)/. In restore-button `volvió a tu inicio` becomes `volvió a tu lista`. In archive-button `en tu inicio` becomes `en tu lista`. In archived/page `de tu inicio` becomes `de tu lista`. app/not-found.tsx keeps its text.
11. `groups/not-found`, `(app)/not-found`: centred text without a panel, `rm-h1`, the sentence in `rm-muted`, the link as `rm-btn rm-btn--primary`. `error-state` keeps `role`, `data-tone`, `tone-surface` and its props; only its button becomes `rm-btn rm-btn--primary`, and the `secondary` links `rm-link`.
12. The two `loading` files keep their shapes; only `app-card` becomes `rm-panel rm-panel--pad`.

## Done when
- `yarn -s tsc --noEmit` prints no error in the files of this card (another card may be moving files of the public page at the same time)
- `yarn -s eslint "app/(app)/groups/not-found.tsx" "app/(app)/groups/error.tsx" "app/(app)/not-found.tsx" "app/(app)/error.tsx" "app/(app)/loading.tsx" "app/_components/error-state.tsx" "app/(app)/tenants/new/page.tsx" "app/(app)/tenants/[id]/edit/page.tsx" "app/(app)/tenants/archived/page.tsx" "app/(app)/tenants/archived/_components/restore-button.tsx" "app/(app)/tenants/[id]/_components/archive-button.tsx" "app/(app)/admin/cuentas/page.tsx" "app/pendiente/page.tsx" "app/not-found.tsx" "app/portal/[token]/loading.tsx"` passes
- `grep -lE "app-card|app-title|badge-" "app/(app)/groups/not-found.tsx" "app/(app)/groups/error.tsx" "app/(app)/not-found.tsx" "app/(app)/error.tsx" "app/(app)/loading.tsx" "app/_components/error-state.tsx" "app/(app)/tenants/new/page.tsx" "app/(app)/tenants/[id]/edit/page.tsx" "app/(app)/tenants/archived/page.tsx" "app/(app)/tenants/archived/_components/restore-button.tsx" "app/(app)/tenants/[id]/_components/archive-button.tsx" "app/(app)/admin/cuentas/page.tsx" "app/pendiente/page.tsx" "app/not-found.tsx" "app/portal/[token]/loading.tsx"` prints nothing
- `grep -nE "(al|tu) inicio" "app/(app)/groups/not-found.tsx" "app/(app)/groups/error.tsx" "app/(app)/not-found.tsx" "app/(app)/error.tsx" "app/(app)/loading.tsx" "app/_components/error-state.tsx" "app/(app)/tenants/new/page.tsx" "app/(app)/tenants/[id]/edit/page.tsx" "app/(app)/tenants/archived/page.tsx" "app/(app)/tenants/archived/_components/restore-button.tsx" "app/(app)/tenants/[id]/_components/archive-button.tsx" "app/(app)/admin/cuentas/page.tsx"` prints nothing


## If blocked
Append to docs/spec/BLOCKED.md and stop.
