import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  TIMEZONE,
  todayMX,
  dueDateFor,
  collectionColor,
  wasOnTime,
  isLateFeeDue,
  computeLateFee,
  formatMXN,
  formatPhone,
  parsePesosToCentavos,
  allPeriodsFrom,
} from "./dates";

/**
 * CHARACTERIZATION TESTS — these pin what `lib/dates.ts` does *today*,
 * not what it arguably should do. Several cases below assert behavior we
 * have already identified as questionable; each is marked QUIRK and cites
 * why it is pinned rather than fixed. A future change to any QUIRK case
 * should update the test in the same commit, so the diff reads as a
 * deliberate behavior change rather than an accidental regression.
 *
 * This is the safety net for the customer/agreement refactor. The money
 * math had no test coverage before this file.
 */

// Ciudad Juárez, mid-June: Mountain Daylight Time, UTC-6.
// 18:00Z is 12:00 local, comfortably mid-day, so the local calendar date
// is unambiguous regardless of how the runner's own TZ is configured.
const NOON_MX_JUNE = new Date("2026-06-15T18:00:00Z");

describe("TIMEZONE", () => {
  it("is Ciudad Juárez, which follows US DST rules unlike the rest of Mexico", () => {
    expect(TIMEZONE).toBe("America/Ciudad_Juarez");
  });
});

describe("todayMX", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("returns the local calendar date in the app timezone", () => {
    vi.setSystemTime(NOON_MX_JUNE);
    expect(todayMX()).toBe("2026-06-15");
  });

  it("still reports the previous day when UTC has already rolled over", () => {
    // 04:00Z on the 16th is 22:00 on the 15th in Ciudad Juárez (UTC-6).
    // This is the exact window that misnumbers receipts in lib/dal.ts,
    // which uses server-local getFullYear() instead of this helper.
    vi.setSystemTime(new Date("2026-06-16T04:00:00Z"));
    expect(todayMX()).toBe("2026-06-15");
  });
});

describe("dueDateFor", () => {
  it("uses the move-in day of month", () => {
    expect(dueDateFor("2024-03-15", 2026, 6)).toBe("2026-06-15");
  });

  it("clamps to the last day of a short month", () => {
    // Moved in Jan 31 → February has no 31st.
    expect(dueDateFor("2024-01-31", 2026, 2)).toBe("2026-02-28");
  });

  it("clamps to Feb 29 in a leap year", () => {
    expect(dueDateFor("2024-01-31", 2028, 2)).toBe("2028-02-29");
  });

  it("clamps a 31st to a 30-day month", () => {
    expect(dueDateFor("2024-01-31", 2026, 4)).toBe("2026-04-30");
  });

  it("does not clamp when the month is long enough", () => {
    expect(dueDateFor("2024-01-31", 2026, 7)).toBe("2026-07-31");
  });

  it("handles the first of the month", () => {
    expect(dueDateFor("2024-01-01", 2026, 2)).toBe("2026-02-01");
  });
});

describe("collectionColor", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOON_MX_JUNE); // todayMX() === "2026-06-15"
  });
  afterEach(() => vi.useRealTimers());

  it("is red when the due date has passed", () => {
    expect(collectionColor("2026-06-14")).toBe("red");
  });

  it("is yellow on the due date itself", () => {
    expect(collectionColor("2026-06-15")).toBe("yellow");
  });

  it("is yellow at 13 days out", () => {
    expect(collectionColor("2026-06-28")).toBe("yellow");
  });

  /**
   * QUIRK: the JSDoc on collectionColor says "yellow: due within 7 days"
   * and "green: due in 7+ days", but the implementation branches on
   * `diff < 14`. The code is the source of truth for this test; the
   * comment is what is wrong. Pinned at 14 so that correcting the
   * threshold to 7 is a visible, intentional change rather than a silent
   * one — and so nobody "fixes" the comment by editing the code.
   */
  it("QUIRK: turns green at 14 days, not the 7 the doc comment claims", () => {
    expect(collectionColor("2026-06-28")).toBe("yellow"); // 13 days
    expect(collectionColor("2026-06-29")).toBe("green"); //  14 days
  });

  it("is green far in the future", () => {
    expect(collectionColor("2026-07-15")).toBe("green");
  });
});

describe("wasOnTime", () => {
  // End of 2026-06-15 in Ciudad Juárez (UTC-6) === 2026-06-16T05:59:59Z
  it("counts a payment made during the due day", () => {
    expect(wasOnTime("2026-06-15", new Date("2026-06-15T18:00:00Z"))).toBe(true);
  });

  it("counts a payment made in the final second of the due day", () => {
    expect(wasOnTime("2026-06-15", new Date("2026-06-16T05:59:59Z"))).toBe(true);
  });

  it("rejects a payment made one second into the next day", () => {
    expect(wasOnTime("2026-06-15", new Date("2026-06-16T06:00:00Z"))).toBe(false);
  });

  it("counts a payment made well before the due date", () => {
    expect(wasOnTime("2026-06-15", new Date("2026-06-01T12:00:00Z"))).toBe(true);
  });

  /**
   * QUIRK: the cutoff is built from the literal string "T23:59:59", so the
   * final second of the due day (23:59:59.001 – 23:59:59.999 local) counts
   * as late. A sub-second window nobody will hit in practice, pinned so the
   * boundary is documented rather than rediscovered.
   */
  it("QUIRK: the last fractional second of the due day counts as late", () => {
    expect(wasOnTime("2026-06-15", new Date("2026-06-16T05:59:59.500Z"))).toBe(
      false
    );
  });
});

describe("isLateFeeDue", () => {
  it("is false on the due date with no grace", () => {
    expect(isLateFeeDue("2026-06-15", 0, "2026-06-15")).toBe(false);
  });

  it("is true the day after the due date with no grace", () => {
    expect(isLateFeeDue("2026-06-15", 0, "2026-06-16")).toBe(true);
  });

  it("is false on the last day of the grace period", () => {
    expect(isLateFeeDue("2026-06-15", 3, "2026-06-18")).toBe(false);
  });

  it("is true the day after the grace period ends", () => {
    expect(isLateFeeDue("2026-06-15", 3, "2026-06-19")).toBe(true);
  });

  it("is false before the due date", () => {
    expect(isLateFeeDue("2026-06-15", 0, "2026-06-01")).toBe(false);
  });

  it("handles grace periods that span a month boundary", () => {
    expect(isLateFeeDue("2026-06-28", 5, "2026-07-03")).toBe(false);
    expect(isLateFeeDue("2026-06-28", 5, "2026-07-04")).toBe(true);
  });

  describe("without an explicit checkDate", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(NOON_MX_JUNE); // todayMX() === "2026-06-15"
    });
    afterEach(() => vi.useRealTimers());

    it("falls back to today", () => {
      expect(isLateFeeDue("2026-06-14", 0)).toBe(true);
      expect(isLateFeeDue("2026-06-15", 0)).toBe(false);
    });

    /**
     * This fallback is what caused the late-fee bug fixed in
     * app/(app)/tenants/actions.ts — a back-dated payment was judged
     * against today rather than the date it was actually made. The
     * fallback itself is correct; omitting checkDate at the call site
     * was not.
     */
    it("judges a long-past due date as late regardless of when it was paid", () => {
      expect(isLateFeeDue("2026-01-05", 3)).toBe(true);
      expect(isLateFeeDue("2026-01-05", 3, "2026-01-06")).toBe(false);
    });
  });
});

describe("computeLateFee", () => {
  it("applies a whole percentage", () => {
    expect(computeLateFee(500000, "5.00")).toBe(25000);
  });

  it("returns 0 for a zero percentage", () => {
    expect(computeLateFee(500000, "0")).toBe(0);
    expect(computeLateFee(500000, "0.00")).toBe(0);
  });

  it("rounds to the nearest centavo", () => {
    // 333333 * 0.05 === 16666.65
    expect(computeLateFee(333333, "5.00")).toBe(16667);
  });

  it("handles fractional percentages", () => {
    expect(computeLateFee(100000, "2.5")).toBe(2500);
  });

  it("returns an integer number of centavos", () => {
    expect(Number.isInteger(computeLateFee(123457, "3.33"))).toBe(true);
  });

  /**
   * QUIRK: an unparseable percentage silently yields no fee rather than
   * throwing. Safe in the charging direction (never over-charges), but it
   * means a malformed lateFeePercent is invisible at runtime.
   */
  it("QUIRK: silently returns 0 for an unparseable percentage", () => {
    expect(computeLateFee(500000, "abc")).toBe(0);
    expect(computeLateFee(500000, "")).toBe(0);
  });

  it("returns 0 when the base amount is 0", () => {
    expect(computeLateFee(0, "5.00")).toBe(0);
  });
});

describe("parsePesosToCentavos", () => {
  it("parses a bare integer", () => {
    expect(parsePesosToCentavos("5000")).toBe(500000);
  });

  it("parses thousands separators", () => {
    expect(parsePesosToCentavos("5,000")).toBe(500000);
  });

  it("parses decimals", () => {
    expect(parsePesosToCentavos("5000.50")).toBe(500050);
  });

  it("parses a fully decorated amount", () => {
    expect(parsePesosToCentavos("$5,000.00 MXN")).toBe(500000);
  });

  it("throws on unparseable input", () => {
    expect(() => parsePesosToCentavos("abc")).toThrow("Monto inválido");
  });

  it("throws on empty input", () => {
    expect(() => parsePesosToCentavos("")).toThrow("Monto inválido");
  });

  it("rounds sub-centavo input to the nearest centavo", () => {
    expect(parsePesosToCentavos("5000.555")).toBe(500056);
  });

  it("survives float representation error", () => {
    // 0.07 * 100 === 7.000000000000001 in IEEE 754
    expect(parsePesosToCentavos("0.07")).toBe(7);
    expect(Number.isInteger(parsePesosToCentavos("0.07"))).toBe(true);
  });

  it("accepts zero", () => {
    expect(parsePesosToCentavos("0")).toBe(0);
  });

  /**
   * QUIRK: the strip regex is a character class, /[$,\sMXN]/g, so it
   * removes any individual M, X or N anywhere in the string rather than
   * the literal token "MXN". Harmless for real money input, but it means
   * garbage containing those letters can parse successfully.
   */
  it("QUIRK: strips M, X and N as individual characters, not as 'MXN'", () => {
    expect(parsePesosToCentavos("5000 MN")).toBe(500000);
    // "N5X0M0" loses N, X and M, leaving "500" — five hundred pesos.
    expect(parsePesosToCentavos("N5X0M0")).toBe(50000);
  });
});

describe("formatPhone", () => {
  it("returns an empty string for null or undefined", () => {
    expect(formatPhone(null)).toBe("");
    expect(formatPhone(undefined)).toBe("");
    expect(formatPhone("")).toBe("");
  });

  it("groups a Mexican number with country code", () => {
    expect(formatPhone("+521234567890")).toBe("+52 123 456 7890");
  });

  it("groups a bare 10-digit number", () => {
    expect(formatPhone("1234567890")).toBe("123 456 7890");
  });

  it("strips existing punctuation before regrouping", () => {
    expect(formatPhone("+52 (123) 456-7890")).toBe("+52 123 456 7890");
  });

  it("returns the raw input when it contains no digits", () => {
    expect(formatPhone("no digits here")).toBe("no digits here");
  });

  /**
   * QUIRK: the JSDoc says the final chunk takes 4 digits, but the loop
   * emits 3-digit groups while more than 4 remain and then dumps whatever
   * is left. That only lands on 4 when (digits - 4) is divisible by 3 — a
   * 10-digit national number works, an 8-digit one leaves a stub group.
   */
  it("QUIRK: the final group is only 4 digits when the length happens to fit", () => {
    expect(formatPhone("+521234567890")).toBe("+52 123 456 7890"); // 10 → fits
    expect(formatPhone("+5212345678")).toBe("+52 123 456 78"); //     8 → stub
  });
});

describe("formatMXN", () => {
  it("formats a whole peso amount", () => {
    expect(formatMXN(500000)).toBe("$5,000.00");
  });

  it("formats zero", () => {
    expect(formatMXN(0)).toBe("$0.00");
  });

  it("always shows two decimal places", () => {
    expect(formatMXN(500050)).toBe("$5,000.50");
    expect(formatMXN(1)).toBe("$0.01");
  });

  it("formats a negative amount", () => {
    expect(formatMXN(-500000)).toBe("-$5,000.00");
  });
});

describe("allPeriodsFrom", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOON_MX_JUNE); // todayMX() === "2026-06-15"
  });
  afterEach(() => vi.useRealTimers());

  it("runs from the move-in month through one month past today", () => {
    expect(allPeriodsFrom("2026-05-10")).toEqual([
      { year: 2026, month: 5 },
      { year: 2026, month: 6 },
      { year: 2026, month: 7 },
    ]);
  });

  it("includes a single move-in month plus the lookahead", () => {
    expect(allPeriodsFrom("2026-06-01")).toEqual([
      { year: 2026, month: 6 },
      { year: 2026, month: 7 },
    ]);
  });

  it("crosses a year boundary", () => {
    const periods = allPeriodsFrom("2025-11-15");
    expect(periods[0]).toEqual({ year: 2025, month: 11 });
    expect(periods[periods.length - 1]).toEqual({ year: 2026, month: 7 });
    expect(periods).toHaveLength(9);
  });

  it("returns strictly consecutive months with no gaps", () => {
    const periods = allPeriodsFrom("2025-01-31");
    for (let i = 1; i < periods.length; i++) {
      const prev = periods[i - 1].year * 12 + periods[i - 1].month;
      expect(periods[i].year * 12 + periods[i].month).toBe(prev + 1);
    }
  });
});
