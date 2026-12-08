/**
 * Presentation rules shared by the owner's board (/groups/[id]) and the
 * customer's portal section. Pure: no React, no server code — safe in a
 * Client Component.
 */
import { formatInAppTZ } from "@/lib/dates";

type Stamped = { createdAt: Date | string; updatedAt: Date | string };

const ms = (v: Date | string) => (v instanceof Date ? v : new Date(v)).getTime();

/**
 * The contract's "edited" rule: `updatedAt` moves only when the title or the
 * body changes (pinning does not touch it), so strictly-later means edited.
 */
export function isEdited(a: Stamped): boolean {
  return ms(a.updatedAt) > ms(a.createdAt);
}

/**
 * "7 dic 2026, 14:05" in the app's time zone — the same text on a UTC server
 * and in any browser. `formatES` alone would print in the process's zone and
 * show an evening announcement as posted the next day.
 */
export function formatPostedAt(value: Date | string): string {
  const instant = value instanceof Date ? value : new Date(value);
  return formatInAppTZ(instant, "d MMM yyyy, HH:mm");
}

/** Machine-readable value for `<time dateTime>`. */
export function isoInstant(value: Date | string): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

export type CounterLevel = "ok" | "near" | "full";

export type CounterState = {
  used: number;
  remaining: number;
  /** `near` from 90% of the limit; `full` at (or past) the limit. */
  level: CounterLevel;
  /** Visible text, e.g. "128 / 4000". */
  text: string;
  /** What a screen reader should hear when the field is described. */
  spoken: string;
};

/**
 * State of a character counter. Lengths are UTF-16 units (`String.length`),
 * the same unit the server's limit and the `maxLength` attribute use.
 */
export function counterState(value: string, max: number): CounterState {
  const used = value.length;
  const remaining = max - used;
  const level: CounterLevel =
    remaining <= 0 ? "full" : remaining <= Math.floor(max / 10) ? "near" : "ok";
  const spoken =
    remaining < 0
      ? `Te pasaste por ${-remaining} ${plural(-remaining, "carácter", "caracteres")}`
      : remaining === 0
        ? "Llegaste al límite de caracteres"
        : `${remaining} ${plural(remaining, "carácter restante", "caracteres restantes")}`;
  return { used, remaining, level, text: `${used} / ${max}`, spoken };
}

export function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/** "3 avisos", "1 aviso", "Sin avisos". */
export function countLabel(n: number, one: string, many: string, none: string): string {
  return n === 0 ? none : `${n} ${plural(n, one, many)}`;
}

/**
 * Splits a board (already in server order: pinned first, then newest) into
 * what is shown at once and what waits behind a disclosure. Used by the
 * portal so a long board cannot bury the payment history under it.
 */
export function splitBoard<T>(items: readonly T[], visible: number): { shown: T[]; rest: T[] } {
  const n = Math.max(0, Math.floor(visible));
  return { shown: items.slice(0, n), rest: items.slice(n) };
}
