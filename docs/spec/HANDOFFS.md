
### main session — Build and verify — 2027-01-01
**Did:** every card T-001 to T-031 is built on `revamp-2027-01`. There is no T-008.
**Checked:** types, lint, 199 tests, production build; payments (partial, full, several months, overpay, undo), portal notice loop, receipt access 14/14, 31 screens in light and dark at 1890 and 390, four screens in Firefox.
**Requires before deploy:** production runs `yarn db:migrate` (0014, 0015) before the new code; steps 5 to 7 of 0014 once more after the new code is live.
**Open:** /pendiente says "Escríbenos" without a phone or email; `nextThemePreference` in app/_components/theme.ts is unused; malformed ids sent by hand to undo, reject and remind throw instead of returning a message.
**Spend:** $28.29 of $40.00 used (71%), main session $19.78 (70%)
