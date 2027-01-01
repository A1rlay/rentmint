# T-027 — Customer page: the link and the small parts
**Depends on:** T-015     **Layer:** frontend     **Size:** S     **Owner:** lead

## Goal
The customer page opens without a browser error and its small parts sit in one line.

## Files
| Path | Action | Must export |
|---|---|---|
| lib/app-url.ts | CREATE | `appUrl` |
| app/(app)/cobranza/actions.ts | EDIT: import `appUrl` instead of its own copy | |
| app/(app)/tenants/[id]/page.tsx | EDIT: rules 2 to 4 | |
| app/(app)/tenants/[id]/_components/invite-link.tsx | EDIT: rule 2 | |
| app/(app)/tenants/[id]/_components/payment-plan.tsx | EDIT: rule 5 | |
| app/(app)/tenants/[id]/_components/undo-button.tsx | EDIT: rule 5 | |
| lib/timeline.ts, lib/timeline.test.ts | EDIT: one label | |
| The file that defines `formatPhone`, and its test when it has one | EDIT: rule 7 | |

## Spec
1. `lib/app-url.ts`: `import "server-only"` when other files of `lib/` do so; `appUrl(): Promise<string>` is the function that `app/(app)/cobranza/actions.ts` has today, moved with its comment. The `actions.ts` of `tenants` keeps its own code.
2. `InviteLink` gets the prop `baseUrl: string`; the page passes `await appUrl()`. The address is `{baseUrl}/portal/{token}` and the component never reads `window`. The server and the browser write the same text.
3. In the header, the group link has no icon.
4. The late fee percent is written without trailing zeros, as `String(Number(…))`: `5%`, `2.5%`.
5. In a paid row, `Recibo` and the menu sit in one line, aligned to the right, with `inline-flex items-center gap-1`. The button of that menu is `rm-btn rm-btn--quiet rm-btn--icon`.
6. In the timeline, the actor `Propietario` is `Tú`.
7. `formatPhone`: a number of 12 digits that starts with 52, or one of 10 digits, is written `656 555 0101` (3, 3, 4, without the 52). Any other number stays as it is written today.

## Done when
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint lib "app/(app)/tenants/[id]" "app/(app)/cobranza"` has no errors
- `yarn -s vitest run lib/timeline.test.ts` passes
- `grep -n "window.location" "app/(app)/tenants/[id]/_components/invite-link.tsx"` prints nothing

## If blocked
Append to docs/spec/BLOCKED.md and stop.
