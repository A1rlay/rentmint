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
    <div className="grid gap-6 max-w-3xl">
      <header className="rm-head">
        <div>
          <h1 className="rm-h1">Nuevo {copy.customer}</h1>
          <p className="rm-muted">
            Con estos datos se arma su plan de pagos. Antes de guardar verás abajo cómo queda.
          </p>
        </div>
      </header>
      <TenantForm action={createTenant} copy={copy} groups={groups} />
    </div>
  );
}
