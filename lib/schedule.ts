/**
 * The v1 payment-schedule generator.
 *
 * This is a DATE GENERATOR, not an amortisation engine. There is no rate, no
 * interest, no annuity factor and no float anywhere in this file: every
 * installment of a plan carries the same integer-centavos amount, because the
 * market quotes "36 pagos de $4,500", not "24% anual a 36 meses". A rate may
 * be captured for display, but it never generates anything here.
 *
 * Two orthogonal axes:
 *   - `Frequency` — how often a payment falls due.
 *   - `Term`      — PERPETUO (no end; rentals) or PLAZO_FIJO (N payments).
 *
 * The month-end clamp is NOT reimplemented here. `dueDateFor` in `lib/dates.ts`
 * already does it and is pinned by 58 characterization tests; every monthly and
 * quincenal date below goes through it.
 */
import { addDays, addMonths } from "date-fns";
import { dueDateFor, format, parseDate, formatES } from "@/lib/dates";

export const FREQUENCIES = [
  "SEMANAL",
  "CATORCENAL",
  "QUINCENAL",
  "MENSUAL",
  "UNICO",
] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const TERMS = ["PERPETUO", "PLAZO_FIJO"] as const;
export type Term = (typeof TERMS)[number];

/** Payments per year, for the intake selector. UNICO is 1. */
export const PAYMENTS_PER_YEAR: Record<Frequency, number> = {
  SEMANAL: 52,
  CATORCENAL: 26,
  QUINCENAL: 24,
  MENSUAL: 12,
  UNICO: 1,
};

/**
 * es-MX label + hint shown in the frequency selector. The hint carries the
 * payments-per-year count because that is exactly where operators confuse
 * catorcenal (26/yr, every 14 days) with quincenal (24/yr, two calendar days).
 */
export const FREQUENCY_LABEL: Record<Frequency, { label: string; hint: string }> = {
  SEMANAL: { label: "Semanal", hint: "52 pagos al año" },
  CATORCENAL: { label: "Catorcenal", hint: "26 pagos al año — cada 14 días" },
  QUINCENAL: { label: "Quincenal", hint: "24 pagos al año — 2 veces al mes" },
  MENSUAL: { label: "Mensual", hint: "12 pagos al año" },
  UNICO: { label: "Pago único", hint: "un solo pago" },
};

export type Installment = {
  /** 1-based ordinal. THIS is the obligation's identity, not (year, month). */
  numero: number;
  /** YYYY-MM-DD */
  dueDate: string;
  expectedAmountCentavos: number;
  /** Populated ONLY for MENSUAL, so existing routes keep working. Else null. */
  periodYear: number | null;
  periodMonth: number | null;
};

export type BuildScheduleParams = {
  frequency: Frequency;
  /** QUINCENAL only. A in 1..15, B in 16..31 (31 clamps to month end). */
  anchorDayA?: number;
  anchorDayB?: number;
  /** null => PERPETUO. For PLAZO_FIJO this is N. */
  count: number | null;
  amountCentavos: number;
  /** YYYY-MM-DD */
  firstDueDate: string;
  /** PERPETUO only: generate through this date (inclusive). Ignored if count given. */
  through?: string;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Hard ceiling on generated rows. A perpetual plan is materialised lazily in
 * windows, and the longest fixed plan anyone sells is a few hundred payments;
 * anything past this is a typo (`3600` for `36`) or a runaway loop, and both
 * should fail loudly instead of writing 100k rows.
 */
export const MAX_INSTALLMENTS = 2000;

function toISO(d: Date): string {
  return format(d, "yyyy-MM-dd");
}

function parseISODateStrict(value: string, field: string): Date {
  if (typeof value !== "string" || !ISO_DATE.test(value)) {
    throw new Error(`Fecha inválida en ${field}: "${value}"`);
  }
  const d = parseDate(value);
  if (Number.isNaN(d.getTime()) || toISO(d) !== value) {
    throw new Error(`Fecha inválida en ${field}: "${value}"`);
  }
  return d;
}

/**
 * The clamped calendar date for `anchorDay` in a given month, reusing the same
 * clamp `dueDateFor` applies to a move-in day. January has 31 days, so a
 * synthetic January date can carry any anchor 1..31 without being clamped on
 * the way in.
 */
function anchoredDate(anchorDay: number, year: number, month: number): string {
  const seed = `2001-01-${String(anchorDay).padStart(2, "0")}`;
  return dueDateFor(seed, year, month);
}

function requireInt(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${field} debe ser un entero entre ${min} y ${max}`);
  }
  return value;
}

/**
 * The whole v1 generator. No rate, no interest, no floats — integer centavos
 * only. Every installment carries the SAME amountCentavos; there is no
 * amortisation in v1.
 *
 * Row 1 always falls exactly on `firstDueDate`, for every frequency. For
 * QUINCENAL the anchors govern rows 2..N: the side (A or B) of row 1 is read
 * from its own day (≤15 => A), and each subsequent row flips to the other
 * anchor, advancing a month on the B→A flip.
 */
export function buildSchedule(p: BuildScheduleParams): Installment[] {
  if (!FREQUENCIES.includes(p.frequency)) {
    throw new Error(`Frecuencia inválida: "${p.frequency}"`);
  }
  if (!Number.isInteger(p.amountCentavos) || p.amountCentavos < 0) {
    throw new Error("El monto debe ser un entero de centavos no negativo");
  }

  const first = parseISODateStrict(p.firstDueDate, "firstDueDate");

  // UNICO is PLAZO_FIJO with N=1 — a labelling special case, not an engine one.
  let count: number | null;
  if (p.frequency === "UNICO") {
    count = 1;
  } else if (p.count === null || p.count === undefined) {
    count = null;
  } else {
    count = requireInt(p.count, "count", 1, MAX_INSTALLMENTS);
  }

  let through: Date | null = null;
  if (count === null) {
    if (!p.through) {
      throw new Error("Un plan perpetuo (count: null) requiere `through`");
    }
    through = parseISODateStrict(p.through, "through");
    if (through.getTime() < first.getTime()) return [];
  }

  // QUINCENAL state. Anchors are validated up front so an invalid pair fails
  // before any row exists rather than producing a half-plausible schedule.
  let anchorA = 0;
  let anchorB = 0;
  let sideIsA = true;
  let cursorYear = first.getFullYear();
  let cursorMonth = first.getMonth() + 1; // 1-based
  if (p.frequency === "QUINCENAL") {
    anchorA = requireInt(p.anchorDayA, "anchorDayA", 1, 15);
    anchorB = requireInt(p.anchorDayB, "anchorDayB", 16, 31);
    sideIsA = first.getDate() <= 15;
  }

  const rows: Installment[] = [];
  const amount = p.amountCentavos;

  for (let k = 0; ; k++) {
    if (count !== null && k >= count) break;
    if (rows.length >= MAX_INSTALLMENTS) {
      throw new Error(
        `El plan excede el máximo de ${MAX_INSTALLMENTS} pagos; revisa la fecha o el número de pagos`
      );
    }

    let dueDate: string;
    let periodYear: number | null = null;
    let periodMonth: number | null = null;

    switch (p.frequency) {
      case "UNICO":
        dueDate = p.firstDueDate;
        break;
      case "SEMANAL":
        dueDate = toISO(addDays(first, 7 * k));
        break;
      case "CATORCENAL":
        dueDate = toISO(addDays(first, 14 * k));
        break;
      case "MENSUAL": {
        // Walk months from the 1st so the source day is never lost to a clamp,
        // then let `dueDateFor` apply the clamp against the real move-in day.
        const target = addMonths(new Date(first.getFullYear(), first.getMonth(), 1), k);
        periodYear = target.getFullYear();
        periodMonth = target.getMonth() + 1;
        dueDate = dueDateFor(p.firstDueDate, periodYear, periodMonth);
        break;
      }
      case "QUINCENAL": {
        if (k === 0) {
          dueDate = p.firstDueDate;
        } else {
          if (sideIsA) {
            // A -> B, same month.
            sideIsA = false;
          } else {
            // B -> A, next month.
            sideIsA = true;
            if (cursorMonth === 12) {
              cursorMonth = 1;
              cursorYear += 1;
            } else {
              cursorMonth += 1;
            }
          }
          dueDate = anchoredDate(sideIsA ? anchorA : anchorB, cursorYear, cursorMonth);
        }
        break;
      }
    }

    if (through !== null && parseDate(dueDate).getTime() > through.getTime()) break;

    rows.push({
      numero: k + 1,
      dueDate,
      expectedAmountCentavos: amount,
      periodYear,
      periodMonth,
    });
  }

  return rows;
}

const MESES_ES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** Never invent a period name that isn't in the contract. */
export function periodLabel(
  frequency: Frequency,
  numero: number,
  dueDate: string
): string {
  const d = parseISODateStrict(dueDate, "dueDate");

  switch (frequency) {
    case "MENSUAL": {
      const mes = MESES_ES[d.getMonth()];
      return `${mes.charAt(0).toUpperCase()}${mes.slice(1)} ${d.getFullYear()}`;
    }
    case "QUINCENAL": {
      // "1ª quincena" is days 1–15; everything else is the second half. The
      // customer agreed to a half-of-the-month, not to a week number.
      const half = d.getDate() <= 15 ? "1ª" : "2ª";
      return `Pago ${numero} · ${half} quincena de ${MESES_ES[d.getMonth()]}`;
    }
    case "UNICO":
      return `Pago único · vence ${formatES(d, "d MMM yyyy")}`;
    case "SEMANAL":
    case "CATORCENAL":
    default:
      // Deliberately NOT "Semana 19": that implies a week number nobody agreed to.
      return `Pago ${numero} · vence ${formatES(d, "d MMM yyyy")}`;
  }
}

/**
 * The ordinal of a monthly obligation, counted from the agreement's first due
 * date. Monthly rows are created lazily (only when the owner records a
 * payment), so the ordinal cannot be "how many rows exist" — it has to be
 * derived from the calendar, or a skipped month would renumber every later
 * payment. Returns null when the period precedes the agreement.
 */
export function monthlyNumero(
  firstDueDate: string,
  year: number,
  month: number
): number | null {
  const first = parseISODateStrict(firstDueDate, "firstDueDate");
  const n =
    (year * 12 + month) - (first.getFullYear() * 12 + (first.getMonth() + 1)) + 1;
  return n >= 1 ? n : null;
}
