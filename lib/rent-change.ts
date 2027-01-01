import { addMonths } from "date-fns";
import { format, formatES, parseISO } from "@/lib/dates";
import { obligationName, obligationsFor } from "@/lib/ledger";
import type { LedgerRow, LedgerTenant, Obligation } from "@/lib/ledger";

export type RentChange = {
  write: { numero: number | null; periodYear: number | null; periodMonth: number | null; dueDate: string; expectedAmountCentavos: number }[];
  reprice: string[];
};

export type RentNow = { centavos: number; next: { centavos: number; from: string } | null };

/** The obligations from today through eleven months after it. */
function yearAhead(tenant: LedgerTenant, rows: readonly LedgerRow[], today: string): Obligation[] {
  const far = format(addMonths(parseISO(today), 11), "yyyy-MM-dd");
  // `state` in this list is measured against `far`, so nothing here may read it.
  return obligationsFor(tenant, rows, far);
}

/** The obligations a new amount may start from: those after the last one that has money on it. */
export function rentStarts(tenant: LedgerTenant, rows: readonly LedgerRow[], today: string): Obligation[] {
  const list = yearAhead(tenant, rows, today);
  let last = -1;
  list.forEach((o, index) => {
    if (o.paidAt !== null || o.paidCentavos > 0) last = index;
  });
  return list.slice(last + 1);
}

/** The label of a start in the picker: its name, with its due date when the name alone does not say which day. */
export function rentStartLabel(o: Obligation, paymentCount: number | null): string {
  const name = obligationName(o, paymentCount);
  if (paymentCount === null && o.periodMonth === null) return name;
  return `${name} (${formatES(parseISO(o.dueDate), "d MMM yyyy")})`;
}

/** The first start due after today, else the last start; null when there are no starts. */
export function defaultRentStart(starts: readonly Obligation[], today: string): string | null {
  const future = starts.find((o) => o.dueDate > today);
  if (future !== undefined) return future.dueDate;
  if (starts.length === 0) return null;
  return starts[starts.length - 1].dueDate;
}

/**
 * What a new amount from `from` changes. Null when `from` is not a start.
 * `write` is what is due before `from` and not yet written; `reprice` is the
 * unpaid rows from `from` onward.
 */
export function planRentChange(
  tenant: LedgerTenant,
  rows: readonly LedgerRow[],
  today: string,
  from: string
): RentChange | null {
  const starts = rentStarts(tenant, rows, today);
  if (!starts.some((o) => o.dueDate === from)) return null;

  const write = yearAhead(tenant, rows, today)
    .filter((o) => o.paymentId === null && o.dueDate < from)
    .map((o) => ({
      numero: o.numero,
      periodYear: o.periodYear,
      periodMonth: o.periodMonth,
      dueDate: o.dueDate,
      expectedAmountCentavos: o.expectedCentavos,
    }));
  const reprice = starts.flatMap((o) =>
    o.paymentId !== null && o.dueDate >= from ? [o.paymentId] : []
  );
  return { write, reprice };
}

/**
 * The amount due now, and the amount the tenant's rent changes to when a
 * pending change is still ahead of the next unpaid obligation.
 */
export function rentNow(tenant: LedgerTenant, rows: readonly LedgerRow[], today: string): RentNow {
  const upcoming = yearAhead(tenant, rows, today).filter(
    (o) => o.paidAt === null && o.dueDate >= today
  );
  const first = upcoming[0];
  if (first === undefined || first.expectedCentavos === tenant.rentAmountCentavos) {
    return { centavos: tenant.rentAmountCentavos, next: null };
  }
  const found = upcoming.find((o) => o.expectedCentavos === tenant.rentAmountCentavos);
  if (found === undefined) return { centavos: tenant.rentAmountCentavos, next: null };
  return {
    centavos: first.expectedCentavos,
    next: { centavos: tenant.rentAmountCentavos, from: found.dueDate },
  };
}
