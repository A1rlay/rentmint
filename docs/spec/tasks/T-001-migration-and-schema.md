# T-001 — Migration 0014 and schema
**Depends on:** none     **Layer:** data     **Size:** S     **Owner:** lead

## Goal
The database has payment details, customer payment reports and a reversible ledger, and the Drizzle schema matches.

## Read first
- docs/spec/reference/0014.sql
- lib/db/schema.ts (`organization`, `rentPayment`, `paymentTransaction` and the type exports at the end)

## Files
| Path | Action | Must export |
|---|---|---|
| drizzle/migrations/0014_pay_info_and_reports.sql | CREATE | |
| drizzle/migrations/meta/_journal.json | EDIT: append one entry | |
| lib/db/schema.ts | EDIT | `paymentReport`, `PaymentReport`, `NewPaymentReport` |

## Spec
1. The migration file is a byte-for-byte copy of `docs/spec/reference/0014.sql` (`cp`).
2. Journal: append `{ "idx": 14, "version": "7", "when": 1798830000000, "tag": "0014_pay_info_and_reports", "breakpoints": true }` after the last entry. Migration 0013 has no snapshot file; do not create one.
3. `organization`: add after `taxNote`: `payBank: text("pay_bank")`, `payHolder: text("pay_holder")`, `payClabe: text("pay_clabe")`, `payNote: text("pay_note")`.
4. `rentPayment`: add after `expectedAmountCentavos`: `agreedAmountCentavos: integer("agreed_amount_centavos")`.
5. `paymentTransaction`: add after `createdBy`: `reversedAt: timestamp("reversed_at")`.
6. New table `paymentReport` directly after the `paymentTransaction` types, with the same columns, defaults, checks, foreign key and two indexes as the SQL, in the style of the tables around it.
7. Change nothing else in the schema file.
8. Production: the owner runs `yarn db:migrate` against the production database before the new code is deployed. This card does not run it. After the new code is live, steps 5 to 7 of the file are run once more.

## Done when
- `cmp docs/spec/reference/0014.sql drizzle/migrations/0014_pay_info_and_reports.sql` prints nothing
- `node -e "const j=require('./drizzle/migrations/meta/_journal.json');if(j.entries.length!==15)process.exit(1)"` exits 0
- `yarn -s tsc --noEmit` passes

## If blocked
Append to docs/spec/BLOCKED.md and stop.
