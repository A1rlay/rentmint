# RentMind revamp: product brief (2027-01-01)

**Who:** a small Mexican owner with 4 to 60 people who pay them on a schedule (rent, car credit, land lots). They collect by
WhatsApp, cash and bank transfer. **Customers** have no account, only a private link opened on a phone.
**The one job:** "Who do I have to collect from today, how much, and did they already pay?"
The old home was a directory of equal cards: it said "Vencido", never how much, and recording a payment took four taps.

## What changes
| # | Change | Why |
|---|---|---|
| A1 | `/dashboard` becomes **Cobranza**: a sequence Por confirmar → Vencidos → Hoy → Próximos 7 días → Más adelante. Each row: person, subject, amount owed, how late, **Recordar** (WhatsApp) and **Registrar pago** | The one job, in order |
| A2 | `/tenants` is the directory (search, filter, group), a compact list | Finding someone is a different job |
| A3 | One payment sheet for every plan, opened from anywhere; partial payments for rent too; late fee can be waived | Rent could not take a partial; errors were shown as success |
| A4 | **Cómo pagarme**: bank, holder, CLABE, note in Cuenta; shown in the portal with Copiar, and in the reminder | The portal said what is owed, never where to pay |
| A5 | **Ya pagué** in the portal: the customer reports amount, date, reference; the owner confirms or rejects from Cobranza | Closes the loop |
| A6 | PDF receipt for every settled payment of every plan, also from the portal | Weekly and biweekly plans had none |
| A7 | Reports on all plans: collected vs expected per month, overdue by age, CSV of all payments | 3 of 4 dealer customers were missing |
| A8 | Contracts that end within 60 days appear in Cobranza | Nobody opens that tab to check |

## What goes
| Removed | Reason | Data |
|---|---|---|
| Customer "confirms" a payment the owner already recorded, and the owner verifies it | Ceremony without a decision; A5 replaces it | columns stay |
| Tabs Comunicaciones + Cronología | One tab **Actividad**: notes and history together | all kept and shown |
| Per-customer CSV button | Replaced by the CSV in Reportes; the ZIP (Expediente) stays | none |
| Month page and HTML receipt `/tenants/[id]/payments/…` | The sheet and the PDF do it | none |
| Portal: month grid plus a second list of the same payments | One list | none |
| Chart stacked by customer in ten colors | Answers no question | none |
| Theme button in the header | Stays in Cuenta | none |

## Defects fixed
Balance counted months not yet due ($34,000 shown, $17,000 owed) · portal balance ignored partials · reminder used the calendar
month for weekly plans, never included the portal link, and asked for money already paid · "Promedio mensual" divided this
year's total by last year's months · schedule opened on payment 1 instead of the one due · collected-this-month ignored partials.

## Out of scope
Card payments, automatic WhatsApp sending, customer accounts, teams.
