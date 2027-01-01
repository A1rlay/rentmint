import type { Account, Obligation } from "@/lib/ledger";

export type BarState = "paid" | "claim" | "today" | "late" | "due";
export type Bar = {
  state: BarState;
  centavos: number;
  people: { name: string; dueDate: string; centavos: number }[];
};
export type MonthItem = {
  tenantId: string;
  name: string;
  account: Account;
  claimed: boolean;
};
export type MonthStrip = {
  year: number;
  month: number; // month 1 to 12
  today: number; // day of the month
  before: Bar[]; // at most 4, all "late", from before this month
  days: Bar[][]; // one list per day of the month; index 0 is day 1
  collectedCentavos: number;
  expectedCentavos: number;
  overdueCentavos: number;
  overduePeople: number;
  overdueCount: number;
};

type Person = Bar["people"][number];
type Part = { state: BarState; person: Person };
type Due = { tenantId: string; name: string; dueDate: string; centavos: number };

const DAY_ORDER: readonly BarState[] = ["paid", "claim", "today", "due", "late"];
const BEFORE_SHOWN = 4;
const BEFORE_CUSTOMERS = 3;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function compareNames(a: string, b: string): number {
  return a.localeCompare(b, "es-MX");
}

// Largest amount first; ties by name, then by due date.
function compareAmountDesc(a: Person, b: Person): number {
  if (a.centavos !== b.centavos) return b.centavos - a.centavos;
  if (a.name !== b.name) return compareNames(a.name, b.name);
  return a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0;
}

function barOf(state: BarState, people: Person[]): Bar {
  return {
    state,
    centavos: people.reduce((total, p) => total + p.centavos, 0),
    people,
  };
}

function owedStateOf(item: MonthItem, o: Obligation, today: string): BarState {
  if (item.claimed && item.account.next === o) return "claim";
  if (o.dueDate < today) return "late";
  if (o.dueDate === today) return "today";
  return "due";
}

function partsOf(item: MonthItem, o: Obligation, today: string): Part[] {
  const person = (centavos: number): Person => ({
    name: item.name,
    dueDate: o.dueDate,
    centavos,
  });
  const parts: Part[] = [];
  if (o.paidCentavos > 0) {
    parts.push({ state: "paid", person: person(o.paidCentavos) });
  }
  if (o.paidAt === null && o.owedCentavos > 0) {
    parts.push({
      state: owedStateOf(item, o, today),
      person: person(o.owedCentavos),
    });
  }
  return parts;
}

function dayBarsOf(parts: readonly Part[]): Bar[] {
  const bars: Bar[] = [];
  for (const state of DAY_ORDER) {
    const people = parts
      .filter((p) => p.state === state)
      .map((p) => p.person)
      .sort(compareAmountDesc);
    if (people.length > 0) bars.push(barOf(state, people));
  }
  return bars;
}

function beforeBarsOf(due: readonly Due[]): Bar[] {
  if (due.length <= BEFORE_SHOWN) {
    return [...due]
      .sort((a, b) => {
        if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
        return compareNames(a.name, b.name);
      })
      .map((d) =>
        barOf("late", [{ name: d.name, dueDate: d.dueDate, centavos: d.centavos }])
      );
  }

  const byTenant = new Map<string, Person>();
  for (const d of due) {
    const found = byTenant.get(d.tenantId);
    if (found === undefined) {
      byTenant.set(d.tenantId, { name: d.name, dueDate: d.dueDate, centavos: d.centavos });
    } else {
      found.centavos += d.centavos;
      if (d.dueDate < found.dueDate) found.dueDate = d.dueDate;
    }
  }

  const customers = [...byTenant.values()].sort(compareAmountDesc);
  const bars = customers
    .slice(0, BEFORE_CUSTOMERS)
    .map((p) => barOf("late", [p]));
  const rest = customers.slice(BEFORE_CUSTOMERS);
  if (rest.length > 0) bars.push(barOf("late", rest));
  return bars;
}

export function monthStrip(items: readonly MonthItem[], today: string): MonthStrip {
  const match = ISO_DATE.exec(today);
  if (match === null) {
    throw new Error(`monthStrip expects yyyy-MM-dd, got "${today}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const prefix = `${match[1]}-${match[2]}`;
  const firstOfMonth = `${prefix}-01`;
  const dayCount = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const dayParts: Part[][] = Array.from({ length: dayCount }, () => []);
  const before: Due[] = [];
  let collectedCentavos = 0;
  let expectedCentavos = 0;
  let overdueCentavos = 0;
  let overduePeople = 0;
  let overdueCount = 0;

  for (const item of items) {
    for (const o of item.account.obligations) {
      if (o.state === "opening") continue;

      if (o.dueDate.slice(0, 7) === prefix) {
        collectedCentavos += o.paidCentavos;
        expectedCentavos += o.paidCentavos + o.owedCentavos;
        const index = Number(o.dueDate.slice(8, 10)) - 1;
        dayParts[index]?.push(...partsOf(item, o, today));
      } else if (o.paidAt === null && o.dueDate < firstOfMonth && o.owedCentavos > 0) {
        before.push({
          tenantId: item.tenantId,
          name: item.name,
          dueDate: o.dueDate,
          centavos: o.owedCentavos,
        });
      }
    }

    overdueCentavos += item.account.overdueCentavos;
    if (item.account.overdue.length > 0) overduePeople += 1;
    overdueCount += item.account.overdue.length;
  }

  return {
    year,
    month,
    today: day,
    before: beforeBarsOf(before),
    days: dayParts.map(dayBarsOf),
    collectedCentavos,
    expectedCentavos,
    overdueCentavos,
    overduePeople,
    overdueCount,
  };
}
