import Link from "next/link";
import { IconArchive, IconArrowLeft } from "@/app/_components/icons";
import Image from "next/image";
import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import { dalFor } from "@/lib/dal";
import { formatES, parseISO, formatMXN } from "@/lib/dates";
import RestoreButton from "./_components/restore-button";

export default async function ArchivedTenantsPage() {
  const session = await requireApprovedSession();
  const copy = copyFor(session.org.businessType);
  const scoped = dalFor(session);
  const tenants = await scoped.tenants.listArchived();

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-4">
        <Link
          href="/tenants"
          className="inline-flex items-center gap-1.5 -ml-2 px-2 min-h-11 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <IconArrowLeft className="h-4 w-4" />
          {copy.customerPlural[0].toUpperCase() + copy.customerPlural.slice(1)}
        </Link>
      </div>

      <div>
        <h1 className="app-title text-3xl text-foreground">{copy.customerPlural[0].toUpperCase() + copy.customerPlural.slice(1)} archivados</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {tenants.length === 0
            ? `Aquí queda quien ya no te paga, con su historial completo`
            : `${tenants.length} ${tenants.length === 1 ? copy.customer : copy.customerPlural} archivado${tenants.length !== 1 ? "s" : ""}`}
        </p>
      </div>

      {tenants.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <IconArchive className="h-10 w-10 mx-auto mb-4" />
          <p className="font-medium text-foreground">No has archivado a nadie</p>
          <p className="text-sm mt-1 max-w-md mx-auto">
            Cuando un {copy.customer} termine de pagar o se vaya, archívalo desde su página: sale
            de tu inicio y su enlace deja de abrir, pero su historial se conserva y puedes
            restaurarlo desde aquí.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {tenants.map((tenant) => (
            <div
              key={tenant.id}
              className="app-card p-4 flex items-center gap-4"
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
                  {formatMXN(tenant.rentAmountCentavos)} por pago · Desde{" "}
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
