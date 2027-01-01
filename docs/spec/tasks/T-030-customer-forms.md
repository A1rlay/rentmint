# T-030 — The customer form and tabs in the same look
**Depends on:** T-018     **Layer:** frontend     **Size:** M     **Owner:** lead

## Goal
The customer form and the Servicios, Contrato and Actividad tabs use the same fields, panels and buttons as the finished screens.

## Read first
- docs/spec/reference/design-system.md §Classes
- app/rm.css: the parts "Text and small parts", "Buttons", "Shell", "Fields"
- app/(app)/reports/page.tsx (an example of the finished look)

- app/(app)/groups/page.tsx and app/(app)/groups/_components/ui.ts (the finished look of a list and the class of each button)

## Files
| Path | Action | Must export |
|---|---|---|
| app/(app)/tenants/_components/tenant-form.tsx | EDIT: classes, and markup only where a class needs it | |
| app/(app)/tenants/_components/schedule-preview.tsx | EDIT: classes, and markup only where a class needs it | |
| app/(app)/tenants/_components/tenant-photo-input.tsx | EDIT: classes, and markup only where a class needs it | |
| app/(app)/tenants/[id]/_components/recibos-tab.tsx | EDIT: classes, and markup only where a class needs it | |
| app/(app)/tenants/[id]/_components/lease-tab.tsx | EDIT: classes, and markup only where a class needs it | |
| app/(app)/tenants/[id]/_components/communications-tab.tsx | EDIT: classes, and markup only where a class needs it | |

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
10. Tables and calendars inside these files keep their structure; only colors, panels and buttons change.

## Done when
- `yarn -s tsc --noEmit` prints no error in the files of this card (another card may be moving files of the public page at the same time)
- `yarn -s eslint "app/(app)/tenants/_components/tenant-form.tsx" "app/(app)/tenants/_components/schedule-preview.tsx" "app/(app)/tenants/_components/tenant-photo-input.tsx" "app/(app)/tenants/[id]/_components/recibos-tab.tsx" "app/(app)/tenants/[id]/_components/lease-tab.tsx" "app/(app)/tenants/[id]/_components/communications-tab.tsx"` has no errors (one old warning in recibos-tab.tsx is known)
- `grep -lE "app-card|app-title|badge-" "app/(app)/tenants/_components/tenant-form.tsx" "app/(app)/tenants/_components/schedule-preview.tsx" "app/(app)/tenants/_components/tenant-photo-input.tsx" "app/(app)/tenants/[id]/_components/recibos-tab.tsx" "app/(app)/tenants/[id]/_components/lease-tab.tsx" "app/(app)/tenants/[id]/_components/communications-tab.tsx"` prints nothing


## If blocked
Append to docs/spec/BLOCKED.md and stop.
