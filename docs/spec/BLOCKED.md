
## T-006 — The portal branch of the old PDF route has no business type to pass to receiptProps
Spec line: 18
What I cannot do: Pass `businessType` to `receiptProps` in `recibo/pdf/route.ts` for a portal visitor, because `getReceiptDataForPortalToken` does not return it and the card limits that file to its props and `lib/dal.ts` to `getReceiptForPortal`.
What I would need: A decision on where that portal branch gets the business type (for example, `getReceiptDataForPortalToken` returning `businessType`, which needs that function added to the card's `lib/dal.ts` scope), after which the rest of the card is ready to implement.
