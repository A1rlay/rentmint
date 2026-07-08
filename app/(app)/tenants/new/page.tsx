import { requireSession } from "@/lib/session";
import TenantForm from "@/app/(app)/tenants/_components/tenant-form";
import { createTenant } from "@/app/(app)/tenants/actions";

export default async function NewTenantPage() {
  await requireSession();
  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Nuevo Inquilino</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Completa la información del nuevo inquilino
        </p>
      </div>
      <TenantForm action={createTenant} />
    </div>
  );
}
