import { describe, expect, it } from "vitest";
import { splitPayment } from "@/lib/pay-split";
import type { Obligation } from "@/lib/ledger";

// Only the fields splitPayment reads are meaningful; the rest is filler.
function owe(dueDate: string, owedCentavos: number, lateFeeCentavos = 0): Obligation {
  return {
    paymentId: null,
    numero: null,
    periodYear: null,
    periodMonth: null,
    dueDate,
    expectedCentavos: owedCentavos,
    lateFeeCentavos,
    paidCentavos: 0,
    owedCentavos,
    paidAt: null,
    method: null,
    reference: null,
    note: null,
    receiptNumber: null,
    state: "upcoming",
  };
}

const FEB = "2027-02-15";
const MAR = "2027-03-15";
const TWO = [owe(FEB, 850000), owe(MAR, 850000)];

describe("splitPayment", () => {
  it("settles two obligations with an amount that covers both", () => {
    const split = splitPayment({
      options: TWO,
      selectedDue: FEB,
      amountCentavos: 1700000,
      firstDueCentavos: 850000,
      firstChargesFee: false,
    });

    expect(split.parts.map((p) => [p.centavos, p.settles])).toEqual([
      [850000, true],
      [850000, true],
    ]);
    expect(split.leftCentavos).toBe(0);
    expect(split.maxCentavos).toBe(1700000);
  });

  it("settles the first and leaves the second unsettled", () => {
    const split = splitPayment({
      options: TWO,
      selectedDue: FEB,
      amountCentavos: 1000000,
      firstDueCentavos: 850000,
      firstChargesFee: false,
    });

    expect(split.parts.map((p) => [p.centavos, p.settles])).toEqual([
      [850000, true],
      [150000, false],
    ]);
    expect(split.leftCentavos).toBe(0);
  });

  it("gives one part when the amount is the first need", () => {
    const split = splitPayment({
      options: TWO,
      selectedDue: FEB,
      amountCentavos: 850000,
      firstDueCentavos: 850000,
      firstChargesFee: false,
    });

    expect(split.parts).toHaveLength(1);
    expect(split.parts[0].settles).toBe(true);
  });

  it("leaves the money that fits nowhere", () => {
    const split = splitPayment({
      options: TWO,
      selectedDue: FEB,
      amountCentavos: 1701000,
      firstDueCentavos: 850000,
      firstChargesFee: false,
    });

    expect(split.leftCentavos).toBe(1000);
    expect(split.maxCentavos).toBe(1700000);
  });

  it("starts from the selected option and never touches the ones before it", () => {
    const split = splitPayment({
      options: [owe(FEB, 850000), owe(MAR, 850000)],
      selectedDue: MAR,
      amountCentavos: 850000,
      firstDueCentavos: 850000,
      firstChargesFee: false,
    });

    expect(split.parts.map((p) => p.obligation.dueDate)).toEqual([MAR]);
    expect(split.maxCentavos).toBe(850000);
  });

  it("uses the first due amount for the first option only", () => {
    const split = splitPayment({
      options: TWO,
      selectedDue: FEB,
      amountCentavos: 1700000,
      firstDueCentavos: 892500,
      firstChargesFee: false,
    });

    expect(split.parts.map((p) => [p.centavos, p.settles])).toEqual([
      [892500, true],
      [807500, false],
    ]);
    expect(split.leftCentavos).toBe(0);
  });

  it("charges the late fee of the later options only when one is already stored", () => {
    const split = splitPayment({
      options: [owe(FEB, 850000), owe(MAR, 850000, 10000)],
      selectedDue: FEB,
      amountCentavos: 1700000,
      firstDueCentavos: 850000,
      firstChargesFee: true,
    });

    expect(split.parts.map((p) => p.chargeLateFee)).toEqual([true, true]);
  });

  it("keeps the sum of the parts and the leftover equal to the amount", () => {
    for (const amount of [0, 1, 850000, 1000000, 1700000, 2000123]) {
      const split = splitPayment({
        options: TWO,
        selectedDue: FEB,
        amountCentavos: amount,
        firstDueCentavos: 892500,
        firstChargesFee: false,
      });
      const parted = split.parts.reduce((sum, p) => sum + p.centavos, 0);
      expect(parted + split.leftCentavos).toBe(amount);
    }
  });
});
