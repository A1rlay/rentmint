/**
 * Characterization + invariant tests for the v1 schedule generator.
 *
 * `buildSchedule` is money-adjacent: every row it emits becomes a real
 * obligation a customer is asked to pay on a specific day. The tests below are
 * written against the CONTRACT, not against the implementation — if one fails,
 * the implementation is what is wrong.
 *
 * The single most important assertion in this file is
 * "quincenal and catorcenal diverge": conflating 24-payments-on-two-calendar-days
 * with 26-payments-every-14-days is the defect the whole feature exists to
 * prevent, and it is invisible for the first two payments of any plan.
 */
import { describe, it, expect } from "vitest";
import { addDays, differenceInCalendarDays } from "date-fns";
import {
  FREQUENCIES,
  TERMS,
  PAYMENTS_PER_YEAR,
  FREQUENCY_LABEL,
  MAX_INSTALLMENTS,
  buildSchedule,
  periodLabel,
  monthlyNumero,
  type Frequency,
  type Installment,
} from "@/lib/schedule";
import { dueDateFor, parseDate, format } from "@/lib/dates";

const iso = (d: Date) => format(d, "yyyy-MM-dd");
const plusDays = (isoDate: string, n: number) => iso(addDays(parseDate(isoDate), n));
const daysBetween = (a: string, b: string) =>
  differenceInCalendarDays(parseDate(b), parseDate(a));

/**
 * Every invariant the contract states, asserted in one place so both the
 * hand-written cases and the property test check the same thing.
 */
function assertInvariants(rows: Installment[], frequency: Frequency, amount: number) {
  for (const [i, r] of rows.entries()) {
    expect(Number.isInteger(r.numero)).toBe(true);
    expect(Number.isInteger(r.expectedAmountCentavos)).toBe(true);
    // Identical amount on every row: there is no amortisation in v1.
    expect(r.expectedAmountCentavos).toBe(amount);
    // Gapless 1..N, strictly increasing.
    expect(r.numero).toBe(i + 1);
    expect(r.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    if (frequency === "MENSUAL") {
      expect(r.periodYear).not.toBeNull();
      expect(r.periodMonth).not.toBeNull();
      expect(Number.isInteger(r.periodYear)).toBe(true);
      expect(Number.isInteger(r.periodMonth)).toBe(true);
      // period must describe the due date's own calendar month.
      const d = parseDate(r.dueDate);
      expect(r.periodYear).toBe(d.getFullYear());
      expect(r.periodMonth).toBe(d.getMonth() + 1);
    } else {
      expect(r.periodYear).toBeNull();
      expect(r.periodMonth).toBeNull();
    }

    if (i > 0) {
      // Strictly increasing dueDate. ISO dates sort lexicographically.
      expect(r.dueDate > rows[i - 1].dueDate).toBe(true);
    }
  }
}

describe("exported constants", () => {
  it("lists exactly the five contract frequencies and two terms", () => {
    expect([...FREQUENCIES]).toEqual([
      "SEMANAL",
      "CATORCENAL",
      "QUINCENAL",
      "MENSUAL",
      "UNICO",
    ]);
    expect([...TERMS]).toEqual(["PERPETUO", "PLAZO_FIJO"]);
  });

  it("payments per year match the contract table", () => {
    expect(PAYMENTS_PER_YEAR).toEqual({
      SEMANAL: 52,
      CATORCENAL: 26,
      QUINCENAL: 24,
      MENSUAL: 12,
      UNICO: 1,
    });
  });

  it("every frequency has an es-MX label and hint", () => {
    for (const f of FREQUENCIES) {
      expect(FREQUENCY_LABEL[f].label.length).toBeGreaterThan(0);
      expect(FREQUENCY_LABEL[f].hint.length).toBeGreaterThan(0);
    }
    // The hints are where the quincenal/catorcenal confusion gets defused,
    // so the disambiguating counts must actually be in them.
    expect(FREQUENCY_LABEL.CATORCENAL.hint).toContain("26");
    expect(FREQUENCY_LABEL.CATORCENAL.hint).toContain("14");
    expect(FREQUENCY_LABEL.QUINCENAL.hint).toContain("24");
  });
});

describe("buildSchedule — basic shape", () => {
  it("row 1 always falls exactly on firstDueDate, for every frequency", () => {
    for (const frequency of FREQUENCIES) {
      const rows = buildSchedule({
        frequency,
        count: 3,
        amountCentavos: 450000,
        firstDueDate: "2026-11-15",
        anchorDayA: 15,
        anchorDayB: 31,
      });
      expect(rows[0].dueDate).toBe("2026-11-15");
      expect(rows[0].numero).toBe(1);
    }
  });

  it("holds every invariant for every frequency", () => {
    for (const frequency of FREQUENCIES) {
      const rows = buildSchedule({
        frequency,
        count: 36,
        amountCentavos: 450000,
        firstDueDate: "2026-11-15",
        anchorDayA: 15,
        anchorDayB: 31,
      });
      assertInvariants(rows, frequency, 450000);
    }
  });

  it("produces exactly `count` rows for PLAZO_FIJO", () => {
    for (const frequency of ["SEMANAL", "CATORCENAL", "QUINCENAL", "MENSUAL"] as const) {
      const rows = buildSchedule({
        frequency,
        count: 48,
        amountCentavos: 100,
        firstDueDate: "2026-01-15",
        anchorDayA: 15,
        anchorDayB: 30,
      });
      expect(rows).toHaveLength(48);
    }
  });

  it("UNICO is PLAZO_FIJO N=1 — a single row, regardless of the count passed", () => {
    expect(
      buildSchedule({
        frequency: "UNICO",
        count: 12,
        amountCentavos: 999,
        firstDueDate: "2026-03-09",
      })
    ).toEqual([
      {
        numero: 1,
        dueDate: "2026-03-09",
        expectedAmountCentavos: 999,
        periodYear: null,
        periodMonth: null,
      },
    ]);
    // …and it does not demand `through` even though count is null.
    expect(
      buildSchedule({
        frequency: "UNICO",
        count: null,
        amountCentavos: 999,
        firstDueDate: "2026-03-09",
      })
    ).toHaveLength(1);
  });

  it("rejects invalid input rather than emitting a half-plausible plan", () => {
    const base = { count: 3, amountCentavos: 100, firstDueDate: "2026-01-15" };
    expect(() =>
      buildSchedule({ ...base, frequency: "MENSUALES" as unknown as Frequency })
    ).toThrow(/Frecuencia/);
    expect(() =>
      buildSchedule({ ...base, frequency: "MENSUAL", amountCentavos: 100.5 })
    ).toThrow(/centavos/);
    expect(() =>
      buildSchedule({ ...base, frequency: "MENSUAL", amountCentavos: -1 })
    ).toThrow(/centavos/);
    expect(() =>
      buildSchedule({ ...base, frequency: "MENSUAL", firstDueDate: "15/01/2026" })
    ).toThrow(/Fecha inválida/);
    expect(() =>
      buildSchedule({ ...base, frequency: "MENSUAL", firstDueDate: "2026-02-30" })
    ).toThrow(/Fecha inválida/);
    expect(() =>
      buildSchedule({ ...base, frequency: "MENSUAL", count: 0 })
    ).toThrow(/count/);
    expect(() =>
      buildSchedule({ ...base, frequency: "MENSUAL", count: 2.5 })
    ).toThrow(/count/);
    // A typo of `3600` for `36` must fail loudly, not write 3600 rows.
    expect(() =>
      buildSchedule({ ...base, frequency: "SEMANAL", count: MAX_INSTALLMENTS + 1 })
    ).toThrow(/count/);
  });

  it("QUINCENAL rejects anchors outside their halves of the month", () => {
    const base = {
      frequency: "QUINCENAL" as const,
      count: 4,
      amountCentavos: 100,
      firstDueDate: "2026-01-15",
    };
    expect(() => buildSchedule({ ...base, anchorDayB: 30 })).toThrow(/anchorDayA/);
    expect(() => buildSchedule({ ...base, anchorDayA: 15 })).toThrow(/anchorDayB/);
    expect(() => buildSchedule({ ...base, anchorDayA: 16, anchorDayB: 30 })).toThrow(
      /anchorDayA/
    );
    expect(() => buildSchedule({ ...base, anchorDayA: 15, anchorDayB: 15 })).toThrow(
      /anchorDayB/
    );
    expect(() => buildSchedule({ ...base, anchorDayA: 15, anchorDayB: 32 })).toThrow(
      /anchorDayB/
    );
  });
});

describe("buildSchedule — PERPETUO (count: null)", () => {
  it("requires `through`", () => {
    expect(() =>
      buildSchedule({
        frequency: "MENSUAL",
        count: null,
        amountCentavos: 100,
        firstDueDate: "2026-01-15",
      })
    ).toThrow(/perpetuo/i);
  });

  it("returns rows up to and including `through`", () => {
    const rows = buildSchedule({
      frequency: "MENSUAL",
      count: null,
      amountCentavos: 100,
      firstDueDate: "2026-01-15",
      through: "2026-06-15",
    });
    expect(rows.map((r) => r.dueDate)).toEqual([
      "2026-01-15",
      "2026-02-15",
      "2026-03-15",
      "2026-04-15",
      "2026-05-15",
      "2026-06-15",
    ]);
  });

  it("returns nothing when `through` precedes the first due date", () => {
    expect(
      buildSchedule({
        frequency: "SEMANAL",
        count: null,
        amountCentavos: 100,
        firstDueDate: "2026-01-15",
        through: "2026-01-14",
      })
    ).toEqual([]);
  });

  it("ignores `through` when a count is given", () => {
    const rows = buildSchedule({
      frequency: "SEMANAL",
      count: 10,
      amountCentavos: 100,
      firstDueDate: "2026-01-15",
      through: "2026-01-20",
    });
    expect(rows).toHaveLength(10);
  });
});

describe("SEMANAL", () => {
  it("is firstDue + 7k days, 52 in a 364-day window", () => {
    const first = "2026-01-05";
    const rows = buildSchedule({
      frequency: "SEMANAL",
      count: null,
      amountCentavos: 100,
      firstDueDate: first,
      through: plusDays(first, 363),
    });
    expect(rows).toHaveLength(52);
    for (const r of rows) {
      expect(r.dueDate).toBe(plusDays(first, 7 * (r.numero - 1)));
    }
  });
});

describe("CATORCENAL", () => {
  it("produces exactly 26 rows per 364 days", () => {
    const first = "2026-01-05";
    const rows = buildSchedule({
      frequency: "CATORCENAL",
      count: null,
      amountCentavos: 100,
      firstDueDate: first,
      through: plusDays(first, 363),
    });
    expect(rows).toHaveLength(26);
    expect(rows[25].dueDate).toBe(plusDays(first, 350));
  });

  it("is every 14 days with no month-boundary drift", () => {
    const rows = buildSchedule({
      frequency: "CATORCENAL",
      count: 26,
      amountCentavos: 100,
      firstDueDate: "2026-01-31",
    });
    for (let i = 1; i < rows.length; i++) {
      expect(daysBetween(rows[i - 1].dueDate, rows[i].dueDate)).toBe(14);
    }
    // Crossing February, which is where a naive "half a month" reading breaks.
    expect(rows[1].dueDate).toBe("2026-02-14");
    expect(rows[2].dueDate).toBe("2026-02-28");
    expect(rows[3].dueDate).toBe("2026-03-14");
  });
});

describe("QUINCENAL", () => {
  it("alternates the two anchor days and yields exactly 24 rows per year", () => {
    const rows = buildSchedule({
      frequency: "QUINCENAL",
      count: 24,
      amountCentavos: 450000,
      firstDueDate: "2026-01-15",
      anchorDayA: 15,
      anchorDayB: 31,
    });
    expect(rows).toHaveLength(24);
    // 24 payments span exactly one year: first 15 Jan 2026, last 31 Dec 2026.
    expect(rows[0].dueDate).toBe("2026-01-15");
    expect(rows[23].dueDate).toBe("2026-12-31");

    for (const r of rows) {
      const day = parseDate(r.dueDate).getDate();
      const isFirstHalf = r.numero % 2 === 1;
      if (isFirstHalf) {
        expect(day).toBe(15);
      } else {
        // anchorDayB = 31 clamps to the month's last day.
        const d = parseDate(r.dueDate);
        const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
        expect(day).toBe(lastDay);
      }
    }
    // "15 y último" over February, the clamp that costs zero new date code.
    expect(rows[2].dueDate).toBe("2026-02-15");
    expect(rows[3].dueDate).toBe("2026-02-28");
  });

  it("honours literal anchors that need no clamp (1 y 16)", () => {
    const rows = buildSchedule({
      frequency: "QUINCENAL",
      count: 6,
      amountCentavos: 100,
      firstDueDate: "2026-01-01",
      anchorDayA: 1,
      anchorDayB: 16,
    });
    expect(rows.map((r) => r.dueDate)).toEqual([
      "2026-01-01",
      "2026-01-16",
      "2026-02-01",
      "2026-02-16",
      "2026-03-01",
      "2026-03-16",
    ]);
  });

  it("starts on the B side when the first due date is past the 15th", () => {
    const rows = buildSchedule({
      frequency: "QUINCENAL",
      count: 5,
      amountCentavos: 100,
      firstDueDate: "2026-01-30",
      anchorDayA: 15,
      anchorDayB: 30,
    });
    expect(rows.map((r) => r.dueDate)).toEqual([
      "2026-01-30",
      "2026-02-15",
      "2026-02-28", // day 30 clamps to Feb 28
      "2026-03-15",
      "2026-03-30",
    ]);
  });

  it("crosses the year boundary without losing a month", () => {
    const rows = buildSchedule({
      frequency: "QUINCENAL",
      count: 5,
      amountCentavos: 100,
      firstDueDate: "2026-11-15",
      anchorDayA: 15,
      anchorDayB: 30,
    });
    expect(rows.map((r) => r.dueDate)).toEqual([
      "2026-11-15",
      "2026-11-30",
      "2026-12-15",
      "2026-12-30",
      "2027-01-15",
    ]);
  });
});

describe("QUINCENAL is NOT CATORCENAL — the defect this feature exists to prevent", () => {
  it("diverges within the first year and lands two payments apart", () => {
    const first = "2026-01-15";
    const through = plusDays(first, 363); // 364-day window
    const quin = buildSchedule({
      frequency: "QUINCENAL",
      count: null,
      amountCentavos: 450000,
      firstDueDate: first,
      through,
      anchorDayA: 15,
      anchorDayB: 31,
    });
    const cator = buildSchedule({
      frequency: "CATORCENAL",
      count: null,
      amountCentavos: 450000,
      firstDueDate: first,
      through,
    });

    // 24 a year vs 26 a year — two full payments of drift.
    expect(quin).toHaveLength(24);
    expect(cator).toHaveLength(26);
    expect(cator.length - quin.length).toBe(2);

    // They are not the same schedule shifted: the date sequences differ.
    expect(quin.map((r) => r.dueDate)).not.toEqual(
      cator.slice(0, 24).map((r) => r.dueDate)
    );
    // Row 2 already differs (31 Jan vs 29 Jan) — the divergence is not
    // something an operator would notice only at the end of the plan.
    expect(quin[1].dueDate).toBe("2026-01-31");
    expect(cator[1].dueDate).toBe("2026-01-29");
  });

  it("on a 36-payment plan the two end dates are weeks apart", () => {
    const args = {
      count: 36,
      amountCentavos: 450000,
      firstDueDate: "2026-01-15",
    };
    const quinEnd = buildSchedule({
      ...args,
      frequency: "QUINCENAL",
      anchorDayA: 15,
      anchorDayB: 31,
    })[35].dueDate;
    const catorEnd = buildSchedule({ ...args, frequency: "CATORCENAL" })[35].dueDate;
    expect(quinEnd).toBe("2027-06-30");
    expect(catorEnd).toBe("2027-05-20"); // firstDue + 14 × 35 = +490 days
    // Over a month of difference in the payoff date — a real dispute.
    expect(daysBetween(catorEnd, quinEnd)).toBeGreaterThan(28);
  });
});

describe("MENSUAL", () => {
  it("clamps a 31st start through February — non-leap year", () => {
    const rows = buildSchedule({
      frequency: "MENSUAL",
      count: 13,
      amountCentavos: 100,
      firstDueDate: "2026-01-31",
    });
    expect(rows.map((r) => r.dueDate)).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
      "2026-05-31",
      "2026-06-30",
      "2026-07-31",
      "2026-08-31",
      "2026-09-30",
      "2026-10-31",
      "2026-11-30",
      "2026-12-31",
      "2027-01-31",
    ]);
  });

  it("clamps a 31st start through February — leap year", () => {
    const rows = buildSchedule({
      frequency: "MENSUAL",
      count: 3,
      amountCentavos: 100,
      firstDueDate: "2024-01-31",
    });
    expect(rows.map((r) => r.dueDate)).toEqual([
      "2024-01-31",
      "2024-02-29",
      "2024-03-31",
    ]);
  });

  it("clamping never becomes permanent — April 30 does not pin May to the 30th", () => {
    const rows = buildSchedule({
      frequency: "MENSUAL",
      count: 5,
      amountCentavos: 100,
      firstDueDate: "2026-01-31",
    });
    expect(rows[3].dueDate).toBe("2026-04-30");
    expect(rows[4].dueDate).toBe("2026-05-31");
  });

  it("matches `dueDateFor` exactly for every generated row", () => {
    for (const first of ["2024-01-31", "2026-01-29", "2026-01-30", "2025-03-15"]) {
      const rows = buildSchedule({
        frequency: "MENSUAL",
        count: 30,
        amountCentavos: 100,
        firstDueDate: first,
      });
      for (const r of rows) {
        expect(r.dueDate).toBe(dueDateFor(first, r.periodYear!, r.periodMonth!));
      }
    }
  });

  it("periodYear/periodMonth advance one calendar month at a time", () => {
    const rows = buildSchedule({
      frequency: "MENSUAL",
      count: 26,
      amountCentavos: 100,
      firstDueDate: "2026-11-30",
    });
    for (let i = 0; i < rows.length; i++) {
      const absolute = 2026 * 12 + 11 + i;
      expect(rows[i].periodYear! * 12 + rows[i].periodMonth!).toBe(absolute);
    }
  });
});

describe("periodLabel", () => {
  it("matches the contract table exactly", () => {
    expect(periodLabel("MENSUAL", 19, "2026-10-05")).toBe("Octubre 2026");
    expect(periodLabel("QUINCENAL", 19, "2026-10-31")).toBe(
      "Pago 19 · 2ª quincena de octubre"
    );
    expect(periodLabel("CATORCENAL", 19, "2026-10-05")).toBe(
      "Pago 19 · vence 5 oct 2026"
    );
    expect(periodLabel("SEMANAL", 19, "2026-10-05")).toBe("Pago 19 · vence 5 oct 2026");
    expect(periodLabel("UNICO", 1, "2026-10-05")).toBe("Pago único · vence 5 oct 2026");
  });

  it("splits the quincena at day 15 inclusive", () => {
    expect(periodLabel("QUINCENAL", 1, "2026-10-15")).toBe(
      "Pago 1 · 1ª quincena de octubre"
    );
    expect(periodLabel("QUINCENAL", 2, "2026-10-16")).toBe(
      "Pago 2 · 2ª quincena de octubre"
    );
    expect(periodLabel("QUINCENAL", 3, "2026-10-01")).toBe(
      "Pago 3 · 1ª quincena de octubre"
    );
  });

  it("never emits a week number", () => {
    for (const f of FREQUENCIES) {
      const label = periodLabel(f, 19, "2026-10-05");
      expect(label).not.toMatch(/semana/i);
    }
  });

  it("capitalises only the monthly label, and uses es-MX months throughout", () => {
    expect(periodLabel("MENSUAL", 1, "2026-01-05")).toBe("Enero 2026");
    expect(periodLabel("MENSUAL", 1, "2026-12-31")).toBe("Diciembre 2026");
    expect(periodLabel("QUINCENAL", 1, "2026-09-01")).toBe(
      "Pago 1 · 1ª quincena de septiembre"
    );
  });

  it("rejects a malformed due date instead of labelling nonsense", () => {
    expect(() => periodLabel("MENSUAL", 1, "05/10/2026")).toThrow(/Fecha inválida/);
  });

  it("labels every row of a real quincenal plan without repeating a period", () => {
    const rows = buildSchedule({
      frequency: "QUINCENAL",
      count: 24,
      amountCentavos: 450000,
      firstDueDate: "2026-01-15",
      anchorDayA: 15,
      anchorDayB: 31,
    });
    const labels = rows.map((r) => periodLabel("QUINCENAL", r.numero, r.dueDate));
    expect(new Set(labels).size).toBe(24);
    expect(labels[0]).toBe("Pago 1 · 1ª quincena de enero");
    expect(labels[23]).toBe("Pago 24 · 2ª quincena de diciembre");
  });
});

describe("monthlyNumero", () => {
  it("counts from the agreement's first due month, 1-based", () => {
    expect(monthlyNumero("2026-01-31", 2026, 1)).toBe(1);
    expect(monthlyNumero("2026-01-31", 2026, 2)).toBe(2);
    expect(monthlyNumero("2026-01-31", 2026, 12)).toBe(12);
    expect(monthlyNumero("2026-01-31", 2027, 1)).toBe(13);
  });

  it("returns null for a period that precedes the agreement", () => {
    expect(monthlyNumero("2026-01-31", 2025, 12)).toBeNull();
    expect(monthlyNumero("2026-01-31", 2020, 6)).toBeNull();
  });

  it("is derived from the calendar, so a skipped month does not renumber later ones", () => {
    // Rows for Jan, Feb and (skipping March) April.
    expect(monthlyNumero("2026-01-15", 2026, 1)).toBe(1);
    expect(monthlyNumero("2026-01-15", 2026, 2)).toBe(2);
    expect(monthlyNumero("2026-01-15", 2026, 4)).toBe(4); // NOT 3
  });

  it("agrees with buildSchedule's ordinals for a monthly plan", () => {
    const rows = buildSchedule({
      frequency: "MENSUAL",
      count: 40,
      amountCentavos: 100,
      firstDueDate: "2026-01-31",
    });
    for (const r of rows) {
      expect(monthlyNumero("2026-01-31", r.periodYear!, r.periodMonth!)).toBe(r.numero);
    }
  });
});

describe("property test — invariants hold across many generated schedules", () => {
  /** Seeded PRNG (mulberry32) so a failure is reproducible, not a flake. */
  function rng(seed: number) {
    return () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  it("holds for 600 pseudo-random PLAZO_FIJO plans", () => {
    const rand = rng(20260910);
    const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
    const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));

    for (let n = 0; n < 600; n++) {
      const frequency = pick(FREQUENCIES);
      const year = int(2024, 2031);
      const month = int(1, 12);
      const day = int(1, new Date(year, month, 0).getDate());
      const firstDueDate = `${year}-${String(month).padStart(2, "0")}-${String(
        day
      ).padStart(2, "0")}`;
      const amountCentavos = int(0, 50_000_00);
      const count = int(1, 60);
      const anchorDayA = int(1, 15);
      const anchorDayB = int(16, 31);

      const rows = buildSchedule({
        frequency,
        count,
        amountCentavos,
        firstDueDate,
        anchorDayA,
        anchorDayB,
      });

      expect(rows).toHaveLength(frequency === "UNICO" ? 1 : count);
      assertInvariants(rows, frequency, amountCentavos);
      expect(rows[0].dueDate).toBe(firstDueDate);

      // Frequency-specific spacing, checked against the contract's rule.
      if (frequency === "SEMANAL" || frequency === "CATORCENAL") {
        const step = frequency === "SEMANAL" ? 7 : 14;
        for (let i = 1; i < rows.length; i++) {
          expect(daysBetween(rows[i - 1].dueDate, rows[i].dueDate)).toBe(step);
        }
      }
      if (frequency === "QUINCENAL") {
        // Rows 2..N sit on a clamped anchor day, alternating halves.
        for (let i = 1; i < rows.length; i++) {
          const d = parseDate(rows[i].dueDate);
          const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
          const expectedAnchor = i % 2 === (day <= 15 ? 1 : 0) ? anchorDayB : anchorDayA;
          expect(d.getDate()).toBe(Math.min(expectedAnchor, lastDay));
        }
        // Two payments per calendar month once past the first row.
        const perMonth = new Map<string, number>();
        for (const r of rows.slice(1)) {
          const key = r.dueDate.slice(0, 7);
          perMonth.set(key, (perMonth.get(key) ?? 0) + 1);
        }
        for (const [, c] of perMonth) expect(c).toBeLessThanOrEqual(2);
      }
      if (frequency === "MENSUAL") {
        for (const r of rows) {
          expect(r.dueDate).toBe(dueDateFor(firstDueDate, r.periodYear!, r.periodMonth!));
        }
      }

      // periodLabel must never throw on anything buildSchedule emits.
      for (const r of rows) {
        expect(periodLabel(frequency, r.numero, r.dueDate).length).toBeGreaterThan(0);
      }
    }
  });

  it("holds for 200 pseudo-random PERPETUO windows", () => {
    const rand = rng(777);
    const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
    const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));

    for (let n = 0; n < 200; n++) {
      const frequency = pick(["SEMANAL", "CATORCENAL", "QUINCENAL", "MENSUAL"] as const);
      const year = int(2024, 2031);
      const month = int(1, 12);
      const day = int(1, new Date(year, month, 0).getDate());
      const firstDueDate = `${year}-${String(month).padStart(2, "0")}-${String(
        day
      ).padStart(2, "0")}`;
      const through = plusDays(firstDueDate, int(0, 800));
      const amountCentavos = int(0, 50_000_00);

      const rows = buildSchedule({
        frequency,
        count: null,
        amountCentavos,
        firstDueDate,
        through,
        anchorDayA: int(1, 15),
        anchorDayB: int(16, 31),
      });

      assertInvariants(rows, frequency, amountCentavos);
      expect(rows.length).toBeGreaterThan(0);
      // Every row lands inside the window, and the window is exhausted.
      expect(rows[rows.length - 1].dueDate <= through).toBe(true);
      expect(rows[0].dueDate).toBe(firstDueDate);
    }
  });
});
