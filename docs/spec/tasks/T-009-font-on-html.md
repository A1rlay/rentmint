# T-009 — The typeface must reach the page
**Depends on:** T-010     **Layer:** frontend     **Size:** S     **Owner:** lead

## Goal
Text renders in Reddit Sans. Today `--font-sans` is computed on `<html>` and the font variable lives on `<body>`, so it resolves to nothing and the browser uses a system font.

## Files
| Path | Action | Must export |
|---|---|---|
| app/layout.tsx | EDIT | |
| app/global-error.tsx | EDIT | |

## Spec
1. In both files move `marketingFontVars` from the `className` of `<body>` to the `className` of `<html>`, and keep the other classes of each where they are.
2. Replace the comment about the typeface pairing in `app/layout.tsx` with: `The font variable lives on <html> because --font-sans is computed there: on <body> it would resolve to nothing.`, placed beside the `<html>` element.

## Done when
- `yarn -s tsc --noEmit` and `yarn -s eslint app/layout.tsx app/global-error.tsx` pass
- `curl -s http://localhost:3100/login | grep -o "<html[^>]*>" | grep -c "reddit"` prints 1

## If blocked
Append to docs/spec/BLOCKED.md and stop.
