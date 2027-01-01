import type { Tenant } from "@/lib/db/schema";
import type { Account, LedgerTenant, Obligation } from "@/lib/ledger";

/** What the payment sheet and the reminder button need to know about a customer. */
export type PayTarget = {
  tenantId: string;
  name: string;
  hasPhone: boolean;
  ledger: LedgerTenant;
  paymentCount: number | null;
  options: Obligation[];
};

/**
 * Every unpaid obligation that is due today or earlier, then the first two
 * unpaid ones still ahead. `account.obligations` is already in due-date order.
 */
export function payTarget(tenant: Tenant, account: Account, today: string): PayTarget {
  const unpaid = account.obligations.filter((o) => o.paidAt === null);
  const due = unpaid.filter((o) => o.dueDate <= today);
  const ahead = unpaid.filter((o) => o.dueDate > today).slice(0, 2);

  return {
    tenantId: tenant.id,
    name: tenant.name,
    hasPhone: /\d/.test(tenant.phone ?? ""),
    ledger: {
      rentSince: tenant.rentSince,
      firstDueDate: tenant.firstDueDate,
      paymentCount: tenant.paymentCount,
      frequency: tenant.frequency,
      anchorDayA: tenant.anchorDayA,
      anchorDayB: tenant.anchorDayB,
      rentAmountCentavos: tenant.rentAmountCentavos,
      lateFeePercent: tenant.lateFeePercent,
      lateFeeGraceDays: tenant.lateFeeGraceDays,
    },
    paymentCount: tenant.paymentCount,
    options: [...due, ...ahead],
  };
}
