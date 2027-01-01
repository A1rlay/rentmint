import { notFound } from "next/navigation";
import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import { dalFor } from "@/lib/dal";
import { todayMX } from "@/lib/dates";
import { defaultRentStart, rentStartLabel, rentStarts } from "@/lib/rent-change";
import TenantForm from "@/app/(app)/tenants/_components/tenant-form";
import { updateTenant } from "@/app/(app)/tenants/actions";

type Props = {
  params: Promise<{ id: string }>;
};

export default async function EditTenantPage({ params }: Props) {
  const { id } = await params;
  const session = await requireApprovedSession();
  const copy = copyFor(session.org.businessType);
  const scoped = dalFor(session);

  const [tenant, liveGroups, payments] = await Promise.all([
    scoped.tenants.get(id),
    scoped.groups.list(),
    scoped.payments.allForTenant(id),
  ]);
  if (!tenant) notFound();
  const groups = liveGroups.map(({ id, name }) => ({ id, name }));

  const today = todayMX();
  const starts = rentStarts(tenant, payments, today);

  const boundAction = updateTenant.bind(null, id);

  return (
    <div className="grid gap-6 max-w-3xl">
      <header className="rm-head">
        <div>
          <h1 className="rm-h1">Editar {copy.customer}</h1>
          <p className="rm-muted">{tenant.name}</p>
        </div>
      </header>
      <TenantForm
        action={boundAction}
        defaultValues={tenant}
        copy={copy}
        groups={groups}
        rentStarts={starts.map((o) => ({ dueDate: o.dueDate, label: rentStartLabel(o, tenant.paymentCount) }))}
        defaultRentStart={defaultRentStart(starts, today)}
      />
    </div>
  );
}
