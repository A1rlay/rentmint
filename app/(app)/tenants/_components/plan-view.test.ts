import { describe, it, expect } from "vitest";
import { buildSchedule } from "@/lib/schedule";
import {
  agreementFrom,
  paymentKey,
  summarizePlan,
  type SettlementSource,
} from "./plan-view";

const RENTAL = { rentSince: "2023-03-05", rentAmountCentavos: 500000 };

function paid(
  over: Partial<SettlementSource> & Pick<SettlementSource, "dueDate">
): SettlementSource {
  return {
    periodYear: null,
    periodMonth: null,
    paidAt: new Date("2026-01-10T12:00:00Z"),
    paidAmountCentavos: null,
    expectedAmountCentavos: 450000,
    ...over,
  };
}

describe("agreementFrom", () => {
  it("reads a pre-migration tenant row as monthly and perpetual", () => {
    // Every one of the 144 existing rows is this case. If it read as anything
    // else the rental product would break the day the columns land.
    const a = agreementFrom(RENTAL);
    expect(a.frequency).toBe("MENSUAL");
    expect(a.term).toBe("PERPETUO");
    expect(a.count).toBeNull();
    expect(a.firstDueDate).toBe("2023-03-05");
  });

  it("reads a stored fixed-term financing plan", () => {
    const a = agreementFrom({
      ...RENTAL,
      frequency: "QUINCENAL",
      term: "PLAZO_FIJO",
      paymentCount: 36,
      anchorDayA: 15,
      anchorDayB: 31,
      firstDueDate: "2026-11-15",
    });
    expect(a).toEqual({
      frequency: "QUINCENAL",
      term: "PLAZO_FIJO",
      count: 36,
      anchorDayA: 15,
      anchorDayB: 31,
      firstDueDate: "2026-11-15",
      amountCentavos: 500000,
    });
  });

  it("refuses to call a plan fixed-term when it has no count", () => {
    // A row saying PLAZO_FIJO with a null count is broken data. Trusting it
    // would render "3 de 0" — the exact fabrication this model exists to
    // prevent. It degrades to perpetual, which is still a true statement.
    const a = agreementFrom({ ...RENTAL, term: "PLAZO_FIJO", paymentCount: null });
    expect(a.term).toBe("PERPETUO");
    expect(a.count).toBeNull();
  });

  it("ignores a frequency or term this build does not know", () => {
    const a = agreementFrom({ ...RENTAL, frequency: "BIMESTRAL", term: "ROLLING" });
    expect(a.frequency).toBe("MENSUAL");
    expect(a.term).toBe("PERPETUO");
  });

  it("treats a single payment as a one-row fixed term", () => {
    const a = agreementFrom({ ...RENTAL, frequency: "UNICO" });
    expect(a.term).toBe("PLAZO_FIJO");
    expect(a.count).toBe(1);
  });
});

describe("paymentKey", () => {
  it("keys a monthly obligation on its period, not its due date", () => {
    // Due dates move when a move-in date is corrected; the period is the
    // identity the unique index has always enforced.
    expect(paymentKey({ periodYear: 2026, periodMonth: 3, dueDate: "2026-03-05" })).toBe(
      paymentKey({ periodYear: 2026, periodMonth: 3, dueDate: "2026-03-31" })
    );
  });

  it("keys a period-less obligation on its due date", () => {
    expect(paymentKey({ periodYear: null, periodMonth: null, dueDate: "2026-03-05" })).toBe(
      "d:2026-03-05"
    );
  });
});

describe("summarizePlan", () => {
  const fixed = agreementFrom({
    rentSince: "2026-01-05",
    rentAmountCentavos: 450000,
    frequency: "SEMANAL",
    term: "PLAZO_FIJO",
    paymentCount: 48,
    firstDueDate: "2026-01-05",
  });
  const fixedRows = buildSchedule({
    frequency: "SEMANAL",
    count: 48,
    amountCentavos: 450000,
    firstDueDate: "2026-01-05",
  });

  it("counts a fixed plan against its real denominator", () => {
    const s = summarizePlan(
      fixed,
      fixedRows,
      [paid({ dueDate: "2026-01-05" }), paid({ dueDate: "2026-01-12" })],
      "2026-01-20"
    );
    expect(s.remaining).toEqual({ paid: 2, total: 48 });
    expect(s.next?.dueDate).toBe("2026-01-19");
    expect(s.balanceCentavos).toBe(46 * 450000);
    expect(s.windowEnd).toBe(fixedRows[47].dueDate);
  });

  it("reports the oldest overdue obligation, not the newest", () => {
    const s = summarizePlan(fixed, fixedRows, [], "2026-02-01");
    expect(s.oldestOverdueDate).toBe("2026-01-05");
    // 5, 12, 19, 26 ene — the 2 feb row is not yet due.
    expect(s.overdueCount).toBe(4);
  });

  it("never invents a denominator for a perpetual agreement", () => {
    // The headline rule. A lease has no "24 de 36" and no honest substitute.
    const perpetual = agreementFrom(RENTAL);
    const rows = buildSchedule({
      frequency: "MENSUAL",
      count: null,
      through: "2023-06-30",
      amountCentavos: 500000,
      firstDueDate: "2023-03-05",
    });
    const s = summarizePlan(
      perpetual,
      rows,
      [paid({ periodYear: 2023, periodMonth: 3, dueDate: "2023-03-05" })],
      "2023-07-01"
    );
    expect(s.remaining).toBeNull();
    expect(s.paidCount).toBe(1);
  });

  it("has no next payment once every obligation is settled", () => {
    const rows = buildSchedule({
      frequency: "UNICO",
      count: 1,
      amountCentavos: 450000,
      firstDueDate: "2026-01-05",
    });
    const s = summarizePlan(
      agreementFrom({
        rentSince: "2026-01-05",
        rentAmountCentavos: 450000,
        frequency: "UNICO",
      }),
      rows,
      [paid({ dueDate: "2026-01-05" })],
      "2026-02-01"
    );
    expect(s.next).toBeNull();
    expect(s.balanceCentavos).toBe(0);
    expect(s.remaining).toEqual({ paid: 1, total: 1 });
  });

  it("uses the payment row's snapshotted amount over the plan's", () => {
    // The obligation's amount is snapshotted when the row is created; a later
    // rent increase must not retroactively change what was owed.
    const s = summarizePlan(
      fixed,
      fixedRows.slice(0, 2),
      [
        {
          periodYear: null,
          periodMonth: null,
          dueDate: "2026-01-05",
          paidAt: null,
          paidAmountCentavos: null,
          expectedAmountCentavos: 300000,
        },
      ],
      "2026-01-01"
    );
    expect(s.balanceCentavos).toBe(300000 + 450000);
  });
});
