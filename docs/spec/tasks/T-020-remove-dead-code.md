# T-020 — Remove what the new screens replaced
**Depends on:** T-014, T-015, T-016, T-017, T-018, T-019, T-021, T-028, T-029, T-030, T-031     **Layer:** frontend     **Size:** S     **Owner:** lead

## Goal
No code, route or style is left that no screen uses, and the README describes the product that exists.

## Read first
- README.md, docs/spec/PRODUCT.md
- app/globals.css part 8 (deprecated classes)

## Files
| Path | Action | Must export |
|---|---|---|
| app/(app)/tenants/[id]/export-csv/ | DELETE | |
| app/(app)/tenants/actions.ts | EDIT: delete `markPaymentPaid`, `unmarkPayment`, `verifyPaymentAcknowledgment`, `rejectPaymentAcknowledgment`, `getWhatsAppReminderUrl`, `recordAbono` and what only they used | |
| app/portal/[token]/actions.ts | EDIT: delete the acknowledgment action | |
| lib/dal.ts | EDIT: delete the functions nothing calls | |
| lib/collection.ts, lib/use-scroll-visibility.ts, public/logo.png, public/logo-light.png | DELETE each one that nothing imports or reads | |
| app/_components/theme-toggle.tsx, app/_components/icons.tsx, app/_components/modal.tsx | EDIT or DELETE: the exports nothing imports | |
| app/globals.css | EDIT: delete the rules whose class no file uses | |
| lib/dates.ts, lib/dates.test.ts | EDIT: delete functions nothing outside the test uses, with their tests | |
| any file under app/ or lib/ whose comment names a deleted function, route, font or class | EDIT: that comment only | |
| README.md | EDIT: §What it does, §Run it | |

## Spec
1. Before deleting a symbol, class or file run `grep -rn "<name>" app lib drizzle scripts tests` and delete it only when the only matches are its own definition and its test. Keep everything else. List in CHOICES what you kept and why.
2. Database columns, migrations, `lib/db/schema.ts` and the `case` lines of `lib/timeline.ts` stay: old records still use them.
3. The palette tokens, `@theme` blocks and `rm.css` stay as they are.
4. README §What it does: one short paragraph and at most ten bullets, in the language the README has, that follow PRODUCT.md. §Run it: add that `yarn db:migrate` must run before a new version is deployed.

5. In app/(app)/tenants/actions.ts, a local function that builds the site address is replaced by `appUrl` from `@/lib/app-url`, when it gives the same address.
6. Comments that name something deleted are corrected or removed: `getOrAssignReceiptNumber`, `export-csv`, the fonts Inter and Fraunces, and the description at the top of app/globals.css of parts that no longer exist. Code next to them does not change.
7. A class counts as used when it appears in a string anywhere, also built in parts (`rm-status`, `alert-`, `tone-`) or with `data-tone`. When in doubt, keep it.

## Done when
- `yarn -s tsc --noEmit`, `yarn -s eslint .` (no errors) and `yarn -s vitest run --testTimeout=60000` pass
- `grep -rn "markPaymentPaid\|recordAbono\|getWhatsAppReminderUrl\|nextCollection" app lib` prints nothing

## If blocked
Append to docs/spec/BLOCKED.md and stop.
