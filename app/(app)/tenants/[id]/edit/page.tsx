import { notFound } from "next/navigation";
import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import { dalFor } from "@/lib/dal";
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

  const [tenant, liveGroups] = await Promise.all([
    scoped.tenants.get(id),
    scoped.groups.list(),
  ]);
  if (!tenant) notFound();
  const groups = liveGroups.map(({ id, name }) => ({ id, name }));

  const boundAction = updateTenant.bind(null, id);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="app-title text-3xl text-foreground">Editar {copy.customer}</h1>
        <p className="text-sm text-muted-foreground mt-1">{tenant.name}</p>
      </div>
      <TenantForm action={boundAction} defaultValues={tenant} copy={copy} groups={groups} />
    </div>
  );
}
