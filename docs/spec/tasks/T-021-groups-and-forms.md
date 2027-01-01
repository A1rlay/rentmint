# T-021 — Grupos, the forms and the small pages in the same look
**Depends on:** T-018     **Layer:** frontend     **Size:** M     **Owner:** lead

## Goal
The screens that were not redrawn use the same headings, panels, fields and buttons, and start at the same left edge as the others.

## Read first
- docs/spec/reference/design-system.md §Classes
- app/rm.css: the parts "Text and small parts", "Buttons", "Shell", "Fields"
- app/(app)/reports/page.tsx (an example of the finished look)

## Files
| Path | Action | Must export |
|---|---|---|
| app/(app)/groups/page.tsx, app/(app)/groups/[id]/page.tsx | EDIT: markup and classes | |
| app/(app)/groups/_components/ (every `.tsx` and `ui.ts`) | EDIT: classes | |
| app/(app)/tenants/new/page.tsx, app/(app)/tenants/[id]/edit/page.tsx, app/(app)/tenants/archived/page.tsx | EDIT: markup and classes | |
| app/(app)/tenants/_components/tenant-form.tsx, schedule-preview.tsx, tenant-photo-input.tsx | EDIT: classes | |
| app/(app)/tenants/[id]/_components/recibos-tab.tsx, lease-tab.tsx, communications-tab.tsx | EDIT: classes | |
| app/(app)/admin/cuentas/page.tsx, app/pendiente/page.tsx, app/not-found.tsx, app/(app)/loading.tsx | EDIT: classes | |

## Spec
1. Only markup and classes change. No text, name, action, query, test id, validation or state changes, except what this card names.
2. Page heading: `header.rm-head` with `h1.rm-h1` and, under it, the sentence in `rm-muted`. Delete the links that go back to `Inicio`: the navigation is always on screen. Keep the links that go back to a parent (a group to Grupos, the archive to the customers, the form to its customer).
3. Page width: forms and single-column pages `max-w-3xl`, lists `max-w-5xl`; none has `mx-auto`. `pendiente` and `not-found` stay centred.
4. Cards (`app-card`, or border + background + radius) become `rm-panel rm-panel--pad`, without a border. A list of cards becomes one `rm-panel` with rows separated by a line, as `rm-row` or `rm-note`.
5. Inputs, selects and textareas take `rm-input` (`rm-select` for a select; a textarea adds `py-3`); label and input sit in `rm-field`. Hints are `rm-small rm-muted`. Errors `rm-error`.
6. Buttons: main action of the page or form `rm-btn rm-btn--primary`; other actions `rm-btn rm-btn--line`; small ones in rows `rm-btn rm-btn--quiet`; destructive ones add `rm-ink-danger`. Links inside text `rm-link`.
7. Status pills (`badge-*`) become `rm-status` with the matching `data-tone`: paid success, late caution, overdue danger, warning warning, pending neutral.
8. Headings inside a panel are `rm-h2`.
9. The text `inicio` in the group and archive texts that means the old first screen says `Cobranza`.

## Done when
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint "app/(app)" app/pendiente app/not-found.tsx` passes
- `yarn -s vitest run --testTimeout=60000` passes
- `grep -rln "app-card\|badge-\|app-title" "app/(app)/groups" "app/(app)/tenants" app/pendiente app/not-found.tsx` prints nothing

## If blocked
Append to docs/spec/BLOCKED.md and stop.
