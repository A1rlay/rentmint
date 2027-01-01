import { describe, expect, it } from "vitest";
import { accountFor, type LedgerRow, type LedgerTenant } from "@/lib/ledger";
import { monthStrip, type MonthItem } from "@/lib/month";

const TODAY = "2027-01-15";

function tenant(over: Partial<LedgerTenant> = {}): LedgerTenant {
  return {
    rentSince: "2026-01-05",
    firstDueDate: "2026-01-05",
    paymentCount: 12,
    frequency: "MENSUAL",
    anchorDayA: null,
    anchorDayB: null,
    rentAmountCentavos: 850000,
    lateFeePercent: "0",
    lateFeeGraceDays: 0,
    ...over,
  };
}

function row(dueDate: string, over: Partial<LedgerRow> = {}): LedgerRow {
  return {
    id: `row-${dueDate}`,
    numero: null,
    periodYear: null,
    periodMonth: null,
    dueDate,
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

function paidRow(dueDate: string, paidCentavos: number, over: Partial<LedgerRow> = {}): LedgerRow {
  return row(dueDate, {
    paidAmountCentavos: paidCentavos,
    paidAt: new Date(`${dueDate}T18:00:00Z`),
    paymentMethod: "efectivo",
    ...over,
  });
}

function item(
  tenantId: string,
  name: string,
  rows: LedgerRow[],
  claimed = false,
  over: Partial<LedgerTenant> = {}
): MonthItem {
  return {
    tenantId,
    name,
    account: accountFor(tenant(over), rows, TODAY),
    claimed,
  };
}

describe("lib/month", () => {
  it("a full payment due the 5th is one paid bar on index 4", () => {
    const strip = monthStrip(
      [item("t1", "Ana", [paidRow("2027-01-05", 850000)])],
      TODAY
    );
    expect(strip.days[4]).toEqual([
      {
        state: "paid",
        centavos: 850000,
        people: [{ name: "Ana", dueDate: "2027-01-05", centavos: 850000 }],
      },
    ]);
  });

  it("a partial 300000 of 850000 due the 10th gives paid 300000 and late 550000 on index 9", () => {
    const strip = monthStrip(
      [item("t1", "Ana", [row("2027-01-10", { paidAmountCentavos: 300000 })])],
      TODAY
    );
    expect(strip.days[9]).toEqual([
      {
        state: "paid",
        centavos: 300000,
        people: [{ name: "Ana", dueDate: "2027-01-10", centavos: 300000 }],
      },
      {
        state: "late",
        centavos: 550000,
        people: [{ name: "Ana", dueDate: "2027-01-10", centavos: 550000 }],
      },
    ]);
  });

  it("an unpaid obligation due the 15th is today", () => {
    const strip = monthStrip([item("t1", "Ana", [row("2027-01-15")])], TODAY);
    expect(strip.days[14]).toEqual([
      {
        state: "today",
        centavos: 850000,
        people: [{ name: "Ana", dueDate: "2027-01-15", centavos: 850000 }],
      },
    ]);
  });

  it("an unpaid obligation due the 20th is due, and claim when claimed and next", () => {
    const plain = monthStrip([item("t1", "Ana", [row("2027-01-20")])], TODAY);
    expect(plain.days[19]?.map((b) => b.state)).toEqual(["due"]);

    const claimed = monthStrip(
      [item("t1", "Ana", [row("2027-01-20")], true)],
      TODAY
    );
    expect(claimed.days[19]?.map((b) => b.state)).toEqual(["claim"]);
  });

  it("two customers due the same day with the same state give one bar with two people", () => {
    const strip = monthStrip(
      [
        item("t1", "Ana", [row("2027-01-20", { expectedAmountCentavos: 850000 })]),
        item("t2", "Beto", [row("2027-01-20", { expectedAmountCentavos: 600000 })]),
      ],
      TODAY
    );
    expect(strip.days[19]).toEqual([
      {
        state: "due",
        centavos: 1450000,
        people: [
          { name: "Ana", dueDate: "2027-01-20", centavos: 850000 },
          { name: "Beto", dueDate: "2027-01-20", centavos: 600000 },
        ],
      },
    ]);
  });

  it("4 old obligations give 4 bars, oldest first", () => {
    const strip = monthStrip(
      [
        item("t1", "Ana", [
          row("2026-09-05"),
          row("2026-10-05"),
          row("2026-11-05"),
          row("2026-12-05"),
        ]),
      ],
      TODAY
    );
    expect(strip.before.map((b) => b.people[0]?.dueDate)).toEqual([
      "2026-09-05",
      "2026-10-05",
      "2026-11-05",
      "2026-12-05",
    ]);
    expect(strip.before.every((b) => b.state === "late")).toBe(true);
  });

  it("5 old obligations from 5 customers give 4 bars whose last has 2 people", () => {
    const owing = [
      ["t1", "Ana", 900000],
      ["t2", "Beto", 800000],
      ["t3", "Carmen", 700000],
      ["t4", "Dario", 600000],
      ["t5", "Elena", 500000],
    ] as const;
    const strip = monthStrip(
      owing.map(([id, name, amount]) =>
        item(id, name, [row("2026-12-05", { expectedAmountCentavos: amount })])
      ),
      TODAY
    );
    expect(strip.before).toHaveLength(4);
    expect(strip.before.slice(0, 3).map((b) => b.people[0]?.name)).toEqual([
      "Ana",
      "Beto",
      "Carmen",
    ]);
    const last = strip.before[3];
    expect(last?.state).toBe("late");
    expect(last?.people.map((p) => p.name)).toEqual(["Dario", "Elena"]);
    expect(last?.centavos).toBe(1100000);
  });

  it("a customer claimed as paid is still late before this month", () => {
    const strip = monthStrip(
      [item("t1", "Ana", [row("2026-12-05")], true)],
      TODAY
    );
    expect(strip.before.map((b) => b.state)).toEqual(["late"]);
  });

  it("January has 31 days and February has 28", () => {
    expect(monthStrip([], TODAY).days).toHaveLength(31);
    expect(monthStrip([], "2027-02-10").days).toHaveLength(28);
  });

  it("collected, expected and overdue sums for a mixed month", () => {
    const strip = monthStrip(
      [
        item("t1", "Ana", [paidRow("2027-01-05", 850000)]),
        item("t2", "Beto", [row("2027-01-10", { paidAmountCentavos: 300000 })]),
        item("t3", "Carmen", [row("2027-01-20")]),
      ],
      TODAY
    );
    expect(strip.year).toBe(2027);
    expect(strip.month).toBe(1);
    expect(strip.today).toBe(15);
    expect(strip.collectedCentavos).toBe(1150000);
    expect(strip.expectedCentavos).toBe(1150000 + 550000 + 850000);
    expect(strip.overdueCentavos).toBe(550000);
    expect(strip.overduePeople).toBe(1);
    expect(strip.overdueCount).toBe(1);
  });

  it("an opening row adds nothing", () => {
    const opening = paidRow("2027-01-03", 850000, { paymentMethod: "opening" });
    const strip = monthStrip([item("t1", "Ana", [opening])], TODAY);
    expect(strip.days[2]).toEqual([]);
    expect(strip.collectedCentavos).toBe(0);
    expect(strip.expectedCentavos).toBe(0);
    expect(strip.before).toEqual([]);
  });
});
