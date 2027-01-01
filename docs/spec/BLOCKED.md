## T-016 — Rule 8 asks for a due date on unpaid bills, and a bill has no due date
Spec line: 36
What I cannot do: Show "due or paid date" for each unpaid bill under `Servicios`, because the `bill` table (lib/db/schema.ts, around line 489) has only `periodYear`, `periodMonth`, `paidAt` and `paid`, and no due date, and `PortalData.bills` carries no other date.
What I would need: Either a card line saying what an unpaid bill shows instead (for example its period, such as "diciembre 2026"), or a due-date column on `bill` with its own card, after which T-016 can be implemented.

## T-013 — The strip columns need a 10px gap, and a pixel value is not allowed in a component
Spec line: 27
What I cannot do: Write the inline `gridTemplateColumns` of rule 5 with its literal `10px` gap column, because the never-rule forbids a pixel value and no token in app/globals.css or app/rm.css holds 10px (app/rm.css hard-codes 31 days, so the stylesheet default cannot stand in for it).
What I would need: A token or an rm- class for the strip columns that takes the day count (or an explicit permission to write the literal 10px on this card), after which T-013 can be implemented.
