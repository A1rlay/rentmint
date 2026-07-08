import { notFound } from "next/navigation";
import { requireSession } from "@/lib/session";
import { dal } from "@/lib/dal";
import TenantForm from "@/app/(app)/tenants/_components/tenant-form";
import { updateTenant } from "@/app/(app)/tenants/actions";

type Props = {
  params: Promise<{ id: string }>;
};

export default async function EditTenantPage({ params }: Props) {
  const { id } = await params;
  const { user } = await requireSession();
  const scoped = dal(user.id);

  const tenant = await scoped.tenants.get(id);
  if (!tenant) notFound();

  const boundAction = updateTenant.bind(null, id);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Editar Inquilino</h1>
        <p className="text-sm text-muted-foreground mt-1">{tenant.name}</p>
      </div>
      <TenantForm action={boundAction} defaultValues={tenant} />
    </div>
  );
}
