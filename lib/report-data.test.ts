import { describe, expect, it } from "vitest";
import { accountFor, type LedgerRow, type LedgerTenant } from "@/lib/ledger";
import { aging, monthly, type Movement } from "@/lib/report-data";

const TODAY = "2027-01-01";

const LEDGER_TENANT: LedgerTenant = {
  rentSince: "2025-06-28",
  firstDueDate: "2025-06-28",
  paymentCount: 12,
  frequency: "MENSUAL",
  anchorDayA: null,
  anchorDayB: null,
  rentAmountCentavos: 850000,
  lateFeePercent: "0",
  lateFeeGraceDays: 0,
};

function due(id: string, dueDate: string): LedgerRow {
  return {
    id,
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
  };
}

describe("lib/report-data", () => {
  it("monthly returns 12 rows, the first being February 2026, and counts a movement by its app-zone month", () => {
    const movements: Movement[] = [
      {
        tenantId: "tenant-1",
        amountCentavos: 850000,
        receivedAt: new Date("2027-01-01T05:00:00Z"),
      },
    ];
    const rows = monthly(movements, [], TODAY);
    expect(rows).toHaveLength(12);
    expect(rows[0]).toMatchObject({ year: 2026, month: 2 });
    expect(rows[10]).toMatchObject({ year: 2026, month: 12, collectedCentavos: 850000 });
    expect(rows[11]).toMatchObject({ year: 2027, month: 1, collectedCentavos: 0 });
  });

  it("aging sorts overdue obligations into 1-30, 31-60, 61-90 and 90+ days late", () => {
    const accounts = [
      accountFor(LEDGER_TENANT, [due("a", "2026-12-31")], TODAY), // 1 day
      accountFor(LEDGER_TENANT, [due("b", "2026-12-02")], TODAY), // 30 days
      accountFor(LEDGER_TENANT, [due("c", "2026-12-01")], TODAY), // 31 days
      accountFor(LEDGER_TENANT, [due("d", "2026-10-03")], TODAY), // 90 days
      accountFor(LEDGER_TENANT, [due("e", "2026-10-02")], TODAY), // 91 days
    ];
    expect(aging(accounts, TODAY)).toEqual([
      { bucket: "1-30", centavos: 1700000, people: 2 },
      { bucket: "31-60", centavos: 850000, people: 1 },
      { bucket: "61-90", centavos: 850000, people: 1 },
      { bucket: "90+", centavos: 850000, people: 1 },
    ]);
  });
});
