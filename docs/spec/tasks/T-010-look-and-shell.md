# T-010 — The new look: tokens, type, mark and navigation
**Depends on:** none     **Layer:** frontend     **Size:** M     **Owner:** lead

## Goal
Every screen of the app takes the new colours and typeface, and signed-in screens get the side navigation (bottom bar on a phone).

## Read first
- docs/spec/reference/tokens.css (values)
- docs/spec/mock/index.html lines 276 to 302 (shell styles), 601 to 635 (icon symbols, shell markup). Never read line 5: it is an embedded font of 57,000 characters.
- app/globals.css, app/layout.tsx, app/(app)/layout.tsx, app/_components/icons.tsx lines 1 to 50, app/_components/logo.tsx

## Files
| Path | Action | Must export |
|---|---|---|
| app/rm.css | CREATE, with the command below | |
| app/globals.css | EDIT | |
| app/_components/marketing/fonts.ts | EDIT: add the font, keep the other two | `reddit` |
| app/_components/icons.tsx | EDIT: append `RmIcon` | `RmIcon`, `RmIconName` |
| app/_components/logo.tsx | EDIT: replace its content | default `Logo` |
| app/icon.svg | CREATE | |
| app/icon.png | DELETE | |
| app/(app)/layout.tsx | EDIT | |
| app/(app)/_components/main-nav.tsx | CREATE | default `MainNav` |
| app/(app)/_components/site-header.tsx, app/(app)/_components/bottom-nav.tsx | DELETE | |

## Spec
1. Create the component stylesheet with this command, and do not edit its content:
```bash
{ echo '/* RentMind components (rm-). Copied from docs/spec/mock/index.html. Rules: docs/spec/reference/design-system.md */'; sed -n '233,596p' docs/spec/mock/index.html; } > app/rm.css
```
2. `app/globals.css`: add `@import "./rm.css";` on the line after `@import "tailwindcss";`.
3. `app/globals.css`: replace, with the same-named parts of `tokens.css`: the first `:root` of primitives; `@utility tokens-light`; `@utility tokens-dark`; the `:root` under "Motion is theme-independent." (with the part called "Theme-independent", its comment included); the plain `@theme` block that starts with `--font-sans` (with the `@theme` block of part C; do not copy the next/font comment above it). Keep every other block. Update the comments next to replaced values so none describes the old navy, warm paper, Inter or Fraunces.
4. `app/globals.css`, `.app-title`: `font-family: var(--font-sans); font-weight: 600; letter-spacing: -0.022em; line-height: 1.15; text-wrap: balance;` and no comment about Fraunces. `.app-rail__fill`: `background: var(--t-success-solid);`.
5. `app/globals.css`: delete the rules `.app-bottom-nav`, `.app-shell-main` and their comments.
6. `fonts.ts`: `reddit` = `localFont` with src `./font-files/reddit-sans-latin.woff2`, weight `"200 900"`, style `"normal"`, display `"swap"`, variable `"--font-reddit"`, `adjustFontFallback: "Arial"`, and `declarations` `ascent-override` `96%`, `descent-override` `22%`, `line-gap-override` `0%`. `marketingFontVars` includes all three.
7. `RmIcon`: props `{ name: RmIconName; className?: string }`. Renders `<svg viewBox="0 0 24 24" className={className ? `rm-icon ${className}` : "rm-icon"} aria-hidden="true" focusable="false">` with the content of the symbol of that name from mock lines 603 to 623, attributes in React camelCase. `RmIconName` is the union of those ids (all symbols except `mark`).
8. `Logo({ className = "" })`: `<span className={"rm-mark " + className}>` with an `aria-hidden` svg of the `mark` symbol (mock line 602) and the text `RentMind`. No images.
9. `app/icon.svg`: the mark, viewBox `0 0 24 24`, `#00647C` for the stem and `#17AAC1` for the coin.
10. `app/(app)/layout.tsx`, inside `ClientProviders`:
```tsx
<div className="rm-app">
  <a className="rm-skip" href="#contenido">Saltar al contenido</a>
  <aside className="rm-side">
    <Link href="/dashboard" aria-label="RentMind, ir a Cobranza"><Logo /></Link>
    <MainNav variant="side" customers={…} isOperator={session.isOperator} />
    <Link className="rm-side__foot" href="/settings">…avatar, name, email…</Link>
  </aside>
  <div>
    <header className="rm-topbar">…logo link, and when isOperator a `rm-link` "Cuentas" to /admin/cuentas…</header>
    <main className="rm-main" id="contenido" tabIndex={-1}>{children}</main>
    <MainNav variant="bottom" customers={…} isOperator={session.isOperator} />
  </div>
</div>
```
11. `customers` = `copyFor(session.org.businessType).customerPlural` with its first letter in upper case.
12. The foot has `<span className="rm-avatar" aria-hidden="true">` with the initials (first letter of the first and last word of the name, upper case), then a span with `<strong>` name and `<span className="rm-small rm-muted">` email; that second span has the class `min-w-0` and both lines have `block truncate`, so a long email is cut and never wraps.
13. `MainNav` is a client component. `variant="side"` renders `<nav className="rm-nav" aria-label="Principal">`, `variant="bottom"` renders `<nav className="rm-bottom" aria-label="Principal">`; links are direct children, each an `RmIcon` and the label.

| Label | href | icon | active when the path |
|---|---|---|---|
| Cobranza | /dashboard | cobranza | equals /dashboard |
| {customers} | /tenants | gente | equals /tenants or starts with /tenants/ |
| Grupos | /groups | grupos | equals /groups or starts with /groups/ |
| Reportes | /reports | reportes | equals /reports |
| Cuenta | /settings | cuenta | equals /settings |
| Cuentas | /admin/cuentas | archivar | starts with /admin (side only, only when isOperator) |

14. The active link has `aria-current="page"`; the others do not have the attribute.
15. The comment about fonts in `app/layout.tsx` may stay. `/tenants` has no page yet; the link is correct.

16. At the end of `app/globals.css` add `.rm-side > a:first-child { padding-inline: var(--s-3); }`.

## Exact values
All of them are in tokens.css and in the mock lines named above.

## Done when
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint app/_components/icons.tsx app/_components/logo.tsx app/_components/marketing/fonts.ts "app/(app)/layout.tsx" "app/(app)/_components/main-nav.tsx"` passes
- `test "$(sed -n '2,365p' app/rm.css | md5sum)" = "$(sed -n '233,596p' docs/spec/mock/index.html | md5sum)"` succeeds
- `grep -c "2E3F85" app/globals.css` prints 0

## Out of scope
The landing page, `app/landing.css`, the `:root:has(.mk)` rule, the theme picker in Settings, `lib/use-scroll-visibility.ts`.

## If blocked
Append to docs/spec/BLOCKED.md and stop.
