import {
  addMonths,
  differenceInCalendarDays,
  getDaysInMonth,
  parseISO,
  format,
  isAfter,
  isBefore,
  isEqual,
} from "date-fns";
import { es } from "date-fns/locale";
import { toZonedTime, fromZonedTime } from "date-fns-tz";

export const TIMEZONE = "America/Mexico_City";

/** Today's date as a YYYY-MM-DD string in Mexico City timezone */
export function todayMX(): string {
  return format(toZonedTime(new Date(), TIMEZONE), "yyyy-MM-dd");
}

/** Parse a YYYY-MM-DD date string into a local Date (no time component) */
export function parseDate(dateStr: string): Date {
  return parseISO(dateStr);
}

/**
 * Compute the due date for a given year/month based on the tenant's move-in date.
 * Clamps to last day of month if move-in day exceeds month length.
 * E.g. moved in Jan 31 → Feb due date is Feb 28/29.
 * Returns YYYY-MM-DD string.
 */
export function dueDateFor(
  rentSince: string,
  year: number,
  month: number
): string {
  const moveInDay = parseISO(rentSince).getDate(); // 1–31
  const daysInTargetMonth = getDaysInMonth(new Date(year, month - 1, 1));
  const clampedDay = Math.min(moveInDay, daysInTargetMonth);
  return format(new Date(year, month - 1, clampedDay), "yyyy-MM-dd");
}

export type CardColor = "green" | "yellow" | "red";

/**
 * Returns the color for the next-collection-date badge on a tenant card.
 * - red:    overdue (due date is in the past and unpaid)
 * - yellow: due within 7 days
 * - green:  due in 7+ days
 */
export function collectionColor(nextDueDateStr: string): CardColor {
  const today = parseISO(todayMX());
  const due = parseISO(nextDueDateStr);
  const diff = differenceInCalendarDays(due, today);
  if (diff < 0) return "red";
  if (diff < 7) return "yellow";
  return "green";
}

/**
 * Returns true if a payment that was paid on `paidAt` was on time
 * relative to the `dueDate`.
 * "On time" = paid_at (in Mexico City) ≤ end of due_date day in Mexico City.
 */
export function wasOnTime(dueDateStr: string, paidAt: Date): boolean {
  const dueEndOfDay = fromZonedTime(
    `${dueDateStr}T23:59:59`,
    TIMEZONE
  );
  return isBefore(paidAt, dueEndOfDay) || isEqual(paidAt, dueEndOfDay);
}

/**
 * Returns true if a late fee should be charged for an unpaid payment.
 * Takes grace days into account: late fee applies if today > due_date + grace_days.
 */
export function isLateFeeDue(
  dueDateStr: string,
  graceDays: number,
  checkDate?: string
): boolean {
  const today = parseISO(checkDate ?? todayMX());
  const due = parseISO(dueDateStr);
  const deadline = new Date(due);
  deadline.setDate(deadline.getDate() + graceDays);
  return isAfter(today, deadline);
}

/**
 * Compute late fee amount in centavos.
 * percent is stored as e.g. "5.00" (= 5%)
 */
export function computeLateFee(
  expectedCentavos: number,
  lateFeePercent: string
): number {
  const pct = parseFloat(lateFeePercent);
  if (!pct) return 0;
  return Math.round(expectedCentavos * (pct / 100));
}

/**
 * Format centavos as MXN currency string for display.
 * e.g. 500000 → "$5,000.00"
 */
export function formatMXN(centavos: number): string {
  return (centavos / 100).toLocaleString("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
  });
}

/**
 * Parse a user-entered peso amount string to centavos integer.
 * Accepts: "5000", "5,000", "5000.50", "$5,000.00 MXN"
 */
export function parsePesosToCentavos(input: string): number {
  const cleaned = input.replace(/[$,\sMXN]/g, "").trim();
  const pesos = parseFloat(cleaned);
  if (isNaN(pesos)) throw new Error(`Monto inválido: "${input}"`);
  return Math.round(pesos * 100);
}

/**
 * Given a tenant's rent_since and today, return all (year, month) pairs
 * from the first period through the current period.
 */
export function allPeriodsFrom(
  rentSince: string
): Array<{ year: number; month: number }> {
  const start = parseISO(rentSince);
  const today = parseISO(todayMX());
  const periods: Array<{ year: number; month: number }> = [];
  let cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const end = new Date(today.getFullYear(), today.getMonth(), 1);
  while (cursor <= end) {
    periods.push({ year: cursor.getFullYear(), month: cursor.getMonth() + 1 });
    cursor = addMonths(cursor, 1);
  }
  return periods;
}

/** Like `format` but always uses the Spanish (es-MX) locale for month names. */
export function formatES(date: Date, formatStr: string): string {
  return format(date, formatStr, { locale: es });
}

export { format, parseISO, differenceInCalendarDays };
