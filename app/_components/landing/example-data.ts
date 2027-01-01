import {
  accountFor,
  obligationsFor,
  type LedgerRow,
  type LedgerTenant,
} from "@/lib/ledger";
import type { MonthItem } from "@/lib/month";

/** The day the sign-in example is drawn for. Fixed, so the example never drifts. */
export const EXAMPLE_TODAY = "2027-01-01";

type Line = {
  name: string;
  pesos: number;
  /** The first date of the line. Monthly, due on that day of each month. */
  rentSince: string;
  claimed?: boolean;
  /** The installment due on rentSince was paid early, on this day. */
  paidEarlyOn?: string;
};

const LINES: readonly Line[] = [
  { name: "Jorge Ramírez", pesos: 8500, rentSince: "2026-11-28" },
  { name: "Roberto Cantú", pesos: 7800, rentSince: "2026-12-20" },
  { name: "Héctor Salinas", pesos: 18000, rentSince: "2026-12-29" },
  { name: "Ana Sofía Morales", pesos: 9200, rentSince: "2027-01-01" },
  { name: "Miguel Ángel Ortega", pesos: 11800, rentSince: "2027-01-03" },
  { name: "Lucía Hernández", pesos: 8500, rentSince: "2027-01-05", claimed: true },
  { name: "Claudia Ibarra", pesos: 6900, rentSince: "2027-01-07" },
  {
    name: "Fernanda Ríos",
    pesos: 12500,
    rentSince: "2027-01-10",
    paidEarlyOn: "2026-12-31",
  },
  { name: "Patricia Domínguez", pesos: 12500, rentSince: "2027-01-20" },
];

/** Noon on the day, so the day's timezone never moves a payment to another date. */
function noon(day: string): Date {
  return new Date(`${day}T12:00:00`);
}

function tenantOf(line: Line): LedgerTenant {
  return {
    rentSince: line.rentSince,
    firstDueDate: line.rentSince,
    paymentCount: null,
    frequency: "MENSUAL",
    anchorDayA: null,
    anchorDayB: null,
    rentAmountCentavos: line.pesos * 100,
    lateFeePercent: "0",
    lateFeeGraceDays: 0,
  };
}

/** The payments a line already has before anyone settles anything. */
function fixedRows(line: Line): LedgerRow[] {
  if (line.paidEarlyOn === undefined) return [];
  const centavos = line.pesos * 100;
  return [
    {
      id: `example-early-${line.rentSince}`,
      numero: null,
      periodYear: Number(line.rentSince.slice(0, 4)),
      periodMonth: Number(line.rentSince.slice(5, 7)),
      dueDate: line.rentSince,
      expectedAmountCentavos: centavos,
      paidAmountCentavos: centavos,
      paidAt: noon(line.paidEarlyOn),
      lateFeeAmountCentavos: 0,
      paymentMethod: null,
      paymentReference: null,
      receiptNumber: null,
      note: null,
    },
  ];
}

/** Every open installment due up to EXAMPLE_TODAY, written as paid that day. */
function settledRows(tenant: LedgerTenant, rows: readonly LedgerRow[]): LedgerRow[] {
  return obligationsFor(tenant, rows, EXAMPLE_TODAY)
    .filter((o) => o.paidAt === null && o.dueDate <= EXAMPLE_TODAY)
    .map((o) => ({
      id: `example-settled-${o.dueDate}`,
      numero: o.numero,
      periodYear: o.periodYear,
      periodMonth: o.periodMonth,
      dueDate: o.dueDate,
      expectedAmountCentavos: o.expectedCentavos,
      paidAmountCentavos: o.expectedCentavos,
      paidAt: noon(EXAMPLE_TODAY),
      lateFeeAmountCentavos: 0,
      paymentMethod: null,
      paymentReference: null,
      receiptNumber: null,
      note: null,
    }));
}

/** The example customers for the sign-in side. `paid` names those settled up to today. */
export function exampleItems(paid: readonly string[]): MonthItem[] {
  return LINES.map((line) => {
    const tenant = tenantOf(line);
    const early = fixedRows(line);
    const rows = paid.includes(line.name)
      ? [...early, ...settledRows(tenant, early)]
      : early;
    return {
      tenantId: line.name,
      name: line.name,
      account: accountFor(tenant, rows, EXAMPLE_TODAY),
      claimed: line.claimed === true,
    };
  });
}
