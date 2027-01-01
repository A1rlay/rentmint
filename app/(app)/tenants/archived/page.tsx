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
    <div className="grid gap-6 max-w-5xl">
      <Link href="/tenants" className="rm-link inline-flex items-center gap-2 justify-self-start">
        <IconArrowLeft className="rm-icon" />
        {copy.customerPlural[0].toUpperCase() + copy.customerPlural.slice(1)}
      </Link>

      <header className="rm-head">
        <div>
          <h1 className="rm-h1">{copy.customerPlural[0].toUpperCase() + copy.customerPlural.slice(1)} archivados</h1>
          <p className="rm-muted">
            {tenants.length === 0
              ? `Aquí queda quien ya no te paga, con su historial completo`
              : `${tenants.length} ${tenants.length === 1 ? copy.customer : copy.customerPlural} archivado${tenants.length !== 1 ? "s" : ""}`}
          </p>
        </div>
      </header>

      {tenants.length === 0 ? (
        <div className="rm-empty rm-muted">
          <IconArchive className="rm-icon" />
          <p className="rm-h2 text-foreground">No has archivado a nadie</p>
          <p className="rm-small max-w-md">
            Cuando un {copy.customer} termine de pagar o se vaya, archívalo desde su página: sale
            de tu lista y su enlace deja de abrir, pero su historial se conserva y puedes
            restaurarlo desde aquí.
          </p>
        </div>
      ) : (
        <div className="rm-panel">
          {tenants.map((tenant) => (
            <div key={tenant.id} className="rm-row rm-row--simple">
              <div className="relative w-10 h-10 rounded-full overflow-hidden bg-muted flex-shrink-0">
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
                    sizes="40px"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xl font-bold text-muted-foreground">
                    {tenant.name.charAt(0).toUpperCase()}
                  </div>
                )}
              </div>

              <div className="min-w-0">
                <p className="rm-row__name truncate">{tenant.name}</p>
                <p className="rm-small rm-muted truncate">{tenant.address}</p>
                <p className="rm-small rm-muted">
                  {formatMXN(tenant.rentAmountCentavos)} por pago · Desde{" "}
                  {formatES(parseISO(tenant.rentSince), "d MMM yyyy")}
                  {tenant.archivedAt && (
                    <> · Archivado el {formatES(new Date(tenant.archivedAt), "d MMM yyyy")}</>
                  )}
                </p>
              </div>

              <div className="col-start-2 col-span-2 flex items-center gap-2 -ml-4 md:col-start-3 md:col-span-1 md:ml-0">
                <Link href={`/tenants/${tenant.id}`} className="rm-btn rm-btn--quiet">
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
