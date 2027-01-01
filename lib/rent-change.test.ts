import { describe, expect, it } from "vitest";
import {
  defaultRentStart,
  planRentChange,
  rentNow,
  rentStartLabel,
  rentStarts,
} from "@/lib/rent-change";
import type { LedgerRow, LedgerTenant } from "@/lib/ledger";

const TODAY = "2027-01-01";

function tenant(over: Partial<LedgerTenant> = {}): LedgerTenant {
  return {
    rentSince: "2025-01-07",
    firstDueDate: "2025-01-07",
    paymentCount: null,
    frequency: "MENSUAL",
    anchorDayA: null,
    anchorDayB: null,
    rentAmountCentavos: 330000,
    lateFeePercent: "0",
    lateFeeGraceDays: 0,
    ...over,
  };
}

function unpaid(over: Partial<LedgerRow> & Pick<LedgerRow, "dueDate">): LedgerRow {
  return {
    id: `row-${over.dueDate}-${over.numero ?? "m"}`,
    numero: null,
    periodYear: null,
    periodMonth: null,
    expectedAmountCentavos: 330000,
    paidAmountCentavos: 0,
    paidAt: null,
    lateFeeAmountCentavos: 0,
    paymentMethod: null,
    paymentReference: null,
    receiptNumber: null,
    note: null,
    ...over,
  };
}

// Paid at 18:00 UTC on the due date, which is the same calendar day in Juárez.
function settled(over: Partial<LedgerRow> & Pick<LedgerRow, "dueDate">): LedgerRow {
  return unpaid({
    paidAmountCentavos: over.expectedAmountCentavos ?? 330000,
    paidAt: new Date(`${over.dueDate}T18:00:00Z`),
    paymentMethod: "efectivo",
    ...over,
  });
}

function monthlyPaid(
  from: [number, number],
  to: [number, number],
  day: number
): LedgerRow[] {
  const rows: LedgerRow[] = [];
  let year = from[0];
  let month = from[1];
  while (year < to[0] || (year === to[0] && month <= to[1])) {
    const dueDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    rows.push(settled({ dueDate, periodYear: year, periodMonth: month }));
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return rows;
}

describe("lib/rent-change", () => {
  it("starts run January 2027 through January 2028 and the default is 2027-01-07", () => {
    const rows = monthlyPaid([2025, 1], [2026, 12], 7);
    const starts = rentStarts(tenant(), rows, TODAY);
    expect(starts).toHaveLength(13);
    expect(starts[0].dueDate).toBe("2027-01-07");
    expect(starts[12].dueDate).toBe("2028-01-07");
    expect(defaultRentStart(starts, TODAY)).toBe("2027-01-07");
  });

  it("the label of the first start gives its month and its due date", () => {
    const rows = monthlyPaid([2025, 1], [2026, 12], 7);
    const [first] = rentStarts(tenant(), rows, TODAY);
    expect(rentStartLabel(first, null)).toBe("Enero 2027 (7 ene 2027)");
  });

  it("an unpaid December 2026 is a start, the default stays 2027-01-07, and a change from there writes December at 330000", () => {
    const rows = monthlyPaid([2025, 1], [2026, 11], 7);
    const starts = rentStarts(tenant(), rows, TODAY);
    expect(starts[0].dueDate).toBe("2026-12-07");
    expect(defaultRentStart(starts, TODAY)).toBe("2027-01-07");
    const change = planRentChange(tenant(), rows, TODAY, "2027-01-07");
    expect(change?.write.map((w) => [w.dueDate, w.expectedAmountCentavos])).toEqual([
      ["2026-12-07", 330000],
    ]);
    expect(change?.reprice).toEqual([]);
  });

  it("a change from 2027-03-07 writes January and February at 330000 and reprices nothing", () => {
    const rows = monthlyPaid([2025, 1], [2026, 12], 7);
    const change = planRentChange(tenant(), rows, TODAY, "2027-03-07");
    expect(change?.write.map((w) => [w.dueDate, w.expectedAmountCentavos])).toEqual([
      ["2027-01-07", 330000],
      ["2027-02-07", 330000],
    ]);
    expect(change?.reprice).toEqual([]);
  });

  it("a written unpaid February is repriced by a change from 2027-01-07, and not by one from 2027-03-07", () => {
    const rows = [
      ...monthlyPaid([2025, 1], [2026, 12], 7),
      unpaid({ dueDate: "2027-02-07", periodYear: 2027, periodMonth: 2 }),
    ];
    const february = rows[rows.length - 1];
    expect(planRentChange(tenant(), rows, TODAY, "2027-01-07")?.reprice).toEqual([february.id]);
    expect(planRentChange(tenant(), rows, TODAY, "2027-03-07")?.reprice).toEqual([]);
  });

  it("a January with a partial payment is not a start, and planning from it gives null", () => {
    const rows = [
      ...monthlyPaid([2025, 1], [2026, 12], 7),
      unpaid({
        dueDate: "2027-01-07",
        periodYear: 2027,
        periodMonth: 1,
        paidAmountCentavos: 100000,
      }),
    ];
    const starts = rentStarts(tenant(), rows, TODAY);
    expect(starts[0].dueDate).toBe("2027-02-07");
    expect(planRentChange(tenant(), rows, TODAY, "2027-01-07")).toBeNull();
  });

  it("rentNow with January and February written at 330000 and the tenant at 360000 gives 330000 now and 360000 from 2027-03-07", () => {
    const rows = [
      ...monthlyPaid([2025, 1], [2026, 12], 7),
      unpaid({ dueDate: "2027-01-07", periodYear: 2027, periodMonth: 1 }),
      unpaid({ dueDate: "2027-02-07", periodYear: 2027, periodMonth: 2 }),
    ];
    expect(rentNow(tenant({ rentAmountCentavos: 360000 }), rows, TODAY)).toEqual({
      centavos: 330000,
      next: { centavos: 360000, from: "2027-03-07" },
    });
  });

  it("rentNow without a pending change gives next null", () => {
    const rows = monthlyPaid([2025, 1], [2026, 12], 7);
    expect(rentNow(tenant(), rows, TODAY)).toEqual({ centavos: 330000, next: null });
  });

  it("a weekly customer starts after the last paid payment, and a change from the second start writes the first", () => {
    const weekly = tenant({
      rentSince: "2026-12-07",
      firstDueDate: "2026-12-07",
      frequency: "SEMANAL",
    });
    const rows = [settled({ dueDate: "2026-12-07", numero: 1 })];
    const starts = rentStarts(weekly, rows, TODAY);
    expect(starts.length).toBeGreaterThan(1);
    expect(starts.every((o) => o.dueDate > "2026-12-07")).toBe(true);
    const second = starts[1].dueDate;
    const change = planRentChange(weekly, rows, TODAY, second);
    expect(change?.write.map((w) => w.dueDate)).toEqual([starts[0].dueDate]);
  });

  it("a fixed-term customer with three rows, the first paid: a change from the third writes nothing and reprices only the third", () => {
    const fixed = tenant({
      rentSince: "2027-01-07",
      firstDueDate: "2027-01-07",
      paymentCount: 3,
    });
    const rows = [
      settled({ dueDate: "2027-01-07", numero: 1 }),
      unpaid({ dueDate: "2027-02-07", numero: 2 }),
      unpaid({ dueDate: "2027-03-07", numero: 3 }),
    ];
    const change = planRentChange(fixed, rows, TODAY, "2027-03-07");
    expect(change?.write).toEqual([]);
    expect(change?.reprice).toEqual([rows[2].id]);
  });
});
