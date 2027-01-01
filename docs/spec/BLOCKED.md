## T-016 — Rule 8 asks for a due date on unpaid bills, and a bill has no due date
Spec line: 36
What I cannot do: Show "due or paid date" for each unpaid bill under `Servicios`, because the `bill` table (lib/db/schema.ts, around line 489) has only `periodYear`, `periodMonth`, `paidAt` and `paid`, and no due date, and `PortalData.bills` carries no other date.
What I would need: Either a card line saying what an unpaid bill shows instead (for example its period, such as "diciembre 2026"), or a due-date column on `bill` with its own card, after which T-016 can be implemented.
