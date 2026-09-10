/**
 * The read model every screen uses to talk about a payment plan.
 *
 * Three jobs, and nothing else:
 *
 *  1. `agreementFrom` turns a tenant row into a `{frequency, term, count, …}`
 *     agreement. It reads the new plan columns *defensively* because the
 *     migration that adds them lands separately: until it does, every existing
 *     tenant is what it has always been — monthly and perpetual — and the UI
 *     must keep working rather than showing an empty plan.
 *
 *  2. `summarizePlan` folds a window of installments plus the payment rows
 *     against them into the numbers a list row shows. It returns
 *     `remaining: null` for a perpetual agreement. That is the whole point:
 *     a perpetual lease has no denominator, and "0 de 48" is a fabrication.
 *
 *  3. `paymentKey` / `installmentKey` — the single join between an obligation
 *     and the row that settles it. Monthly obligations join on
 *     (period_year, period_month), which is what the DB has enforced since day
 *     one; every other frequency has no period at all and joins on due date.
 *     Two screens computing this differently is how a customer gets told they
 *     owe a payment they made.
 *
 * No JSX here on purpose: the dashboard (server), the detail page (server) and
 * the intake form (client) all import it.
 */
import {
  FREQUENCIES,
  TERMS,
  periodLabel,
  type Frequency,
  type Installment,
  type Term,
} from "@/lib/schedule";
import { formatES, parseISO } from "@/lib/dates";

/**
 * The subset of a tenant row this module reads. The plan columns are optional
 * because they are added by a migration that is landing in parallel — a
 * tenant row that predates it is a monthly perpetual agreement, which is
 * exactly what the fallbacks produce.
 */
export type AgreementSource = {
  rentSince: string;
  rentAmountCentavos: number;
  frequency?: string | null;
  term?: string | null;
  paymentCount?: number | null;
  anchorDayA?: number | null;
  anchorDayB?: number | null;
  firstDueDate?: string | null;
};

export type Agreement = {
  frequency: Frequency;
  term: Term;
  /** Non-null if and only if `term === "PLAZO_FIJO"`. */
  count: number | null;
  anchorDayA: number | null;
  anchorDayB: number | null;
  /** YYYY-MM-DD. The date row 1 falls due on. */
  firstDueDate: string;
  amountCentavos: number;
};

function isFrequency(v: unknown): v is Frequency {
  return typeof v === "string" && (FREQUENCIES as readonly string[]).includes(v);
}

function isTerm(v: unknown): v is Term {
  return typeof v === "string" && (TERMS as readonly string[]).includes(v);
}

function positiveInt(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null;
}

/**
 * Read a tenant row as an agreement.
 *
 * The invariant that matters: `PLAZO_FIJO` implies a real `count`. A stored
 * `term = 'PLAZO_FIJO'` with a null or zero `paymentCount` is a broken row,
 * and rendering it as a fixed plan would print "3 de 0". It is read as
 * perpetual instead — a count with no denominator is still a true statement.
 */
export function agreementFrom(row: AgreementSource): Agreement {
  const frequency: Frequency = isFrequency(row.frequency) ? row.frequency : "MENSUAL";
  const count = positiveInt(row.paymentCount);
  const storedTerm: Term = isTerm(row.term) ? row.term : "PERPETUO";
  // UNICO is PLAZO_FIJO with N = 1 by definition, not by storage.
  const fixed = frequency === "UNICO" || (storedTerm === "PLAZO_FIJO" && count !== null);

  return {
    frequency,
    term: fixed ? "PLAZO_FIJO" : "PERPETUO",
    count: fixed ? (frequency === "UNICO" ? (count ?? 1) : count) : null,
    anchorDayA: positiveInt(row.anchorDayA),
    anchorDayB: positiveInt(row.anchorDayB),
    firstDueDate: row.firstDueDate ?? row.rentSince,
    amountCentavos: row.rentAmountCentavos,
  };
}

/** A payment row, narrowed to what the plan view needs to settle an obligation. */
export type SettlementSource = {
  periodYear: number | null;
  periodMonth: number | null;
  dueDate: string;
  paidAt: Date | string | null;
  paidAmountCentavos: number | null;
  expectedAmountCentavos: number;
};

/**
 * The join key between an obligation and its payment row.
 *
 * Monthly rows key on the period because that is the identity the database has
 * always enforced (and still does, as a partial unique index). Everything else
 * keys on the due date, which is snapshotted on both sides.
 */
export function paymentKey(p: {
  periodYear: number | null;
  periodMonth: number | null;
  dueDate: string;
}): string {
  return p.periodYear != null && p.periodMonth != null
    ? `p:${p.periodYear}-${p.periodMonth}`
    : `d:${p.dueDate}`;
}

export function installmentKey(i: Installment): string {
  return paymentKey(i);
}

export function settlementsByKey<T extends SettlementSource>(
  payments: readonly T[]
): Map<string, T> {
  const map = new Map<string, T>();
  for (const p of payments) map.set(paymentKey(p), p);
  return map;
}

export type PlanSummary = {
  /**
   * `null` for a perpetual agreement — there is no denominator and inventing
   * one is a lie. Consumers render the perpetual variant instead.
   */
  remaining: { paid: number; total: number } | null;
  /** Payments settled. Always true, with or without a denominator. */
  paidCount: number;
  /** The next unsettled obligation, or null when the plan is fully paid. */
  next: { numero: number; dueDate: string; amountCentavos: number } | null;
  /**
   * Σ expected − Σ applied over unsettled obligations, excluding late fees.
   * For a perpetual plan this covers only the window passed in, which is why
   * it is reported alongside `windowEnd`.
   */
  balanceCentavos: number;
  /** Unsettled obligations already past due. */
  overdueCount: number;
  /** Due date of the oldest unsettled obligation that is past due. */
  oldestOverdueDate: string | null;
  /** Last due date in the window (the plan's end, for a fixed term). */
  windowEnd: string | null;
};

/**
 * Fold a window of installments and the payments against them.
 *
 * `installments` is the caller's window: every row for a fixed plan, a
 * materialised range for a perpetual one. `today` is a YYYY-MM-DD string so
 * that comparison is a plain string compare in the app's fixed timezone —
 * the same trick the rest of the codebase uses.
 */
export function summarizePlan(
  agreement: Agreement,
  installments: readonly Installment[],
  payments: readonly SettlementSource[],
  today: string
): PlanSummary {
  const settled = settlementsByKey(payments);

  let paidCount = 0;
  let balanceCentavos = 0;
  let overdueCount = 0;
  let oldestOverdueDate: string | null = null;
  let next: PlanSummary["next"] = null;

  for (const inst of installments) {
    const row = settled.get(installmentKey(inst));
    const expected = row?.expectedAmountCentavos ?? inst.expectedAmountCentavos;
    const applied = row?.paidAt ? (row.paidAmountCentavos ?? expected) : 0;

    if (row?.paidAt) {
      paidCount++;
      continue;
    }

    balanceCentavos += Math.max(expected - applied, 0);
    if (next === null) {
      next = { numero: inst.numero, dueDate: inst.dueDate, amountCentavos: expected };
    }
    if (inst.dueDate <= today) {
      overdueCount++;
      if (oldestOverdueDate === null) oldestOverdueDate = inst.dueDate;
    }
  }

  return {
    remaining:
      agreement.term === "PLAZO_FIJO" && agreement.count !== null
        ? { paid: paidCount, total: agreement.count }
        : null,
    paidCount,
    next,
    balanceCentavos,
    overdueCount,
    oldestOverdueDate,
    windowEnd: installments.length > 0 ? installments[installments.length - 1].dueDate : null,
  };
}

/**
 * Adjective for "36 pagos ___". Copy, not logic — it exists so the intake
 * form's field label, the preview headline and the detail page cannot drift
 * into calling the same plan three different things.
 */
export const FREQUENCY_ADJECTIVE: Record<Frequency, string> = {
  SEMANAL: "semanales",
  CATORCENAL: "catorcenales",
  QUINCENAL: "quincenales",
  MENSUAL: "mensuales",
  UNICO: "únicos",
};

/** Singular of the above, for "Pago mensual de $5,000.00". */
export const FREQUENCY_ADJECTIVE_ONE: Record<Frequency, string> = {
  SEMANAL: "semanal",
  CATORCENAL: "catorcenal",
  QUINCENAL: "quincenal",
  MENSUAL: "mensual",
  UNICO: "único",
};

/**
 * How one obligation is named in a list.
 *
 * `primary` always comes from `periodLabel` — the period name is the
 * contract's to define, never a screen's. `secondary` adds the calendar date
 * for the two frequencies whose label does not already carry one, so no row
 * is ever shown without the date the customer actually agreed to.
 */
export function installmentLabel(
  frequency: Frequency,
  numero: number,
  dueDate: string
): { primary: string; secondary: string | null } {
  const primary = periodLabel(frequency, numero, dueDate);
  const carriesDate = frequency !== "MENSUAL" && frequency !== "QUINCENAL";
  return {
    primary,
    secondary: carriesDate ? null : `vence ${formatES(parseISO(dueDate), "d MMM yyyy")}`,
  };
}
