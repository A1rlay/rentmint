import { describe, expect, it } from "vitest";
import {
  accountFor,
  lateFeeOn,
  obligationName,
  obligationsFor,
  type LedgerRow,
  type LedgerTenant,
} from "@/lib/ledger";

const TODAY = "2027-01-01";

function tenant(over: Partial<LedgerTenant> = {}): LedgerTenant {
  return {
    rentSince: "2025-06-28",
    firstDueDate: "2025-06-28",
    paymentCount: null,
    frequency: "MENSUAL",
    anchorDayA: null,
    anchorDayB: null,
    rentAmountCentavos: 850000,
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
    expectedAmountCentavos: 850000,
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
    paidAmountCentavos: over.expectedAmountCentavos ?? 850000,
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

describe("lib/ledger", () => {
  it("overdue is November and December for a monthly rent paid up to October 2026", () => {
    const rows = monthlyPaid([2025, 6], [2026, 10], 28);
    const acc = accountFor(tenant(), rows, TODAY);
    expect(acc.overdue.map((o) => o.periodMonth)).toEqual([11, 12]);
    expect(acc.overdueCentavos).toBe(1700000);
    expect(acc.laterCentavos).toBeNull();
    const jan = acc.obligations.find((o) => o.periodYear === 2027 && o.periodMonth === 1);
    expect(jan?.paymentId).toBeNull();
    expect(jan?.state).toBe("upcoming");
  });

  it("a partial December is past due and its state is partial", () => {
    const rows = [
      ...monthlyPaid([2025, 6], [2026, 10], 28),
      unpaid({
        dueDate: "2026-12-28",
        periodYear: 2026,
        periodMonth: 12,
        paidAmountCentavos: 300000,
      }),
    ];
    const acc = accountFor(tenant(), rows, TODAY);
    expect(acc.overdueCentavos).toBe(1400000);
    const dec = acc.obligations.find((o) => o.periodMonth === 12 && o.periodYear === 2026);
    expect(dec?.state).toBe("partial");
  });

  it("a rent due today is in dueTodayCentavos, overdue is empty and daysUntilNext is 0", () => {
    const rows = monthlyPaid([2026, 2], [2026, 12], 1);
    const acc = accountFor(tenant({ rentSince: "2026-02-01", firstDueDate: "2026-02-01" }), rows, TODAY);
    expect(acc.dueTodayCentavos).toBe(850000);
    expect(acc.overdue).toEqual([]);
    expect(acc.daysUntilNext).toBe(0);
  });

  it("a fixed weekly plan of 78 reports progress, next, overdue and later figures", () => {
    const rows: LedgerRow[] = [];
    let due = new Date("2026-08-07T12:00:00Z");
    for (let numero = 1; numero <= 78; numero++) {
      const dueDate = due.toISOString().slice(0, 10);
      const base = { dueDate, numero, expectedAmountCentavos: 450000 };
      if (numero <= 18) rows.push(settled(base));
      else if (numero === 19) rows.push(unpaid({ ...base, paidAmountCentavos: 100000 }));
      else rows.push(unpaid(base));
      due = new Date(due.getTime() + 7 * 24 * 60 * 60 * 1000);
    }
    const acc = accountFor(
      tenant({
        rentSince: "2026-08-07",
        firstDueDate: "2026-08-07",
        paymentCount: 78,
        frequency: "SEMANAL",
        rentAmountCentavos: 450000,
      }),
      rows,
      TODAY
    );
    expect(acc.progress).toEqual({ paid: 18, total: 78 });
    expect(acc.next?.numero).toBe(19);
    expect(acc.overdue.map((o) => o.numero)).toEqual([19, 20, 21]);
    expect(acc.obligations.find((o) => o.numero === 22)?.state).toBe("today");
    expect(acc.laterCentavos).toBe(56 * 450000);
  });

  it("a perpetual weekly plan from 2026-12-04 has numbers 1 to 4 overdue and 5 due today", () => {
    const acc = accountFor(
      tenant({
        rentSince: "2026-12-04",
        firstDueDate: "2026-12-04",
        frequency: "SEMANAL",
      }),
      [],
      TODAY
    );
    expect(acc.overdue.map((o) => o.numero)).toEqual([1, 2, 3, 4]);
    expect(acc.obligations.find((o) => o.numero === 5)?.state).toBe("today");
  });

  it("opening rows count in progress but not in punctuality", () => {
    const rows = [
      settled({ dueDate: "2026-07-07", numero: 1, paymentMethod: "opening" }),
      settled({ dueDate: "2026-08-07", numero: 2 }),
      settled({ dueDate: "2026-09-07", numero: 3, paidAt: new Date("2026-09-10T18:00:00Z") }),
    ];
    const acc = accountFor(
      tenant({
        rentSince: "2026-07-07",
        firstDueDate: "2026-07-07",
        paymentCount: 3,
        frequency: "MENSUAL",
      }),
      rows,
      TODAY
    );
    expect(acc.progress).toEqual({ paid: 3, total: 3 });
    expect(acc.punctuality).toBe(50);
  });

  it("18 on time and 3 overdue give 86 percent", () => {
    const rows = [
      ...monthlyPaid([2025, 6], [2026, 11], 28),
      unpaid({ dueDate: "2026-10-28" }),
      unpaid({ dueDate: "2026-11-28" }),
      unpaid({ dueDate: "2026-12-28" }),
    ];
    const acc = accountFor(tenant({ paymentCount: 21 }), rows, TODAY);
    expect(acc.punctuality).toBe(86);
  });

  it("2 on time, 1 late and 1 overdue give 50 percent", () => {
    const rows = [
      settled({ dueDate: "2026-08-07" }),
      settled({ dueDate: "2026-09-07" }),
      settled({ dueDate: "2026-10-07", paidAt: new Date("2026-10-10T18:00:00Z") }),
      unpaid({ dueDate: "2026-11-07" }),
    ];
    const acc = accountFor(tenant({ paymentCount: 4 }), rows, TODAY);
    expect(acc.punctuality).toBe(50);
  });

  it("nothing paid and 1 overdue give 0 percent", () => {
    const rows = [unpaid({ dueDate: "2026-12-07" })];
    const acc = accountFor(tenant({ paymentCount: 1 }), rows, TODAY);
    expect(acc.punctuality).toBe(0);
  });

  it("nothing paid and nothing overdue give null", () => {
    const rows = [unpaid({ dueDate: "2027-02-07" })];
    const acc = accountFor(tenant({ paymentCount: 1 }), rows, TODAY);
    expect(acc.punctuality).toBeNull();
  });

  it("an obligation due today and unpaid does not count", () => {
    const rows = [settled({ dueDate: "2026-12-01" }), unpaid({ dueDate: TODAY })];
    const acc = accountFor(tenant({ paymentCount: 2 }), rows, TODAY);
    expect(acc.punctuality).toBe(100);
  });

  it("the late fee is 0 when received on the last grace day and 5 percent the day after", () => {
    const t = tenant({
      rentSince: "2026-12-28",
      firstDueDate: "2026-12-28",
      paymentCount: 1,
      lateFeePercent: "5.00",
      lateFeeGraceDays: 3,
      rentAmountCentavos: 1000000,
    });
    const [o] = obligationsFor(t, [unpaid({ dueDate: "2026-12-28", numero: 1, expectedAmountCentavos: 1000000 })], TODAY);
    expect(lateFeeOn(t, o, "2026-12-31")).toBe(0);
    expect(lateFeeOn(t, o, "2027-01-01")).toBe(50000);
  });

  it("a fixed plan fully paid has no next obligation and no overdue amount", () => {
    const rows = [
      settled({ dueDate: "2026-11-07", numero: 1 }),
      settled({ dueDate: "2026-12-07", numero: 2 }),
    ];
    const acc = accountFor(
      tenant({ rentSince: "2026-11-07", firstDueDate: "2026-11-07", paymentCount: 2 }),
      rows,
      TODAY
    );
    expect(acc.next).toBeNull();
    expect(acc.overdueCentavos).toBe(0);
  });

  it("a monthly rent since 31 August is due on 30 November", () => {
    const acc = accountFor(
      tenant({ rentSince: "2026-08-31", firstDueDate: "2026-08-31" }),
      [],
      TODAY
    );
    const nov = acc.obligations.find((o) => o.periodYear === 2026 && o.periodMonth === 11);
    expect(nov?.dueDate).toBe("2026-11-30");
  });

  it("a monthly rent since 2027-03-05 gives one obligation due that day, 63 days away", () => {
    const acc = accountFor(
      tenant({ rentSince: "2027-03-05", firstDueDate: "2027-03-05" }),
      [],
      TODAY
    );
    expect(acc.obligations).toHaveLength(1);
    expect(acc.obligations[0].dueDate).toBe("2027-03-05");
    expect(acc.daysUntilNext).toBe(63);
  });

  it("a weekly plan without end from 2027-04-02 gives one obligation due that day", () => {
    const acc = accountFor(
      tenant({
        rentSince: "2027-04-02",
        firstDueDate: "2027-04-02",
        frequency: "SEMANAL",
        rentAmountCentavos: 450000,
      }),
      [],
      TODAY
    );
    expect(acc.obligations).toHaveLength(1);
    expect(acc.obligations[0].dueDate).toBe("2027-04-02");
  });

  it("obligationName gives the fixed, monthly and dated shapes", () => {
    expect(
      obligationName({ numero: 19, periodYear: null, periodMonth: null, dueDate: "2026-12-11" }, 78)
    ).toBe("Pago 19 de 78");
    expect(
      obligationName({ numero: null, periodYear: 2027, periodMonth: 1, dueDate: "2027-01-28" }, null)
    ).toBe("Enero 2027");
    expect(
      obligationName({ numero: null, periodYear: null, periodMonth: null, dueDate: "2026-12-11" }, null)
    ).toBe("Pago del 11 dic 2026");
  });
});
