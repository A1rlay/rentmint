# T-003 — Collection queue, reminder text and report figures
**Depends on:** T-002     **Layer:** logic     **Size:** M     **Owner:** lead

## Goal
Pure functions decide who appears in which section of Cobranza, what the WhatsApp reminder says, and the figures in Reportes.

## Read first
- docs/spec/reference/contracts.md §lib/queue.ts and §lib/report-data.ts
- lib/ledger.ts (exports)

## Files
| Path | Action | Must export |
|---|---|---|
| lib/queue.ts | CREATE | everything in §lib/queue.ts, and `whatsappUrl(phone: string, text: string): string` |
| lib/report-data.ts | CREATE | everything in §lib/report-data.ts |
| lib/queue.test.ts | CREATE | |
| lib/report-data.test.ts | CREATE | |

## Spec
1. Pure: `today` is a parameter, no `todayMX()`, no value import from `@/lib/db`.
2. `buildQueue`, each customer goes to one place, first match wins. `account.next === null`: add 1 to `settled`. `account.overdue.length > 0`: `overdue`, with `oldest = account.overdue[0]`, `count` = unsettled obligations with `dueDate <= today`, `owedCentavos = overdueCentavos + dueTodayCentavos`. `dueTodayCentavos > 0`: `today`, `oldest = next`, `count` = unsettled obligations due today, `owedCentavos = dueTodayCentavos`. `daysUntilNext` from 1 to 7: `week`. Otherwise `later`. For `week` and `later`: `oldest = next`, `count` 1, `owedCentavos = next.owedCentavos`.
3. `daysLate` = days from `oldest.dueDate` to `today`, never below 0.
4. Order: `overdue` by `daysLate` descending, then `owedCentavos` descending. The others by `oldest.dueDate` ascending. Ties everywhere: `tenant.name.localeCompare(other, "es")`.
5. `whatsappUrl`: keep only digits of `phone`; when exactly 10 remain, put `52` in front (a local Mexican number without it opens a chat in another country). Return `https://wa.me/<digits>?text=<encodeURIComponent(text)>`.
6. `reminderText`: first name is `name.trim().split(/\s+/)[0]`. Dates use `formatES(parseISO(d), "d 'de' MMMM")`. Opening line: `Hola {first}, ` and the sentence with its first letter in lower case (changed 2027-01-01: the sender's name read oddly when the business is a person), first match wins (n and total cover unsettled obligations with `dueDate <= today`; total is their `owedCentavos`):
   - something overdue and n = 1: `Tienes pendiente un pago de {total} que venció el {date}.`
   - something overdue and n > 1: `Tienes {n} pagos pendientes por {total}; el más antiguo venció el {date}.`
   - due today: `Hoy vence tu pago de {total}.`
   - `next` exists: `Tu próximo pago de {next.owedCentavos} vence el {next date}.`
   - else: `Tu cuenta está al corriente. ¡Gracias!`
7. When something is owed and `pay` has any non-null field, add a blank line, `Puedes pagar así:` and one line per non-null field in this order: `Banco: …`, `A nombre de: …`, `CLABE: …`, then the note alone. When `portalUrl` is not null, add a blank line and `Aquí ves tu cuenta: {portalUrl}`.
8. `isValidClabe`: 18 digits and a correct control digit. Weights 3,7,1 repeated over the first 17 digits; sum of each `(digit * weight) % 10`; control = `(10 - (sum % 10)) % 10`.
9. `monthly`: 12 rows ending in the month of `today`. Collected: movements whose month, by `formatInAppTZ(receivedAt, "yyyy-MM")`, matches. Expected: `expectedCentavos` of obligations due in that month whose state is not `opening`.
10. `aging`: every obligation in `account.overdue`, by days from `dueDate` to `today`: 1 to 30, 31 to 60, 61 to 90, more than 90. `people` counts different accounts in the bucket.

## Tests (`today = "2027-01-01"`), one `it` each
Section for an overdue, a due-today, a due-in-7-days, a due-in-8-days and a fully paid customer · overdue order by days late · a customer both overdue and due today is only in `overdue` with both amounts · whatsapp number with 10 digits and with 12 digits · the five reminder sentences · reminder without `pay` has no `Puedes pagar así` · CLABE `032180000118359719` is valid and `032180000118359718` is not · `monthly` returns 12 rows, the first being February 2026 (year 2026, month 2), and a movement at `2027-01-01T05:00:00Z` counts in December 2026 · `aging` for 1, 30, 31, 90 and 91 days late.

## Done when
- `yarn -s vitest run lib/queue.test.ts lib/report-data.test.ts` passes
- `yarn -s tsc --noEmit` and `yarn -s eslint` on the four files pass

## If blocked
Append to docs/spec/BLOCKED.md and stop.
