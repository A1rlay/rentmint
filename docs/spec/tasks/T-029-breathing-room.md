# T-029 — Space in Cuenta and sign-up, and a calm sign-in
**Depends on:** T-018     **Layer:** frontend     **Size:** S     **Owner:** lead

## Goal
Fields in Cuenta do not touch each other, the account types read in two lines, and the sign-in side is pale instead of dark.

## Files
| Path | Action | Must export |
|---|---|---|
| app/(app)/settings/page.tsx | EDIT: classes | |
| app/(auth)/signup/page.tsx | EDIT: classes | |
| app/(auth)/_components/auth-side.tsx | EDIT: classes | |
| app/globals.css | EDIT: append the block in Exact values at the end | |

## Spec
1. Cuenta: every section with a form or several children gets `grid gap-4` on the section. Inside it the heading and its sentence are one child (a `div`), and every `form` is `grid gap-4`. Buttons take `justify-self-start`.
2. The status boxes of Cuenta (saved, error) use `rm-error` for the error and `rm-sent` for the others, with `role` as today.
3. Sign-up: in each account type, the name is `rm-row__name` and its description `rm-small rm-muted`, both `block` (`rm-row__sub` never wraps). The legend has `mb-2`.
4. `AuthSide` loses the class `rm-band`. Its title keeps its text and size, in the normal ink.

## Exact values
```css
/* The side of the sign-in screen is the same pale wash as the app, not a dark panel. */
.rm-auth__side { background: var(--brand-tint); color: var(--fg); }
```

## Done when
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint "app/(app)/settings" "app/(auth)"` passes
- `grep -c "rm-band" "app/(auth)/_components/auth-side.tsx"` prints 0

## If blocked
Append to docs/spec/BLOCKED.md and stop.
