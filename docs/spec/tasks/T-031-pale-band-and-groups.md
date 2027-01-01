# T-031 — A pale public page and tidy group rows
**Depends on:** T-019, T-021, T-029     **Layer:** frontend     **Size:** S     **Owner:** lead

## Goal
The public page has no dark section, and the rows of Grupos use their full width.

## Files
| Path | Action | Must export |
|---|---|---|
| app/globals.css | EDIT: append the block in Exact values at the end | |
| app/(app)/groups/page.tsx | EDIT: rule 2 | |
| app/(app)/groups/[id]/page.tsx | EDIT: rule 3 | |
| app/(app)/groups/_components/group-members.tsx | EDIT: rules 2 and 4 | |

## Spec
1. Append the CSS block. `app/rm.css` is not edited.
2. In `GroupCard` and in the row of a member (the element with `rm-row`), add the class `rm-row--simple`. In `GroupCard` the element with `rm-row__sub` also takes `whitespace-normal`.
3. The link back to `Grupos` is `rm-link inline-flex items-center gap-2 justify-self-start` instead of a button. Its icon, text and address stay.
4. The avatar of a member shows `initials(member.name)` from `@/lib/money` instead of one letter.

## Exact values
```css
/* The public page stays pale: the section about the customer's link is a light tint, not a dark band. */
.rm-band { --band-fg: var(--fg); --band-muted: var(--fg-muted); --band-line: var(--brand-tint-line); background: var(--brand-tint); }
@media (max-width: 767px) { .rm-phone { height: 684px; } }

/* A row with a name and at most one action: the name takes the space, the action sits at the right edge. */
.rm-row.rm-row--simple { grid-template-columns: 40px minmax(0, 1fr) auto; }

/* Room above the first line of a long text field. */
textarea.rm-input { padding-block: 12px; }
```

## Done when
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint "app/(app)/groups"` passes
- `grep -c "rm-row--simple" app/globals.css` prints 1

## If blocked
Append to docs/spec/BLOCKED.md and stop.
