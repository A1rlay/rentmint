# Contracts

Money is integer centavos. Dates are `YYYY-MM-DD` strings in the app's zone (`todayMX()`). Instants are `Date`.
"Ledger" = `payment_transaction` rows with `reversed_at IS NULL`. The ledger is append-only.

## lib/ledger.ts (pure: no clock, no database; `today` is a parameter)
```ts
export type LedgerTenant = Pick<Tenant, "rentSince" | "firstDueDate" | "paymentCount" | "frequency" | "anchorDayA" | "anchorDayB" | "rentAmountCentavos" | "lateFeePercent" | "lateFeeGraceDays">;
export type LedgerRow = Pick<RentPayment, "id" | "numero" | "periodYear" | "periodMonth" | "dueDate" | "expectedAmountCentavos" | "paidAmountCentavos" | "paidAt" | "lateFeeAmountCentavos" | "paymentMethod" | "paymentReference" | "receiptNumber" | "note">;
export type Obligation = {
  paymentId: string | null;      // null: perpetual obligation with no row yet
  numero: number | null; periodYear: number | null; periodMonth: number | null;
  dueDate: string;
  expectedCentavos: number; lateFeeCentavos: number; paidCentavos: number;
  owedCentavos: number;          // 0 when settled, else max(expected + lateFee - paid, 0)
  paidAt: Date | null; method: string | null; reference: string | null; note: string | null; receiptNumber: string | null;
  state: "settled" | "settled-late" | "opening" | "partial" | "overdue" | "today" | "upcoming";
};
export type Account = {
  obligations: Obligation[];     // by dueDate ascending
  next: Obligation | null;       // earliest unsettled
  overdue: Obligation[];         // unsettled, dueDate < today
  overdueCentavos: number;
  dueTodayCentavos: number;
  laterCentavos: number | null;  // unsettled with dueDate > today; null when paymentCount is null
  daysUntilNext: number | null;  // negative when late
  punctuality: number | null;    // settled on time / (settled on time or late + overdue with a balance), ignoring "opening"; null when that divisor is 0
  progress: { paid: number; total: number } | null; // null when perpetual
};
export function obligationsFor(tenant: LedgerTenant, rows: readonly LedgerRow[], today: string): Obligation[];
export function accountFor(tenant: LedgerTenant, rows: readonly LedgerRow[], today: string): Account;
export function lateFeeOn(tenant: LedgerTenant, o: Obligation, receivedOn: string): number;
export function obligationName(o: Pick<Obligation, "numero" | "periodYear" | "periodMonth" | "dueDate">, paymentCount: number | null): string;
```

## lib/queue.ts (pure)
```ts
export type QueueInput = { tenant: Tenant; account: Account; lastReminderAt: Date | null; groupName: string | null };
export type QueueRow = QueueInput & { owedCentavos: number; oldest: Obligation; count: number; daysLate: number };
export type Queue = { overdue: QueueRow[]; today: QueueRow[]; week: QueueRow[]; later: QueueRow[]; settled: number };
export function buildQueue(items: readonly QueueInput[], today: string): Queue;
export function reminderText(p: { name: string; businessName: string; account: Account; today: string; portalUrl: string | null; pay: PayInfo | null; lateFeeCentavos: number }): string;
export type PayInfo = { bank: string | null; holder: string | null; clabe: string | null; note: string | null };
export function isValidClabe(clabe: string): boolean;
export function whatsappUrl(phone: string, text: string): string;
```

## lib/report-data.ts (pure)
```ts
export type Movement = { tenantId: string; amountCentavos: number; receivedAt: Date };
export type MonthRow = { year: number; month: number; collectedCentavos: number; expectedCentavos: number };
export type Aging = { bucket: "1-30" | "31-60" | "61-90" | "90+"; centavos: number; people: number };
export function monthly(movements: readonly Movement[], accounts: readonly Account[], today: string): MonthRow[]; // 12 rows, oldest first
export function aging(accounts: readonly Account[], today: string): Aging[];  // always the 4 buckets, in that order
```

## Data layer additions (inside `dal(orgId)` unless noted)
```ts
payments.forActiveTenants(): Promise<Map<string, RentPayment[]>>
payments.movements(from: Date): Promise<Movement[]>
payments.register(p: RegisterParams): Promise<RegisterResult>
payments.undo(paymentId: string): Promise<UndoResult>
payments.receiptNumberFor(paymentId: string): Promise<string | null>
payments.createOpening(tenantId: string, rows: OpeningRow[]): Promise<number>
payments.materialize(tenantId: string, rows: OpeningRow[], lateFeePercent: string): Promise<number>
payments.settleOpening(ids: string[]): Promise<number>
payments.exportRows(): Promise<{ tenant: Pick<Tenant,"name"|"address"|"active"|"paymentCount">; payment: RentPayment }[]>
paymentReports.pending(): Promise<(PaymentReport & { tenantName: string; tenantAddress: string | null })[]>
paymentReports.reject(id: string, by: string): Promise<PaymentReport | null>
leases.endingBy(date: string): Promise<{ leaseId: string; tenantId: string; tenantName: string; endDate: string }[]>
reminders.lastByTenant(): Promise<Map<string, Date>>
organization.updatePayInfo(info: PayInfo): Promise<boolean>
// module level, portal:
getReceiptForPortal(token: string, paymentId: string): Promise<{ tenant: Tenant; ownerName: string; payment: RentPayment } | null>
createPaymentReportByToken(token: string, p: { amountCentavos: number; paidOn: string; method: string; reference: string | null }): Promise<{ ok: true; report: PaymentReport } | { ok: false; reason: "not-found" | "pending-exists" | "nothing-owed" }>
// PortalData gains: pay: PayInfo; pendingReport: PaymentReport | null
```
```ts
export type RegisterParams = {
  requestId: string;             // uuid made in the browser when the sheet opens; it is the ledger row's id
  tenant: Tenant; target: Obligation;
  amountCentavos: number;        // >= 0; 0 only with settle
  lateFeeCentavos: number; settle: boolean;
  receivedAt: Date; method: string | null; reference: string | null; note: string | null;
  createdBy: string; reportId: string | null;
};
export type RegisterResult = { ok: true; payment: RentPayment; replayed: boolean } | { ok: false; reason: "already-settled" | "too-much" | "not-found" | "changed" };
export type UndoResult = { ok: true; voidedReceipt: string | null; previous: RentPayment } | { ok: false; reason: "not-found" | "not-paid" };
export type OpeningRow = { numero: number | null; periodYear: number | null; periodMonth: number | null; dueDate: string; expectedAmountCentavos: number };
```

## Server actions
`app/(app)/cobranza/actions.ts`
```ts
registerPayment(input: { requestId: string; tenantId: string; dueDate: string; amountPesos: string; receivedOn: string; method: string; reference: string; note: string; chargeLateFee: boolean; settle: boolean; reportId: string | null }): Promise<{ ok: true; paymentId: string; settled: boolean; remainingCentavos: number; whatsappUrl: string | null } | { ok: false; error: string }>
undoPayment(tenantId: string, paymentId: string): Promise<{ ok: true } | { ok: false; error: string }>
rejectReport(reportId: string): Promise<{ ok: true } | { ok: false; error: string }>
openReminder(tenantId: string): Promise<{ ok: true; url: string } | { ok: false; error: string }>
```
`app/(app)/settings/actions.ts`: `updatePayInfo(formData: FormData): Promise<void>` (redirects like its siblings)
`app/portal/[token]/actions.ts`: `reportPayment(token: string, _prev: unknown, formData: FormData): Promise<{ ok?: boolean; error?: string }>`

## Routes
`GET /recibo/[paymentId]` PDF; session, or `?token=` of the customer's portal. `GET /reports/csv` all payments of the business.

## Audit actions added
`reminder.opened` (entity tenant) · `payment.undone` (entity rentPayment; previous = row) · `payment.reported` (actor tenant, entity tenant)
· `payment.report_rejected` (entity tenant) · `organization.pay_info_updated` (entity organization). `payment.abono` is kept for registering.
