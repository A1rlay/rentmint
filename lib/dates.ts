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
import { toZonedTime, fromZonedTime, formatInTimeZone } from "date-fns-tz";

// Ciudad Juárez observes Mountain Time (US DST rules), unlike the rest
// of the country — this is intentional, not a typo of Mexico_City.
export const TIMEZONE = "America/Ciudad_Juarez";

/** Today's date as a YYYY-MM-DD string in the app's configured timezone */
export function todayMX(): string {
  return format(toZonedTime(new Date(), TIMEZONE), "yyyy-MM-dd");
}

/**
 * Format an INSTANT (a `paid_at`, an `acknowledged_at`, "now") as the wall
 * clock in the app's time zone, with Spanish month names.
 *
 * `format` / `formatES` print in the time zone of the machine running the
 * code. On a UTC server that turns a payment the owner dated 5 March (stored
 * as local noon) into "19:00", and one taken at 18:30 on 31 December into
 * "1 de enero" of the following year — on a receipt the customer keeps.
 * Anything printed from a timestamp goes through here instead.
 *
 * NOT for date-only strings ("2026-03-05"): those have no instant; parse them
 * with `parseISO` and use `formatES`, as before.
 */
export function formatInAppTZ(date: Date, formatStr: string): string {
  return formatInTimeZone(date, TIMEZONE, formatStr, { locale: es });
}

/**
 * The calendar year of an instant in the app's time zone — the year a receipt
 * folio issued at that instant belongs to (RM-<year>-000042).
 */
export function yearInAppTZ(date: Date): number {
  return Number(formatInTimeZone(date, TIMEZONE, "yyyy"));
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
  if (diff < 14) return "yellow";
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
 * Format a stored phone number for display, grouping digits for
 * readability without altering how it's saved. A Mexican number (10 digits,
 * or 12 digits starting with 52) is written 3, 3, 4 without the 52.
 * Any other number groups in chunks of 3 from the left, with the final
 * chunk taking 4 digits.
 * e.g. "+521234567890" → "123 456 7890"; "+521234567" → "+52 123 4567"
 */
export function formatPhone(raw: string | null | undefined): string {
  if (!raw) return "";
  const hasPlus = raw.trim().startsWith("+");
  const digits = raw.replace(/\D/g, "");
  if (!digits) return raw;

  const national =
    digits.length === 10 ? digits : digits.length === 12 && digits.startsWith("52") ? digits.slice(2) : null;
  if (national) {
    return `${national.slice(0, 3)} ${national.slice(3, 6)} ${national.slice(6)}`;
  }

  let country = "";
  let rest = digits;
  if (hasPlus) {
    if (digits.startsWith("52")) {
      country = "+52";
      rest = digits.slice(2);
    } else if (digits.length > 10) {
      const ccLen = digits.length - 10;
      country = `+${digits.slice(0, ccLen)}`;
      rest = digits.slice(ccLen);
    } else {
      country = "+";
      rest = digits;
    }
  }

  const groups: string[] = [];
  let i = 0;
  while (rest.length - i > 4) {
    groups.push(rest.slice(i, i + 3));
    i += 3;
  }
  groups.push(rest.slice(i));

  return [country, ...groups].filter(Boolean).join(" ").trim();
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
  // Include 1 month ahead so the upcoming period is always visible
  const end = addMonths(new Date(today.getFullYear(), today.getMonth(), 1), 1);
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
