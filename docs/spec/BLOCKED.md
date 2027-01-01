
## T-006 — The Done-when grep for monthLabel matches payment-calendar.tsx, which is not in the Files table
Spec line: 35
What I cannot do: Make `grep -rn "monthLabel" app lib` print nothing without editing `app/(app)/tenants/[id]/_components/payment-calendar.tsx`, where `monthLabel` is an unrelated local constant and that file is not in the card's Files table.
What I would need: Either the Done-when narrowed to the receipt (for example a grep of `lib/receipt-pdf.tsx` only), or payment-calendar.tsx added to the Files table, after which the card is ready to implement.
