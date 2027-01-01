# T-005 — Server actions for collecting
**Depends on:** T-003, T-004     **Layer:** backend     **Size:** M     **Owner:** lead

## Goal
The owner can register, undo, reject and remind; the customer can report a payment; a new customer can start with past payments settled.

## Read first
- docs/spec/reference/contracts.md §Server actions, §Audit actions added
- app/(app)/tenants/actions.ts: `createTenant`, `generateInviteLink`, `getWhatsAppReminderUrl`, `recordAbono`

## Files
| Path | Action | Must export |
|---|---|---|
| app/(app)/cobranza/actions.ts | CREATE | `registerPayment`, `undoPayment`, `rejectReport`, `openReminder` |
| app/(app)/settings/actions.ts | EDIT: add one action | `updatePayInfo` |
| app/portal/[token]/actions.ts | EDIT: add one action | `reportPayment` |
| app/(app)/tenants/actions.ts | EDIT: `createTenant`, `updateTenant` and `TenantSchema` only | |
| lib/timeline.ts | EDIT: new `case` lines only | |

## Spec
1. Every owner action starts with `const session = await requireApprovedSession(); const scoped = dalFor(session);`. Inputs are validated with Zod; the first issue's message is the error.
2. `registerPayment` validation: `requestId`, `tenantId` uuid; `reportId` uuid or null; `dueDate`, `receivedOn` match `YYYY-MM-DD`; `receivedOn` is a real calendar date (`parseISO` valid and `format(parseISO(d), "yyyy-MM-dd") === d`) not before `2000-01-01`: `Revisa la fecha del pago.`; `receivedOn` not after `todayMX()`: `La fecha del pago no puede ser futura.`; `amountPesos` after removing `$`, spaces, and only the commas followed by exactly three digits (`/,(?=\d{3}(?!\d))/g`) matches `/^\d{1,7}(\.\d{1,2})?$/`: `Escribe el monto solo con números. Por ejemplo: 5000 o 5000.50.`; `method` one of `efectivo`, `transferencia`, `deposito`, `otro`: `Elige cómo te pagó.`; `reference` max 200, `note` max 1000, empty becomes null. Any other failure: `No pudimos leer este pago. Cierra la ventana e inténtalo de nuevo.`
3. Centavos: `Math.round(Number(clean) * 100)`. Zero without `settle`: `Escribe un monto mayor a cero.`
4. Load the customer; missing: `No encontramos a esta persona. Vuelve a Cobranza y ábrela de nuevo.` Load `payments.allForTenant`, build `obligationsFor(tenant, rows, todayMX())`, target = the one whose `dueDate` equals the input and whose `paidAt` is null. Missing: `Este pago ya está registrado. Actualiza la página.`
5. Late fee: `chargeLateFee ? lateFeeOn(tenant, target, receivedOn) : 0`. The browser never sends the fee amount.
6. Call `payments.register` with `receivedAt = fromZonedTime(receivedOn + "T12:00:00", TIMEZONE)`. Errors: `already-settled`: `Este pago ya está registrado. Actualiza la página.`; `too-much`: `Es más de lo que falta en este pago. Registra aquí lo que falta y el resto en el siguiente.`; `not-found`: the text of rule 4's first error; `changed`: `Este pago cambió mientras lo registrabas. Actualiza la página.`
7. Success: unless `replayed`, `recordAudit` action `payment.abono`, entity `rentPayment`, `next: { amountCentavos, totalPaidCentavos, settled, dueDate, periodYear, periodMonth }`. Return `settled = payment.paidAt !== null`, `remainingCentavos = settled ? 0 : expected + lateFee - paid`, and `whatsappUrl`: null without a phone, otherwise `whatsappUrl(phone, text)` with text `Hola {first}, recibí tu pago de {amount}. {¡Gracias! | Falta cubrir {remaining}.}` and, when settled and the customer has a live link, a blank line and `Tu recibo: {base}/recibo/{paymentId}?token={inviteToken}`.
8. Revalidate after every owner action that changes data: `/dashboard`, `/tenants`, `/reports`, `/tenants/{id}`.
9. `undoPayment`: the row must belong to `tenantId` (load by `getById` first); otherwise, and for `not-found` or `not-paid`: `Este pago no está registrado. Actualiza la página.` Audit `payment.undone` with `previous` = the returned row (it holds the voided receipt number) and `next: { voidedReceipt }`.
10. `rejectReport`: null from the data layer: `Este aviso ya se atendió. Actualiza la página.` Audit `payment.report_rejected`, entity `tenant`, entityId the report's `tenantId`, `next: { amountCentavos }`.
11. `openReminder`: no phone: `Falta su teléfono. Agrégalo en Editar para poder escribirle por WhatsApp.` Portal URL only when `inviteToken !== null && inviteRevokedAt === null`. Base URL: the same derivation `getWhatsAppReminderUrl` uses, in a local helper `appUrl()`. `pay` from `session.org`. `lateFeeCentavos` = the sum of `lateFeeOn(tenant, o, todayMX())` over `account.overdue`. Text from `reminderText` with `businessName = session.org.name`. Audit `reminder.opened`, entity `tenant`. Revalidate `/dashboard` and `/tenants/{id}`.
12. `updatePayInfo`: fields `payBank` (max 80), `payHolder` (max 120), `payClabe`, `payNote` (max 300), trimmed, empty becomes null. CLABE: remove spaces; when present it must pass `isValidClabe`: `Revisa la CLABE: son 18 dígitos y alguno no coincide.` Redirects like `updateName`: errors to `/settings?error=…`, success to `/settings?success=pay`. Audit `organization.pay_info_updated`, entity `organization`, without values.
13. `reportPayment` (public): fields `amount`, `paidOn`, `method`, `reference`. Same amount, date and method rules and messages as rule 2, but `method` message `Elige cómo pagaste.` and zero gives `Escribe un monto mayor a cero.` Results: `not-found`: `Este enlace ya no funciona. Pide uno nuevo.`; `pending-exists`: `Ya avisaste de un pago. En cuanto lo revisen podrás avisar de otro.`; `nothing-owed`: `No tienes pagos pendientes.` Success: audit `payment.reported`, actorType `tenant`, actorId and entityId the tenant id, `next: { amountCentavos, paidOn }`, then `revalidatePath("/portal/" + token)` and `revalidatePath("/dashboard")`, return `{ ok: true }`.
14. `createTenant`: read `formData.get("openingSettled") === "on"`. When true and `firstDueDate < todayMX()`, after the schedule step, build `obligationsFor(tenant, await scoped.payments.allForTenant(tenant.id), today)` and take the obligations with `dueDate < today` and `paidAt === null`. Virtual ones (`paymentId === null`) go to `payments.createOpening`. Existing ones go to `payments.settleOpening(ids)`.
15. `TenantSchema.firstDueDate` must also be a real calendar date, not before `2000-01-01` and not after today plus 5 years: `Revisa la fecha: el año no parece correcto.` `validatePlan` is unchanged: a weekly agreement without an end is valid and now works.
15b. `updateTenant`: when the amount changes and the existing customer has `paymentCount === null`, before `updateWithPhoto` call `payments.materialize(tenantId, rows, String(existing.lateFeePercent ?? "0"))` with every obligation of `obligationsFor(existing, await scoped.payments.allForTenant(tenantId), todayMX())` that has `paymentId === null` and `dueDate <= todayMX()`, so a new rent never rewrites old debt.
16. `lib/timeline.ts`, new cases: `reminder.opened`: 💬 `Recordatorio abierto en WhatsApp`; `payment.undone`: ↩️ `Pago revertido: volvió a pendiente`, and when `next.voidedReceipt` is a string add ` (recibo {n} cancelado)`; `payment.reported`: 🙋 `Avisó que pagó {formatMXN(amountCentavos)}`; `payment.report_rejected`: 🚫 `Marcaste como no recibido un aviso de pago`; `organization.pay_info_updated`: 🏦 `Datos para recibir pagos actualizados`.

## Done when
- `yarn -s tsc --noEmit`, `yarn -s vitest run`, and `yarn -s eslint` on the files pass

## If blocked
Append to docs/spec/BLOCKED.md and stop.
