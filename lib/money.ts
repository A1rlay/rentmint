import { formatMXN } from "@/lib/dates";

/** Pesos for the owner's eyes: formatMXN without a final ".00". */
export function formatPesos(centavos: number): string {
  return formatMXN(centavos).replace(/\.00$/, "");
}

/**
 * Reads what the owner typed as centavos. `$`, spaces and the thousands
 * commas go; the rest must read as pesos with at most two decimals.
 */
export function parsePesosInput(text: string): number | null {
  const rest = text.replace(/[$\s]/g, "").replace(/,(?=\d{3}(?!\d))/g, "");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(rest)) return null;
  return Math.round(Number(rest) * 100);
}

/** First letter of the first and the last word; one word gives one letter. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => w !== "");
  if (words.length === 0) return "?";
  const picked = words.length === 1 ? [words[0]] : [words[0], words[words.length - 1]];
  return picked.map((w) => w.charAt(0).toUpperCase()).join("");
}

/** How a payment method reads on screen. Unknown values pass through. */
export function methodLabel(method: string | null): string | null {
  if (method === null) return null;
  switch (method) {
    case "efectivo":
    case "cash":
      return "Efectivo";
    case "transferencia":
    case "transfer":
      return "Transferencia";
    case "deposito":
    case "deposit":
      return "Depósito";
    case "otro":
    case "other":
      return "Otro";
    case "card":
      return "Tarjeta";
    case "opening":
      return "Antes de usar RentMind";
    default:
      return method;
  }
}
