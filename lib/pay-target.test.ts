import { describe, expect, it } from "vitest";
import type { Tenant } from "@/lib/db/schema";
import { accountFor } from "@/lib/ledger";
import { payTarget } from "@/lib/pay-target";

const TODAY = "2027-01-01";

// Only the fields payTarget reads; the rest of the row is not needed here.
const tenant = {
  id: "7d9f2c1e-3b4a-4c5d-8e6f-0a1b2c3d4e5f",
  name: "Jorge Ramírez",
  phone: "6561234567",
  rentSince: "2026-11-15",
  firstDueDate: "2026-11-15",
  paymentCount: null,
  frequency: "MENSUAL",
  anchorDayA: null,
  anchorDayB: null,
  rentAmountCentavos: 850000,
  lateFeePercent: "0",
  lateFeeGraceDays: 0,
} as Tenant;

describe("payTarget", () => {
  it("gives the two overdue months and the two that are ahead, none paid", () => {
    const account = accountFor(tenant, [], TODAY);
    const target = payTarget(tenant, account, TODAY);

    expect(target.options.map((o) => o.dueDate)).toEqual([
      "2026-11-15",
      "2026-12-15",
      "2027-01-15",
      "2027-02-15",
    ]);
    expect(target.options.every((o) => o.paidAt === null)).toBe(true);
    expect(target.hasPhone).toBe(true);
    expect(target.paymentCount).toBeNull();
  });
});
