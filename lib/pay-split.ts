import type { Obligation } from "@/lib/ledger";

export type PayPart = {
  obligation: Obligation;
  centavos: number;
  chargeLateFee: boolean;
  settles: boolean;
};

export type PaySplit = {
  parts: PayPart[];
  maxCentavos: number;
  leftCentavos: number;
};

/**
 * Spreads one amount over the obligations from the selected one onward, in the
 * order given. The first needs `firstDueCentavos`; each other needs what it owes.
 * An option that needs nothing is skipped. Money that fits nowhere is left over.
 */
export function splitPayment(p: {
  options: Obligation[];
  selectedDue: string;
  amountCentavos: number;
  firstDueCentavos: number;
  firstChargesFee: boolean;
}): PaySplit {
  const from = Math.max(
    p.options.findIndex((o) => o.dueDate === p.selectedDue),
    0
  );
  const parts: PayPart[] = [];
  let left = p.amountCentavos;
  let maxCentavos = 0;

  p.options.slice(from).forEach((obligation, offset) => {
    const first = offset === 0;
    const need = first ? p.firstDueCentavos : obligation.owedCentavos;
    maxCentavos += need;
    if (left === 0 || need === 0) return;

    const take = Math.min(left, need);
    left -= take;
    parts.push({
      obligation,
      centavos: take,
      chargeLateFee: first ? p.firstChargesFee : obligation.lateFeeCentavos > 0,
      settles: take === need,
    });
  });

  return { parts, maxCentavos, leftCentavos: left };
}

/** Spanish list: "A", "A y B", "A, B y C". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}
