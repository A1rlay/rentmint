import Link from "next/link";
import { RmIcon } from "@/app/_components/icons";
import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import { dalFor } from "@/lib/dal";
import { todayMX, formatES, parseISO } from "@/lib/dates";
import { formatPesos } from "@/lib/money";
import { accountFor } from "@/lib/ledger";
import type { Account } from "@/lib/ledger";
import { rentNow } from "@/lib/rent-change";
import Directory from "./_components/directory";
import type { DirectoryRow } from "./_components/directory";

export const metadata = { title: "Clientes · RentMind" };

function statusOf(
  account: Account,
  today: string,
  reported: boolean
): Pick<DirectoryRow, "tone" | "status" | "owes"> {
  const overdue = account.overdue.length;
  const dueToday = account.next !== null && account.next.dueDate === today;
  if (reported) {
    return { tone: "info", status: "Por confirmar", owes: overdue > 0 || dueToday };
  }
  if (overdue > 0) {
    return {
      tone: "danger",
      status: `Debe ${overdue} ${overdue === 1 ? "pago" : "pagos"}`,
      owes: true,
    };
  }
  if (dueToday) {
    return { tone: "warning", status: "Vence hoy", owes: true };
  }
  if (account.next === null) {
    return { tone: "success", status: "Liquidado", owes: false };
  }
  return { tone: "neutral", status: "Al corriente", owes: false };
}

function nextLabelOf(account: Account, today: string): string {
  const upcoming = account.obligations.find(
    (o) => o.paidAt === null && o.dueDate >= today
  );
  if (upcoming) return formatES(parseISO(upcoming.dueDate), "d MMM");
  return account.overdue.length === 0 ? "Sin pagos pendientes" : "—";
}

export default async function TenantsPage() {
  const session = await requireApprovedSession();
  const copy = copyFor(session.org.businessType);
  const scoped = dalFor(session);

  const [tenants, paymentsByTenant, groups, archived, pending] = await Promise.all([
    scoped.tenants.list(),
    scoped.payments.forActiveTenants(),
    scoped.groups.list(),
    scoped.tenants.listArchived(),
    scoped.paymentReports.pending(),
  ]);

  const today = todayMX();
  const reportedIds = new Set(pending.map((report) => report.tenantId));
  const groupNames = new Map(groups.map((g) => [g.id, g.name]));

  const rows: DirectoryRow[] = tenants.map((tenant) => {
    const account = accountFor(tenant, paymentsByTenant.get(tenant.id) ?? [], today);
    return {
      id: tenant.id,
      name: tenant.name,
      subject: tenant.address ?? "",
      group: tenant.groupId === null ? null : groupNames.get(tenant.groupId) ?? null,
      ...statusOf(account, today, reportedIds.has(tenant.id)),
      next: nextLabelOf(account, today),
      onTime: account.punctuality,
      paidCount: account.progress
        ? `${account.progress.paid} de ${account.progress.total}`
        : "",
      amount: formatPesos(rentNow(tenant, paymentsByTenant.get(tenant.id) ?? [], today).centavos),
    };
  });
  rows.sort((a, b) => a.name.localeCompare(b.name, "es"));

  const plural = copy.customerPlural.charAt(0).toUpperCase() + copy.customerPlural.slice(1);
  const customerLabel = copy.customer.charAt(0).toUpperCase() + copy.customer.slice(1);

  return (
    <div className="space-y-8">
      <header className="rm-head">
        <div>
          <h1 className="rm-h1">{plural}</h1>
          <p className="rm-muted">
            {tenants.length} {tenants.length === 1 ? "activo" : "activos"}
            {archived.length > 0 && (
              <>
                {" · "}
                <Link className="rm-link" href="/tenants/archived">
                  {archived.length} {archived.length === 1 ? "archivado" : "archivados"}
                </Link>
              </>
            )}
          </p>
        </div>
        <div className="rm-head__actions">
          <Link className="rm-btn rm-btn--primary" href="/tenants/new">
            <RmIcon name="nuevo" />
            {copy.addCustomer}
          </Link>
        </div>
      </header>

      {tenants.length === 0 ? (
        <section className="rm-panel rm-empty">
          <h2 className="rm-h2">{copy.emptyTitle}</h2>
          <p className="rm-muted">{copy.emptyHint}</p>
          <Link className="rm-btn rm-btn--primary" href="/tenants/new">
            {copy.addCustomer}
          </Link>
        </section>
      ) : (
        <Directory
          rows={rows}
          groups={groups.map((g) => g.name)}
          customerLabel={customerLabel}
          amountLabel="Pago"
        />
      )}
    </div>
  );
}
