import type { Account, Obligation } from "@/lib/ledger";

/** What one piece of the track shows. `""` is drawn as an empty piece. */
export type TrackMark = "paid" | "slow" | "late" | "next" | "";

export type TrackPiece = { key: string; s: TrackMark };

export type PlanView = {
  track: TrackPiece[];
  hiddenInTrack: number;
  before: Obligation[];
  main: Obligation[];
  after: Obligation[];
};

const TRACK_LIMIT = 156;

/** The mark an obligation carries on its own. `next` is decided across the plan. */
export function markOf(o: Obligation, today: string): Exclude<TrackMark, "next"> {
  switch (o.state) {
    case "settled":
    case "opening":
      return "paid";
    case "settled-late":
      return "slow";
    case "overdue":
      return "late";
    case "partial":
      return o.dueDate < today ? "late" : "";
    default:
      return "";
  }
}

/**
 * The plan of one customer, cut into what the page draws: the track of the
 * last obligations, and the rows split around the ones the customer is
 * working on now. Every obligation is in exactly one of before, main, after.
 */
export function planView(account: Account, today: string): PlanView {
  const all = account.obligations;

  const marks: TrackMark[] = all.map((o) => markOf(o, today));
  const nextIndex = all.findIndex((o, i) => o.paidAt === null && marks[i] !== "late");
  if (nextIndex >= 0) marks[nextIndex] = "next";

  const start = Math.max(all.length - TRACK_LIMIT, 0);
  const track = all.slice(start).map((o, i) => ({ key: o.dueDate, s: marks[start + i] }));

  const inMain = all.map(() => false);
  let latestPaid = -1;
  all.forEach((o, i) => {
    if (o.paidAt !== null) latestPaid = i;
  });
  if (latestPaid >= 0) inMain[latestPaid] = true;

  let firstAfter = -1;
  all.forEach((o, i) => {
    if (o.paidAt !== null) return;
    if (o.dueDate <= today) {
      inMain[i] = true;
    } else if (firstAfter < 0) {
      firstAfter = i;
    }
  });
  if (firstAfter >= 0) inMain[firstAfter] = true;

  const firstMain = inMain.indexOf(true);
  const main = all.filter((_, i) => inMain[i]);
  const before = all.filter((_, i) => !inMain[i] && i < firstMain);
  const after = all.filter((_, i) => !inMain[i] && i > firstMain);

  return { track, hiddenInTrack: start, before, main, after };
}
