## T-004 — Files table says edit `timeline`, but no spec line says what to change
Spec line: 14
What I cannot do: I cannot edit `timeline` because no Spec item (1 to 16) describes a change to it, and the audit actions this card adds (`payment.undone` on rentPayment, `payment.reported`, `payment.report_rejected` and `reminder.opened` on tenant) are already covered by its existing entity ids.
What I would need: Either the exact change to `timeline` (for example org scoping of its four queries), or removal of `timeline` from the Files table and the Read first list.

## T-004 — Item 4 says the resolved target id is used in later statements, but the Exact SQL never uses it
Spec line: 20
What I cannot do: I cannot build the natural-key lookup of `p.target.paymentId` because every statement in Exact values filters by KEY and none references a payment id, so the looked-up id would have no consumer.
What I would need: Either the lookup dropped from item 4, or the Exact SQL changed to add an `x."id"` predicate that names where the id goes.

## T-004 — Item 2 filters `source <> 'apertura'`, a value no migration or schema writes
Spec line: 18
What I cannot do: I cannot pick the excluded source because the literal `'apertura'` matches no row, while the imported history written by migration 0014 and documented in the `payment_transaction` schema comment uses `'migracion'`, and excluding either changes the collected-money figures.
What I would need: The exact source value to exclude in `movements` (`'apertura'` as written, or `'migracion'`).
