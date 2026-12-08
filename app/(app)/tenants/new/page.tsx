import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import { dalFor } from "@/lib/dal";
import TenantForm from "@/app/(app)/tenants/_components/tenant-form";
import { createTenant } from "@/app/(app)/tenants/actions";

export default async function NewTenantPage() {
  const session = await requireApprovedSession();
  const copy = copyFor(session.org.businessType);
  const groups = (await dalFor(session).groups.list()).map(({ id, name }) => ({ id, name }));
  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="app-title text-3xl text-foreground">Nuevo {copy.customer}</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Con estos datos se arma su plan de pagos. Antes de guardar verás abajo cómo queda.
        </p>
      </div>
      <TenantForm action={createTenant} copy={copy} groups={groups} />
    </div>
  );
}
