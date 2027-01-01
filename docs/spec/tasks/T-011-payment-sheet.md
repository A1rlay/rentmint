# T-011 — The payment sheet and the reminder button
**Depends on:** T-005, T-010     **Layer:** frontend     **Size:** M     **Owner:** lead

## Goal
From any screen, one button opens one sheet where the owner registers a payment (whole, part, with or without the late fee) and sees the result.

## Read first
- docs/spec/mock/index.html lines 702 to 719 (markup of the sheet). Never read line 5.
- app/rm.css: the part "Payment sheet"
- app/(app)/cobranza/actions.ts (signatures), lib/ledger.ts: `Obligation`, `LedgerTenant`, `lateFeeOn`, `obligationName`
- app/(app)/tenants/[id]/_components/reminder-button.tsx (the pattern to open WhatsApp)

## Files
| Path | Action | Must export |
|---|---|---|
| lib/money.ts | CREATE | `formatPesos`, `parsePesosInput`, `initials`, `methodLabel` |
| lib/money.test.ts | CREATE | |
| lib/pay-target.ts | CREATE | `PayTarget`, `payTarget` |
| lib/pay-target.test.ts | CREATE | |
| app/(app)/_components/payment-sheet.tsx | CREATE | default `PaymentSheet` |
| app/(app)/_components/pay-button.tsx | CREATE | default `PayButton` |
| app/(app)/_components/remind-button.tsx | CREATE | default `RemindButton` |
| app/(app)/cobranza/actions.ts | EDIT: the one expression of rule 23 | |
| app/globals.css | EDIT: append the block in Exact values at the end | |

## Spec
### lib (pure)
1. `formatPesos(centavos: number): string` = `formatMXN(centavos)` without a final `.00`.
2. `parsePesosInput(text: string): number | null`: remove `$`, spaces, and only the commas followed by exactly three digits (`/,(?=\d{3}(?!\d))/g`); when the rest matches `/^\d{1,7}(\.\d{1,2})?$/` return `Math.round(Number(rest) * 100)`, else null.
3. `initials(name: string): string`: first letter of the first and of the last word, upper case; one word gives one letter; empty gives `?`.
3b. `methodLabel(method: string | null): string | null`: efectivo and cash `Efectivo`; transferencia and transfer `Transferencia`; deposito and deposit `Depósito`; otro and other `Otro`; card `Tarjeta`; opening `Antes de usar RentMind`; any other value as it is; null gives null.
4. `PayTarget = { tenantId: string; name: string; hasPhone: boolean; ledger: LedgerTenant; paymentCount: number | null; options: Obligation[] }`.
5. `payTarget(tenant: Tenant, account: Account, today: string): PayTarget`: `options` = every obligation with `paidAt === null` and `dueDate <= today`, then the first two with `paidAt === null` and `dueDate > today`, by `dueDate`. `ledger` holds only the nine fields of `LedgerTenant`. `hasPhone` = the phone has at least one digit.
6. Tests: formatPesos 850000 is `$8,500`, 850050 is `$8,500.50`; parsePesosInput `$8,500` 850000, `8500.5` 850050, `8500,50` null, empty null, `1,234,567` 123456700; initials `Jorge Ramírez` JR, `Ana Sofía Morales` AM, `Cher` C; payTarget on a monthly customer with two overdue months gives those two plus two future ones, and none paid.

### PaymentSheet (client)
7. Props: `{ target: PayTarget; today: string; initialDueDate?: string; report?: { id: string; amountCentavos: number; paidOn: string; method: string; reference: string | null }; onClose: () => void }`.
8. It renders `<dialog className="rm-sheet" aria-labelledby=…>` and calls `showModal()` in an effect on mount. `onCancel` (Escape) and the close button call `onClose`. A click whose target is the dialog element itself and whose point is outside its box closes it. While saving none of them closes it. On unmount the focus goes back to the element that had it.
9. `requestId` = `crypto.randomUUID()` in state, created once; after a failed save whose text is not a network error it stays the same. When the amount, the date, the obligation, the late fee switch or the settle switch changes after a failed save, a new one is created.
10. Obligation picker: when `options.length > 1`, the fieldset `¿Qué está pagando?` with one `rm-pick` per option: name `obligationName(o, paymentCount)`, second line (rule 11), amount `formatPesos(o.owedCentavos)`. Show at most 4; when there are more, a `rm-btn rm-btn--quiet` button `Ver los demás` shows all. With one option, a line with its name and second line, no radio. Selected at start: `initialDueDate` if it is among the options, else the first.
11. Second line of an option: overdue `Venció hace {n} días` (`Venció ayer` when 1) in `rm-ink-danger`; today `Vence hoy` in `rm-ink-warning`; future `Vence el {d 'de' MMMM}` in `rm-muted`. When `paidCentavos > 0` add ` · abonado {formatPesos}`.
12. Fields: `Monto` (rm-moneybox, `inputMode="decimal"`, `autoComplete="off"`), `Fecha` (type date, max = today, start = today or `report.paidOn`), `¿Cómo te pagó?` (rm-seg: `transferencia` Transferencia, `efectivo` Efectivo, `deposito` Depósito, `otro` Otro; start `transferencia` or the report's), `Referencia` `(opcional)` placeholder `Folio o clave de rastreo`, and a quiet button `Agregar una nota` that shows a field `Nota` (input, max 1000).
13. `fee` = `lateFeeOn(target.ledger, o, date)`. When it is above 0 and `o.lateFeeCentavos === 0`, show the `rm-switch` `Cobrar recargo de {formatPesos(fee)}`, second line `{lateFeePercent without trailing zeros}% después de {grace} días de gracia` (`{p}% por atraso` when grace is 0). It starts on. When `o.lateFeeCentavos > 0` the fee is always charged and there is no switch.
14. `due` = `max(o.expectedCentavos + chargedFee - o.paidCentavos, 0)`. The amount field starts as `due` (or the report's amount), written without `$` and with thousands commas. Until the owner types in it, it follows `due` when the obligation, date or switch changes; with a report it never follows.
15. Hint under the amount (`aria-live="polite"`): equal to due: `Cubre el pago completo.`; less: `Queda como abono. Faltarán {due - amount}.`; more: `Son {amount - due} de más. Registra aquí {due} y el resto en el siguiente pago.` in `rm-ink-danger`; not a number: `Escribe el monto solo con números. Por ejemplo: 5000 o 5000.50.` in `rm-ink-danger`.
16. When the amount is a number, above 0 and less than `due`, show the switch `Dar por pagado con este monto`, second line `Acordaste cobrarle menos. No quedará debiendo los {due - amount}.` It starts off and goes off when it disappears.
17. Foot: when the amount is a number, `rm-total`: left `Después de este pago` in `rm-muted`, right `Liquidado` in `rm-ink-success` when the amount equals due or settle is on, else `Faltan {due - amount}`. The button, `rm-btn rm-btn--primary rm-btn--lg rm-btn--block`, says `Registrar {formatPesos(amount)}`; `Registrando…` with `data-busy` while saving. It is disabled while saving, when the amount is not a number, is 0, or is above due.
18. Save calls `registerPayment`. An `{ ok: false }` shows its text in a `rm-error` with `role="alert"` above the button. A thrown error shows `No hay conexión. Tu pago no se ha registrado; inténtalo de nuevo.` and keeps the same `requestId`.
19. Success replaces the body and foot with the `rm-done` block: `Pago registrado`; the amount at the lead size; a line `{name} · {obligation name} · {method label}`; when `remainingCentavos > 0` the line `Faltan {remaining} de este pago.` in `rm-ink-danger`; then the buttons: `Enviar por WhatsApp` (primary link, new tab, only with `whatsappUrl`), `Ver recibo` (line, link to `/recibo/{paymentId}`, new tab, only when settled), `Listo` (quiet, closes). The heading becomes `Listo`. Focus moves to the first of them.
20. The form is a real `<form>`; Enter saves.

### Buttons (client)
21. `PayButton`: props `{ target: PayTarget; today: string; initialDueDate?: string; report?: …; label?: string; variant?: "primary" | "tonal" | "quiet"; className?: string }`. Defaults `Registrar pago`, `tonal`. Renders the button and, while open, the sheet. With no options it renders nothing.
22. `RemindButton`: props `{ tenantId: string; hasPhone: boolean; variant?: "line" | "quiet" }`. `rm-btn`, `RmIcon` `chat`, `Recordar`. It opens an empty window in the click itself, calls `openReminder`, then sets that window's location to `url`; on error it closes the window and shows the error as a toast. Pending text `Abriendo…`. Without a phone the button is `aria-disabled="true"`, has `data-tip="Falta su teléfono. Agrégalo en Editar datos."`, and a click shows that same text as a toast.

23. `openReminder`: an obligation whose late fee is already stored has it inside `owedCentavos`, so `lateFeeCentavos` adds `lateFeeOn` only for overdue obligations with `o.lateFeeCentavos === 0`.

## Exact values
```css
/* The payment sheet is a native <dialog>; undo the browser's own box. */
dialog.rm-sheet { width: 100%; max-width: none; height: auto; }
dialog.rm-sheet::backdrop { background: var(--scrim); animation: rm-fade var(--dur-2) var(--ease-out); }
dialog.rm-sheet form { display: contents; }
@media (min-width: 768px) { dialog.rm-sheet { width: 488px; } }
```

## Done when
- `yarn -s vitest run lib/money.test.ts lib/pay-target.test.ts` passes
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint lib/money.ts lib/money.test.ts lib/pay-target.ts lib/pay-target.test.ts "app/(app)/_components"` passes

## Out of scope
Deleting `pay-modal.tsx` and `reminder-button.tsx`.

## If blocked
Append to docs/spec/BLOCKED.md and stop.
