import { addDays } from "date-fns";
import type { RentPayment, Tenant } from "@/lib/db/schema";
import {
  computeLateFee,
  differenceInCalendarDays,
  dueDateFor,
  format,
  formatES,
  isLateFeeDue,
  parseISO,
  wasOnTime,
} from "@/lib/dates";
import { FREQUENCIES, buildSchedule } from "@/lib/schedule";
import type { Frequency, Installment } from "@/lib/schedule";

export type LedgerTenant = Pick<
  Tenant,
  | "rentSince"
  | "firstDueDate"
  | "paymentCount"
  | "frequency"
  | "anchorDayA"
  | "anchorDayB"
  | "rentAmountCentavos"
  | "lateFeePercent"
  | "lateFeeGraceDays"
>;

export type LedgerRow = Pick<
  RentPayment,
  | "id"
  | "numero"
  | "periodYear"
  | "periodMonth"
  | "dueDate"
  | "expectedAmountCentavos"
  | "paidAmountCentavos"
  | "paidAt"
  | "lateFeeAmountCentavos"
  | "paymentMethod"
  | "paymentReference"
  | "receiptNumber"
  | "note"
>;

export type Obligation = {
  paymentId: string | null; // null: perpetual obligation with no row yet
  numero: number | null;
  periodYear: number | null;
  periodMonth: number | null;
  dueDate: string;
  expectedCentavos: number;
  lateFeeCentavos: number;
  paidCentavos: number;
  owedCentavos: number; // 0 when settled, else max(expected + lateFee - paid, 0)
  paidAt: Date | null;
  method: string | null;
  reference: string | null;
  note: string | null;
  receiptNumber: string | null;
  state:
    | "settled"
    | "settled-late"
    | "opening"
    | "partial"
    | "overdue"
    | "today"
    | "upcoming";
};

export type Account = {
  obligations: Obligation[]; // by dueDate ascending
  next: Obligation | null; // earliest unsettled
  overdue: Obligation[]; // unsettled, dueDate < today
  overdueCentavos: number;
  dueTodayCentavos: number;
  laterCentavos: number | null; // unsettled with dueDate > today; null when paymentCount is null
  daysUntilNext: number | null; // negative when late
  punctuality: number | null; // settled on time / (settled on time or late + overdue), ignoring "opening"; null when 0
  progress: { paid: number; total: number } | null; // null when perpetual
};

type Base = Omit<Obligation, "owedCentavos" | "state">;

function fromRow(row: LedgerRow): Base {
  return {
    paymentId: row.id,
    numero: row.numero,
    periodYear: row.periodYear,
    periodMonth: row.periodMonth,
    dueDate: String(row.dueDate),
    expectedCentavos: row.expectedAmountCentavos,
    lateFeeCentavos: row.lateFeeAmountCentavos ?? 0,
    paidCentavos: row.paidAmountCentavos ?? 0,
    paidAt: row.paidAt,
    method: row.paymentMethod,
    reference: row.paymentReference,
    note: row.note,
    receiptNumber: row.receiptNumber,
  };
}

function virtualBase(o: {
  numero: number | null;
  periodYear: number | null;
  periodMonth: number | null;
  dueDate: string;
  expectedCentavos: number;
}): Base {
  return {
    paymentId: null,
    numero: o.numero,
    periodYear: o.periodYear,
    periodMonth: o.periodMonth,
    dueDate: o.dueDate,
    expectedCentavos: o.expectedCentavos,
    lateFeeCentavos: 0,
    paidCentavos: 0,
    paidAt: null,
    method: null,
    reference: null,
    note: null,
    receiptNumber: null,
  };
}

function stateFor(base: Base, today: string): Obligation["state"] {
  if (base.paidAt !== null && base.method === "opening") return "opening";
  if (base.paidAt !== null) {
    return wasOnTime(base.dueDate, base.paidAt) ? "settled" : "settled-late";
  }
  if (base.paidCentavos > 0) return "partial";
  if (base.dueDate < today) return "overdue";
  if (base.dueDate === today) return "today";
  return "upcoming";
}

function finish(base: Base, today: string): Obligation {
  const owedCentavos =
    base.paidAt !== null
      ? 0
      : Math.max(base.expectedCentavos + base.lateFeeCentavos - base.paidCentavos, 0);
  return { ...base, owedCentavos, state: stateFor(base, today) };
}

function sortObligations(list: Obligation[]): Obligation[] {
  return list.sort((a, b) => {
    if (a.dueDate < b.dueDate) return -1;
    if (a.dueDate > b.dueDate) return 1;
    return (a.numero ?? 0) - (b.numero ?? 0);
  });
}

function monthlyBases(
  tenant: LedgerTenant,
  rows: readonly LedgerRow[],
  today: string
): Base[] {
  const rentSince = String(tenant.rentSince);
  const start = parseISO(rentSince);
  const startIndex = start.getFullYear() * 12 + start.getMonth();
  const now = parseISO(today);
  const monthAfterToday = now.getFullYear() * 12 + now.getMonth() + 1;
  const endIndex = Math.max(monthAfterToday, startIndex);

  const bases: Base[] = [];
  const used = new Set<LedgerRow>();
  for (let index = startIndex; index <= endIndex; index++) {
    const year = Math.floor(index / 12);
    const month = (index % 12) + 1;
    const match = rows.find((r) => r.periodYear === year && r.periodMonth === month);
    if (match) {
      used.add(match);
      bases.push(fromRow(match));
    } else {
      bases.push(
        virtualBase({
          numero: null,
          periodYear: year,
          periodMonth: month,
          dueDate: dueDateFor(rentSince, year, month),
          expectedCentavos: tenant.rentAmountCentavos,
        })
      );
    }
  }
  for (const row of rows) {
    if (!used.has(row)) bases.push(fromRow(row));
  }
  return bases;
}

function frequencyOf(value: string): Frequency {
  const found = FREQUENCIES.find((f) => f === value);
  if (found === undefined) throw new Error(`Frecuencia inválida: "${value}"`);
  return found;
}

function openEndedBases(
  tenant: LedgerTenant,
  rows: readonly LedgerRow[],
  today: string
): Base[] {
  const firstDueDate = String(tenant.firstDueDate);
  const horizon = format(addDays(parseISO(today), 40), "yyyy-MM-dd");
  const through = firstDueDate > horizon ? firstDueDate : horizon;
  const schedule = buildSchedule({
    frequency: frequencyOf(tenant.frequency),
    anchorDayA: tenant.anchorDayA ?? undefined,
    anchorDayB: tenant.anchorDayB ?? undefined,
    count: null,
    amountCentavos: tenant.rentAmountCentavos,
    firstDueDate,
    through,
  });

  const kept: Installment[] = [];
  for (const installment of schedule) {
    kept.push(installment);
    if (installment.dueDate > today) break;
  }

  const bases: Base[] = [];
  const used = new Set<LedgerRow>();
  for (const installment of kept) {
    const match = rows.find((r) => r.numero === installment.numero);
    if (match) {
      used.add(match);
      bases.push(fromRow(match));
    } else {
      bases.push(
        virtualBase({
          numero: installment.numero,
          periodYear: null,
          periodMonth: null,
          dueDate: installment.dueDate,
          expectedCentavos: installment.expectedAmountCentavos,
        })
      );
    }
  }
  for (const row of rows) {
    if (!used.has(row)) bases.push(fromRow(row));
  }
  return bases;
}

export function obligationsFor(
  tenant: LedgerTenant,
  rows: readonly LedgerRow[],
  today: string
): Obligation[] {
  let bases: Base[];
  if (tenant.paymentCount !== null) {
    bases = rows.map(fromRow);
  } else if (tenant.frequency === "MENSUAL") {
    bases = monthlyBases(tenant, rows, today);
  } else {
    bases = openEndedBases(tenant, rows, today);
  }
  return sortObligations(bases.map((base) => finish(base, today)));
}

export function accountFor(
  tenant: LedgerTenant,
  rows: readonly LedgerRow[],
  today: string
): Account {
  const obligations = obligationsFor(tenant, rows, today);
  const unsettled = obligations.filter((o) => o.paidAt === null);
  const next = unsettled[0] ?? null;
  const overdue = unsettled.filter((o) => o.dueDate < today);
  const dueToday = unsettled.filter((o) => o.dueDate === today);
  const later = unsettled.filter((o) => o.dueDate > today);

  const sumOwed = (list: Obligation[]): number =>
    list.reduce((total, o) => total + o.owedCentavos, 0);

  const settledOnTime = obligations.filter((o) => o.state === "settled").length;
  const settledLate = obligations.filter((o) => o.state === "settled-late").length;
  const settledTotal = settledOnTime + settledLate;
  const overdueWithBalance = overdue.filter((o) => o.owedCentavos > 0).length;
  const punctualityBase = settledTotal + overdueWithBalance;

  return {
    obligations,
    next,
    overdue,
    overdueCentavos: sumOwed(overdue),
    dueTodayCentavos: sumOwed(dueToday),
    laterCentavos: tenant.paymentCount === null ? null : sumOwed(later),
    daysUntilNext:
      next === null
        ? null
        : differenceInCalendarDays(parseISO(next.dueDate), parseISO(today)),
    punctuality:
      punctualityBase === 0
        ? null
        : Math.round((100 * settledOnTime) / punctualityBase),
    progress:
      tenant.paymentCount === null
        ? null
        : {
            paid: obligations.filter((o) => o.paidAt !== null).length,
            total: tenant.paymentCount,
          },
  };
}

export function lateFeeOn(
  tenant: LedgerTenant,
  o: Obligation,
  receivedOn: string
): number {
  if (o.paidAt !== null || o.lateFeeCentavos > 0) return o.lateFeeCentavos;
  if (!isLateFeeDue(o.dueDate, tenant.lateFeeGraceDays ?? 0, receivedOn)) return 0;
  return computeLateFee(o.expectedCentavos, String(tenant.lateFeePercent ?? "0"));
}

export function obligationName(
  o: Pick<Obligation, "numero" | "periodYear" | "periodMonth" | "dueDate">,
  paymentCount: number | null
): string {
  if (paymentCount !== null && o.numero !== null) {
    return `Pago ${o.numero} de ${paymentCount}`;
  }
  if (o.periodYear !== null && o.periodMonth !== null) {
    const label = formatES(new Date(o.periodYear, o.periodMonth - 1, 1), "LLLL yyyy");
    return `${label.charAt(0).toUpperCase()}${label.slice(1)}`;
  }
  return `Pago del ${formatES(parseISO(o.dueDate), "d MMM yyyy")}`;
}
