# T-023 — The payment sheet outlives the row that opened it
**Depends on:** T-011     **Layer:** frontend     **Size:** S     **Owner:** lead

## Goal
After a payment is saved the server sends the list again and the customer's row may be gone. The sheet with `Pago registrado`, the WhatsApp button and the receipt must stay until the owner closes it.

## Read first
- app/(app)/_components/pay-button.tsx, app/(app)/_components/payment-sheet.tsx, app/(app)/layout.tsx

## Files
| Path | Action | Must export |
|---|---|---|
| app/(app)/_components/payment-sheet-host.tsx | CREATE | `PaymentSheetHost`, `useOpenPayment`, type `PaymentRequest` |
| app/(app)/_components/pay-button.tsx | EDIT | default `PayButton` |
| app/(app)/_components/payment-sheet.tsx | EDIT: rules 5 and 6 only | default `PaymentSheet` |
| app/(app)/layout.tsx | EDIT: wrap the content | |

## Spec
1. `PaymentRequest = { target: PayTarget; today: string; initialDueDate?: string; report?: SheetReport }`.
2. `PaymentSheetHost({ children })` (client) keeps `{ request: PaymentRequest; key: number } | null` in state, gives `open(request)` through a context, and renders `children` and then, while there is a request, one `<PaymentSheet key={key} {...request} onClose={…} />`. `key` is a counter that grows by one with each `open`. The request is kept as it was when the button was pressed: new data from the server never changes an open sheet.
3. `useOpenPayment(): (request: PaymentRequest) => void`. Outside the host it throws `Error("PaymentSheetHost is missing")`.
4. `PayButton` keeps its props, texts and classes. It no longer has state and no longer renders the sheet: a click calls `open({ target, today, initialDueDate, report })`. With no options it still renders nothing. In the layout, `PaymentSheetHost` is inside the existing toast and confirm providers, if the layout has them, and around everything they contain.
5. Focus on unmount in `PaymentSheet`: when the element that had the focus is no longer in the document (`isConnected` is false), focus the first `main h1` after giving it `tabindex="-1"`, when there is one.
6. `rm-total` in the foot is shown only when the amount is a number and is not above `due`. In the late fee note, `1 días` is `1 día`.

## Done when
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint "app/(app)/_components" "app/(app)/layout.tsx"` passes
- `grep -c "PaymentSheetHost" "app/(app)/layout.tsx"` prints 2 or more

## If blocked
Append to docs/spec/BLOCKED.md and stop.
