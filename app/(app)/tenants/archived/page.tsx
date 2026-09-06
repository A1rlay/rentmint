import Link from "next/link";
import Image from "next/image";
import { requireSession } from "@/lib/session";
import { dal } from "@/lib/dal";
import { formatES, parseISO, formatMXN } from "@/lib/dates";
import RestoreButton from "./_components/restore-button";

export default async function ArchivedTenantsPage() {
  const { user } = await requireSession();
  const scoped = dal(user.id);
  const tenants = await scoped.tenants.listArchived();

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-4">
        <Link
          href="/dashboard"
          className="text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          ← Inicio
        </Link>
      </div>

      <div>
        <h1 className="text-2xl font-bold text-foreground">Inquilinos archivados</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {tenants.length === 0
            ? "No hay inquilinos archivados"
            : `${tenants.length} inquilino${tenants.length !== 1 ? "s" : ""} archivado${tenants.length !== 1 ? "s" : ""}`}
        </p>
      </div>

      {tenants.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <p className="text-4xl mb-4">📁</p>
          <p className="font-medium">Sin archivados</p>
          <p className="text-sm mt-1">Los inquilinos archivados aparecen aquí</p>
        </div>
      ) : (
        <div className="space-y-3">
          {tenants.map((tenant) => (
            <div
              key={tenant.id}
              className="bg-card border border-card-border rounded-xl p-4 flex items-center gap-4"
            >
              <div className="relative w-12 h-12 rounded-full overflow-hidden bg-muted flex-shrink-0">
                {tenant.photoDocumentId ? (
                  <Image
                    src={`/api/documents/${tenant.photoDocumentId}`}
                    alt={tenant.name}
                    fill
                    // unoptimized: /api/documents/[id] is session-gated; next/image's
                    // internal fetch for local sources drops cookies, so the optimizer
                    // 400s. See tenant-photo-input.tsx for the full explanation.
                    unoptimized
                    className="object-cover"
                    sizes="48px"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xl font-bold text-muted-foreground">
                    {tenant.name.charAt(0).toUpperCase()}
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <p className="font-semibold text-foreground truncate">{tenant.name}</p>
                <p className="text-xs text-muted-foreground truncate">{tenant.address}</p>
                <p className="text-xs text-muted-foreground">
                  {formatMXN(tenant.rentAmountCentavos)} / mes · Desde{" "}
                  {formatES(parseISO(tenant.rentSince), "d MMM yyyy")}
                  {tenant.archivedAt && (
                    <> · Archivado el {formatES(new Date(tenant.archivedAt), "d MMM yyyy")}</>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                <Link
                  href={`/tenants/${tenant.id}`}
                  className="text-sm text-primary hover:underline"
                >
                  Ver historial
                </Link>
                <RestoreButton tenantId={tenant.id} name={tenant.name} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
