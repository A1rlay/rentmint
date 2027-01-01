import { describe, expect, it } from "vitest";
import type { Account, Obligation } from "@/lib/ledger";
import { planView } from "@/lib/plan-rows";

const TODAY = "2027-01-01";
const DAY = 24 * 60 * 60 * 1000;

function isoAt(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function ob(
  numero: number,
  dueDate: string,
  state: Obligation["state"],
  paidCentavos = 0
): Obligation {
  const settled = state === "settled" || state === "settled-late" || state === "opening";
  return {
    paymentId: `pay-${numero}`,
    numero,
    periodYear: null,
    periodMonth: null,
    dueDate,
    expectedCentavos: 850000,
    lateFeeCentavos: 0,
    paidCentavos: settled ? 850000 : paidCentavos,
    owedCentavos: settled ? 0 : 850000 - paidCentavos,
    paidAt: settled ? new Date(`${dueDate}T12:00:00Z`) : null,
    method: settled ? "efectivo" : null,
    reference: null,
    note: null,
    receiptNumber: null,
    state,
  };
}

/** Only `obligations` matters to planView; the rest of Account is empty. */
function account(obligations: Obligation[]): Account {
  return {
    obligations,
    next: null,
    overdue: [],
    overdueCentavos: 0,
    dueTodayCentavos: 0,
    laterCentavos: null,
    daysUntilNext: null,
    punctuality: null,
    progress: null,
  };
}

describe("planView", () => {
  it("splits a monthly customer with 3 paid, 2 overdue and a future one", () => {
    const list = [
      ob(1, "2026-08-15", "settled"),
      ob(2, "2026-09-15", "settled"),
      ob(3, "2026-10-15", "settled"),
      ob(4, "2026-11-15", "overdue"),
      ob(5, "2026-12-15", "overdue"),
      ob(6, "2027-01-15", "upcoming"),
    ];
    const view = planView(account(list), TODAY);

    expect(view.track.map((p) => p.s)).toEqual([
      "paid",
      "paid",
      "paid",
      "late",
      "late",
      "next",
    ]);
    expect(view.hiddenInTrack).toBe(0);
    expect(view.before).toEqual([list[0], list[1]]);
    expect(view.main).toEqual([list[2], list[3], list[4], list[5]]);
    expect(view.after).toEqual([]);
  });

  it("splits a 78-week plan with 46 paid, 1 overdue and 1 due today (before 45, main 4, after 29)", () => {
    const base = Date.UTC(2027, 0, 1) - 47 * 7 * DAY;
    const list: Obligation[] = [];
    for (let i = 0; i < 78; i++) {
      const dueDate = isoAt(base + i * 7 * DAY);
      const state: Obligation["state"] =
        i < 46 ? "settled" : i === 46 ? "overdue" : i === 47 ? "today" : "upcoming";
      list.push(ob(i + 1, dueDate, state));
    }
    const view = planView(account(list), TODAY);

    expect(view.before).toHaveLength(45);
    expect(view.main).toHaveLength(4);
    expect(view.after).toHaveLength(29);
    expect(view.main.map((o) => o.numero)).toEqual([46, 47, 48, 49]);
    expect(view.track).toHaveLength(78);
    expect(view.track[46]?.s).toBe("late");
    expect(view.track[47]?.s).toBe("next");
    expect(view.track[48]?.s).toBe("");
  });

  it("puts every unpaid plan in main, with nothing paid", () => {
    const list = [
      ob(1, "2026-11-15", "overdue"),
      ob(2, "2026-12-15", "overdue"),
      ob(3, "2027-01-15", "upcoming"),
      ob(4, "2027-02-15", "upcoming"),
    ];
    const view = planView(account(list), TODAY);

    expect(view.before).toEqual([]);
    expect(view.main).toEqual([list[0], list[1], list[2]]);
    expect(view.after).toEqual([list[3]]);
    expect(view.track.map((p) => p.s)).toEqual(["late", "late", "next", ""]);
  });

  it("puts the last obligation in main when everything is paid, with after empty", () => {
    const list = [
      ob(1, "2026-10-15", "settled"),
      ob(2, "2026-11-15", "settled-late"),
      ob(3, "2026-12-15", "settled"),
    ];
    const view = planView(account(list), TODAY);

    expect(view.main).toEqual([list[2]]);
    expect(view.before).toEqual([list[0], list[1]]);
    expect(view.after).toEqual([]);
    expect(view.track.map((p) => p.s)).toEqual(["paid", "slow", "paid"]);
  });

  it("shows one paid in advance, out of order, exactly once", () => {
    const list = [
      ob(1, "2026-10-15", "settled"),
      ob(2, "2026-11-15", "overdue"),
      ob(3, "2026-12-15", "settled"),
      ob(4, "2027-01-15", "upcoming"),
    ];
    const view = planView(account(list), TODAY);

    const all = [...view.before, ...view.main, ...view.after];
    expect(all).toHaveLength(list.length);
    expect(new Set(all).size).toBe(list.length);
    expect(view.main).toEqual([list[1], list[2], list[3]]);
    expect(view.before).toEqual([list[0]]);
    expect(view.after).toEqual([]);
  });

  it("keeps the track to the last 156 obligations and counts the rest", () => {
    const base = Date.UTC(2026, 0, 1);
    const list: Obligation[] = [];
    for (let i = 0; i < 200; i++) {
      list.push(ob(i + 1, isoAt(base + i * 7 * DAY), "settled"));
    }
    const view = planView(account(list), TODAY);

    expect(view.track).toHaveLength(156);
    expect(view.hiddenInTrack).toBe(44);
    expect(view.track[0]?.key).toBe(list[44]?.dueDate);
  });
});
