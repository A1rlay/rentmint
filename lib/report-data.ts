import { differenceInCalendarDays, formatInAppTZ, parseISO } from "@/lib/dates";
import type { Account } from "@/lib/ledger";

export type Movement = { tenantId: string; amountCentavos: number; receivedAt: Date };
export type MonthRow = {
  year: number;
  month: number;
  collectedCentavos: number;
  expectedCentavos: number;
};
export type Aging = {
  bucket: "1-30" | "31-60" | "61-90" | "90+";
  centavos: number;
  people: number;
};

type Bucket = Aging["bucket"];

const BUCKETS: readonly Bucket[] = ["1-30", "31-60", "61-90", "90+"];

function bucketFor(daysLate: number): Bucket {
  if (daysLate <= 30) return "1-30";
  if (daysLate <= 60) return "31-60";
  if (daysLate <= 90) return "61-90";
  return "90+";
}

export function monthly(
  movements: readonly Movement[],
  accounts: readonly Account[],
  today: string
): MonthRow[] {
  const todayYear = Number(today.slice(0, 4));
  const todayMonth = Number(today.slice(5, 7));
  const endIndex = todayYear * 12 + (todayMonth - 1);

  const rows: MonthRow[] = [];
  for (let offset = 11; offset >= 0; offset--) {
    const index = endIndex - offset;
    const year = Math.floor(index / 12);
    const month = (index % 12) + 1;
    const key = `${year}-${String(month).padStart(2, "0")}`;

    let collectedCentavos = 0;
    for (const movement of movements) {
      if (formatInAppTZ(movement.receivedAt, "yyyy-MM") === key) {
        collectedCentavos += movement.amountCentavos;
      }
    }

    let expectedCentavos = 0;
    for (const account of accounts) {
      for (const o of account.obligations) {
        if (o.state !== "opening" && o.dueDate.slice(0, 7) === key) {
          expectedCentavos += o.expectedCentavos;
        }
      }
    }

    rows.push({ year, month, collectedCentavos, expectedCentavos });
  }
  return rows;
}

export function aging(accounts: readonly Account[], today: string): Aging[] {
  const totals: Record<Bucket, { centavos: number; accounts: Set<number> }> = {
    "1-30": { centavos: 0, accounts: new Set<number>() },
    "31-60": { centavos: 0, accounts: new Set<number>() },
    "61-90": { centavos: 0, accounts: new Set<number>() },
    "90+": { centavos: 0, accounts: new Set<number>() },
  };

  accounts.forEach((account, index) => {
    for (const o of account.overdue) {
      const daysLate = differenceInCalendarDays(parseISO(today), parseISO(o.dueDate));
      const total = totals[bucketFor(daysLate)];
      total.centavos += o.owedCentavos;
      total.accounts.add(index);
    }
  });

  return BUCKETS.map((bucket) => ({
    bucket,
    centavos: totals[bucket].centavos,
    people: totals[bucket].accounts.size,
  }));
}
