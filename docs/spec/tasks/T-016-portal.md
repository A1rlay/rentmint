# T-016 — The customer's page
**Depends on:** T-011, T-006     **Layer:** frontend     **Size:** M     **Owner:** lead

## Goal
The customer opens their link and sees what they owe, how to pay it, a way to say they paid, and their receipts.

## Read first
- docs/spec/mock/index.html lines 721 to 732, 800 to 805 (`portalMain`, `portalPays`). Never read line 5.
- app/portal/[token]/page.tsx: what it reads, `PortalAnnouncements`, the bills and the lease documents
- app/portal/[token]/actions.ts: `reportPayment`; lib/ledger.ts; lib/money.ts
- app/rm.css: the parts "Customer portal" and "Fields" (the `rm-` classes live there)

## Files
| Path | Action | Must export |
|---|---|---|
| app/portal/[token]/page.tsx | EDIT: new markup, `accountFor` for every figure | default page |
| app/portal/[token]/_components/report-payment.tsx | CREATE | default `ReportPayment` |
| app/portal/[token]/_components/copy-button.tsx | CREATE | default `CopyButton` |
| app/portal/[token]/_components/payment-history.tsx | CREATE | default `PaymentHistory` |
| app/portal/[token]/_components/payment-detail-list.tsx | DELETE | |

## Spec
1. Every figure comes from `accountFor(tenant, payments, todayMX())`. Remove `nextCollection`, `allPeriodsFrom`, `dueDateFor`, the month grid, the plan card, the identity card and the status card.
2. Shell: `rm-portal` › `rm-portal__in` › header, `main.rm-portal__cols`, footer as the mock. Header right: `Tu cuenta con {ownerName}`. Footer: the sentence of the mock.
3. First panel (`rm-due`), with `{first}` the first word of the name:
   - something due by today: `Hola, {first}. Debes` and the sum of overdue and today; then `rm-due__list`, one `li` per obligation with `dueDate <= today` and unsettled: its name, the owed amount, and `Venció el {d MMM}` in danger ink or `Vence hoy` in warning ink; when part is paid, a second line `Ya abonaste {amount}`. More than 4: the first 3 and a last line `y {n} más` with their sum. Then, when there is an obligation after today, `El siguiente vence el {d 'de' MMMM}: {amount}`.
   - nothing due but a next one: `Hola, {first}. Tu próximo pago`, its amount, and `{obligationName}, vence el {d 'de' MMMM}`. No list.
   - nothing left: `Hola, {first}` and, as the figure, `Estás al corriente`; under it `No tienes pagos pendientes.`
   - With a `progress`, at the bottom of this panel: `rm-progress` and `{paid} de {total} pagos hechos`.
4. Second panel `Cómo pagar`, when `pay` has any field: `Banco`, `A nombre de` in `rm-kv`; the `rm-clabe` box with the CLABE grouped `3 3 11 1` and `CopyButton` (copies the 18 digits, `Copiar`, `Copiado` for 1.6 s); the note under it. Without any field the panel is titled `¿Ya pagaste?` and holds only rule 5.
5. `ReportPayment` is drawn inside the second panel, under the payment details and separated from them by the space of the mock; it is never a panel of its own. It is a client component (`useActionState` over `reportPayment.bind(null, token)`), only when the account has something unsettled:
   - `pendingReport` exists: the `rm-sent` block: `Avisaste que pagaste {amount}` and `Cuando {ownerName} lo confirme, verás tu recibo aquí.`
   - else the button `Ya pagué` (line, large, full width) that shows the form: `Cuánto pagaste` (name `amount`, starts as what is due by today, or the next amount), `Qué día` (name `paidOn`, date, max today, starts today), `Cómo` (name `method`, `rm-seg` Transferencia, Efectivo, Depósito, Otro), `Referencia (si la tienes)` (name `reference`, placeholder `Folio o clave de rastreo`), and the button `Avisar a {ownerName}`, `Avisando…` while sending. An error in a `rm-error` with `role="alert"`; what was typed stays.
   - When the latest report was rejected, this card cannot know it; nothing is shown.
6. `Avisos`: the existing announcements with the same data and rules, as `rm-note` rows inside one `rm-panel rm-panel--pad`. Keep `AnnouncementContent`. Without announcements the panel is absent.
7. `PaymentHistory` (client), panel `Tus pagos`: every settled obligation that is not `opening`, latest first; name, `Pagado el {d MMM}` + ` · {method}` or `, con retraso` for `settled-late`; amount; link `Recibo` to `/recibo/{paymentId}?token={token}` (new tab). The first 4, then the quiet button `Ver los {n} anteriores` (`Ver el anterior`). Without any, the panel is absent.
8. `Servicios`: the existing bills that are not paid, and up to 3 paid ones, each with its type; under it `{Mes} {yyyy}` from `periodYear` and `periodMonth` (first letter upper case) and, when it has `paidAt`, ` · Pagado el {d MMM}`; a status `Pendiente` (neutral) or `Pagado` (success); the amount when it has one; and `Ver recibo` with the existing `DocumentViewButton` when it has an image. Absent without bills.
9. `Tu contrato`: `rm-kv` with the address when it has one (label `Concepto`, which is right for a home, a car or a lot), `Pago` → amount and `cada día {n}`, `cada semana`, `cada quincena` or `cada 14 días`; for `UNICO` only the amount; `Vigencia` → `{d MMM yyyy} a {d MMM yyyy}` when the lease has dates; and the existing lease documents with their labels.
10. Left column: panels of rules 3 to 5. Right column: the others. `metadata`: `robots: { index: false, follow: false }` and the title `Tu cuenta · RentMind`; keep any that exists.

## Done when
- `yarn -s tsc --noEmit` passes
- `yarn -s eslint "app/portal"` passes
- `curl -s -o /dev/null -w "%{http_code}" http://localhost:3100/portal/demo-token-1-xxxxxxxxxxxxxxxx` prints 200

## If blocked
Append to docs/spec/BLOCKED.md and stop.
