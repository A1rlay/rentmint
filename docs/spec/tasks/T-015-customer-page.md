# T-015 — The customer page
**Depends on:** T-013     **Layer:** frontend     **Size:** M     **Owner:** lead

## Goal
One page per customer: what they owe now, every payment of their plan in one component for any frequency, their link, and one Actividad tab.

## Read first
- docs/spec/mock/index.html lines 664 to 685 and the function `plan` at line 792 to 796. Never read line 5.
- app/(app)/tenants/[id]/page.tsx, and in its `_components`: invite-link.tsx, archive-button.tsx, communications-tab.tsx, timeline-tab.tsx
- lib/ledger.ts, lib/money.ts, lib/pay-target.ts

## Files
| Path | Action | Must export |
|---|---|---|
| lib/plan-rows.ts | CREATE | `planView`, its types |
| lib/plan-rows.test.ts | CREATE | |
| app/(app)/tenants/[id]/page.tsx | REPLACE the content | default page |
| app/(app)/tenants/[id]/_components/payment-plan.tsx | CREATE | default `PaymentPlan` |
| app/(app)/tenants/[id]/_components/undo-button.tsx | CREATE | default `UndoButton` |
| app/(app)/tenants/[id]/_components/customer-menu.tsx | CREATE | default `CustomerMenu` |
| app/(app)/tenants/[id]/_components/invite-link.tsx | EDIT: markup and texts of rule 12 | |
| app/(app)/tenants/[id]/_components/archive-button.tsx | EDIT: markup of rule 11 | |
| app/(app)/tenants/[id]/_components/timeline-tab.tsx | EDIT: no change of data, markup of rule 14 | |
| app/(app)/tenants/[id]/_components/pay-modal.tsx, payment-calendar.tsx, installment-list.tsx, reminder-button.tsx | DELETE the four | |

## Spec
### lib/plan-rows.ts (pure)
1. `planView(account: Account, today: string): { track: { key: string; s: "paid" | "slow" | "late" | "next" | "" }[]; hiddenInTrack: number; before: Obligation[]; main: Obligation[]; after: Obligation[] }`.
2. `s`: `settled` and `opening` are paid; `settled-late` slow; overdue, or partial with `dueDate < today`, late; the first unsettled obligation that is not late is next; everything else is empty. `key` = dueDate.
3. `track` holds the last 156 obligations at most; `hiddenInTrack` counts the ones left out.
4. `main` = the latest paid obligation (any paid state) when there is one, every unsettled one with `dueDate <= today`, and the first unsettled one after today, in date order. `before` = the rest due before the first of `main`, `after` = every other one. An obligation is in exactly one of the three.
5. Tests: a monthly customer with 3 paid, 2 overdue and a future one; a 78-week plan with 46 paid, 1 overdue and 1 due today (before 45, main 4, after 29); nothing paid; everything paid (main is the last one, after empty); one paid in advance out of order appears once.

### Page
6. Load only what the tab needs, as today, plus `accountFor`. Tabs: `pagos` Pagos, `recibos` Servicios, `contrato` Contrato, `actividad` Actividad. `comunicaciones` and `cronologia` open `actividad`; any other value opens `pagos`. Tabs are `rm-tabs` links with `aria-current`.
7. Head `rm-who`: the photo (as today: `size-16`, `rounded-full`) or the initials in `rm-avatar rm-avatar--lg`; the name; then address, group link and phone link (`tel:`), each only when it exists.
8. `rm-owe`:
   - `Debe ahora`: `overdueCentavos + dueTodayCentavos`; danger ink when something is overdue; at 0 no danger ink. Under it, first match: both: `{n} vencidos y el de hoy` (`1 vencido y el de hoy`); overdue: `{n} pagos · el más viejo venció hace {d} días` or `1 pago · venció hace {d} días` (`venció ayer` when 1); only today: `Vence hoy`; nothing: `Al corriente`.
   - `Después`: with `paymentCount`: `laterCentavos` and `{n} pagos, hasta el {d 'de' MMMM 'de' yyyy}` (`1 pago, el …`), or `$0` and `No queda nada por pagar`. Without: the owed amount of the first obligation after today and `{obligationName}, vence el {d 'de' MMMM}`; without one, this block is left out.
   - Actions: primary `PayButton`, `RemindButton`, `CustomerMenu`.
9. `PaymentPlan` (client; gets `planView`, the `PayTarget`, today, the payment count, the amount line): heading `{paid} de {total} pagos hechos`, or `{n} pagos hechos` (`1 pago hecho`) without a count; right `{amount} {cada mes, el día N | cada semana | cada quincena | cada 14 días}` following `tenant.frequency` and its labels already in lib/schedule.ts when they exist. Then the track with `data-long` above 60 pieces, `role="img"` and an `aria-label` `{a} pagados, {b} vencidos, {c} por venir`; the legend with only the states drawn (A tiempo, Con retraso, Vencido, Sigue); `Ver {n} pagos anteriores` and `Ver {n} pagos que faltan` (singular `Ver el pago anterior`, `Ver el pago que falta`), which open and close those rows and change to `Ocultar`; `aria-expanded` on both. A list with no rows has no button.
10. A row (`rm-pay`): the number (`numero`, or its position), `obligationName`, the amount, the action:
   - paid: `Pagado el {d MMM}` + ` · {method}`, with ` · con retraso` for `settled-late`; amount = `paidCentavos`; action: link `Recibo` to `/recibo/{paymentId}` (new tab), and `UndoButton` as an icon menu. State `opening`: `Pagado antes de usar RentMind`, no receipt and no undo.
   - partial: `Abonado {paid} · faltan {owed}`, then ` · ` and `UndoButton` as a text link; amount = owed; action `PayButton` tonal.
   - overdue: `Venció hace {n} días` in danger ink, and ` · recargo de {fee} disponible` when `lateFeeOn(…, today)` is above 0 and none is stored; `PayButton` tonal. Today: `Vence hoy`, tonal. Future: `Vence el {d 'de' MMMM}`, `PayButton` quiet with the label `Adelantar pago`. Each passes `initialDueDate`.
   - An agreed amount different from the plan shows nothing extra.
   - `PayTarget.options` may lack a far obligation: when its `dueDate` is not in `options`, pass a copy of the target with it added at the end.
11. `UndoButton` (client), props `{ tenantId; paymentId; receipt: string | null; variant: "link" | "menu" }`. Text `Deshacer pago`. In `menu` it is inside a `rm-menu` with the `mas` icon (`aria-label` `Más acciones de este pago`). Asks with `useConfirm`, destructive: title `¿Deshacer este pago?`, message `Volverá a aparecer como pendiente.` plus, with a receipt, ` El recibo {receipt} dejará de ser válido.`, confirm `Deshacer pago`. Then `undoPayment`; success toast `Pago deshecho`, error toast its text. `CustomerMenu`: the `rm-menu` of the mock: `Editar datos` link to `/tenants/{id}/edit`, `Descargar expediente` link to `/tenants/{id}/export`, and `ArchiveButton`, which now renders a menu button with the `archivar` icon and danger ink. Menus close with Escape, with a click outside, and after choosing. Links in the menu take the same look as its buttons: append to `app/globals.css` nothing; use `className="rm-btn rm-btn--quiet justify-start"`.
12. `InviteLink`: a `rm-panel rm-panel--pad` titled `Su página de pagos`. Active: text `Ve lo que debe, cómo pagarte y sus recibos. Sin contraseña.`, the `rm-copy` box with the link (without `https://`) and `Copiar`, which says `Copiado` for 1.6 seconds; under it the links `Abrir` (new tab), `Cambiar enlace`, `Desactivar`. Not active: `Dale un enlace para que vea lo que debe y cómo pagarte.` and a primary button `Crear enlace`; when it was revoked, also `Desactivaste el enlace anterior el {d 'de' MMMM}.` The confirmations and toasts of today stay, changing `revocar` for `desactivar` and `Revocado` for `Desactivado`.
13. Second panel, `Acuerdo`, a `rm-kv`: `copy.amountLabel` → amount and frequency; `Recargo` → `{p}%, {g} días de gracia`, `{p}% por atraso`, or `Sin recargo`; `copy.tenureLabel` → `d MMM yyyy`; with a count, `Lleva pagado` → sum of `paidCentavos`.
14. `actividad`: `CommunicationsTab` under the heading `Tus notas`, then `TimelineTab` under `Historial`. `TimelineTab` shows no emoji: a list of `rm-note` with the label and `{actor} · {date}`.
15. Order on the page: head, owe, then `rm-detail` with tabs and content at the left and `rm-aside` at the right.

## Done when
- `yarn -s vitest run lib/plan-rows.test.ts` passes
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint lib/plan-rows.ts lib/plan-rows.test.ts "app/(app)/tenants/[id]"` passes

## Out of scope
`recibos-tab.tsx`, `lease-tab.tsx`, `communications-tab.tsx`, the routes under `payments/` and `export-csv`.

## If blocked
Append to docs/spec/BLOCKED.md and stop.
