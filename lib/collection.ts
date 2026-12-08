/**
 * "What does this customer owe next, and is it late?" — the one answer shared
 * by the owner's dashboard card and the customer's portal status card.
 *
 * Pure: no clock, no database. `today` is passed in (YYYY-MM-DD in the app's
 * time zone, i.e. `todayMX()`), so the same inputs always give the same
 * answer.
 *
 * Two kinds of agreement, told apart by `paymentCount` — the only thing that
 * makes a plan finite:
 *
 *  - PLAZO FIJO (`paymentCount` set; weekly, catorcenal, quincenal, monthly or
 *    a single payment). Every obligation was written at creation, each with
 *    its own snapshotted `dueDate`. The next collection is simply the earliest
 *    unsettled one. Walking calendar months here is the bug this module
 *    replaces: only MENSUAL rows carry a period, so every other cadence looked
 *    up an empty month map, found the first month "unpaid", and showed the
 *    customer as overdue from their very first due date.
 *
 *  - PERPETUO (`paymentCount` null; rent). Obligations are materialised
 *    lazily, so a month with no row is still money owed. The month walk from
 *    `rentSince` is kept exactly as it was.
 */
import { addMonths, differenceInCalendarDays, parseISO } from "date-fns";
import { dueDateFor, type CardColor } from "@/lib/dates";

export type CollectionTenant = {
  /** YYYY-MM-DD */
  rentSince: string;
  /** YYYY-MM-DD. Only consulted for a fixed-term plan with no rows on disk. */
  firstDueDate?: string | null;
  /** null => perpetual. */
  paymentCount: number | null;
};

export type CollectionObligation = {
  /** YYYY-MM-DD */
  dueDate: string;
  /** Set once the obligation is fully covered; a partial abono leaves it null. */
  paidAt: Date | string | null;
  /** Populated only for monthly rows. */
  periodYear: number | null;
  periodMonth: number | null;
};

export type NextCollection = {
  /**
   * Nothing unsettled: a fixed-term plan that is fully paid, or a perpetual
   * one paid through next month.
   */
  upToDate: boolean;
  /**
   * The due date to show. The earliest unsettled obligation; for an
   * up-to-date perpetual plan, next month's due date; null only for a
   * liquidated fixed-term plan, which has no next date at all.
   */
  dueDate: string | null;
  /** Calendar days from `today` to `dueDate` (negative = overdue). */
  daysUntil: number | null;
  color: CardColor;
  /** An obligation due in `today`'s calendar month is still unsettled. */
  unpaidThisMonth: boolean;
};

/** red: overdue · yellow: due within 14 days · green: later (or nothing due). */
function colorFor(daysUntil: number): CardColor {
  if (daysUntil < 0) return "red";
  if (daysUntil < 14) return "yellow";
  return "green";
}

function dated(dueDate: string, today: string, upToDate: boolean, unpaidThisMonth: boolean): NextCollection {
  const daysUntil = differenceInCalendarDays(parseISO(dueDate), parseISO(today));
  return { upToDate, dueDate, daysUntil, color: colorFor(daysUntil), unpaidThisMonth };
}

export function nextCollection(
  tenant: CollectionTenant,
  obligations: readonly CollectionObligation[],
  today: string
): NextCollection {
  const monthPrefix = today.slice(0, 8); // "YYYY-MM-"

  // ── Fixed term: the rows ARE the plan ────────────────────────────────────
  if (tenant.paymentCount) {
    const unpaid = obligations
      .filter((o) => !o.paidAt)
      .map((o) => String(o.dueDate))
      .sort();
    const unpaidThisMonth = unpaid.some((d) => d.startsWith(monthPrefix));

    if (unpaid.length > 0) return dated(unpaid[0], today, false, unpaidThisMonth);

    // No rows at all is not "liquidated": the schedule was never written
    // (creation is two statements). Show the first due date rather than
    // congratulating a customer who has paid nothing.
    if (obligations.length === 0) {
      const first = tenant.firstDueDate ?? tenant.rentSince;
      return dated(first, today, false, first.startsWith(monthPrefix));
    }

    return {
      upToDate: true,
      dueDate: null,
      daysUntil: null,
      color: "green",
      unpaidThisMonth: false,
    };
  }

  // ── Perpetual: walk months from rentSince through next month ─────────────
  const paidMonths = new Set<string>();
  for (const o of obligations) {
    if (o.paidAt && o.periodYear !== null && o.periodMonth !== null) {
      paidMonths.add(`${o.periodYear}-${o.periodMonth}`);
    }
  }

  const now = parseISO(today);
  const unpaidThisMonth = !paidMonths.has(`${now.getFullYear()}-${now.getMonth() + 1}`);

  const start = parseISO(tenant.rentSince);
  const end = addMonths(new Date(now.getFullYear(), now.getMonth(), 1), 1);
  for (
    let cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    cursor <= end;
    cursor = addMonths(cursor, 1)
  ) {
    const year = cursor.getFullYear();
    const month = cursor.getMonth() + 1;
    if (!paidMonths.has(`${year}-${month}`)) {
      return dated(dueDateFor(tenant.rentSince, year, month), today, false, unpaidThisMonth);
    }
  }

  // Paid through next month: show next month's date, as the dashboard always has.
  return dated(
    dueDateFor(tenant.rentSince, end.getFullYear(), end.getMonth() + 1),
    today,
    true,
    unpaidThisMonth
  );
}
