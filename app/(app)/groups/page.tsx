import Link from "next/link";
import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import { dalFor } from "@/lib/dal";
import type { GroupSummary } from "@/lib/dal";
import { IconArchive, IconArrowLeft, IconUsers } from "@/app/_components/icons";
import CreateGroupForm from "./_components/create-group-form";
import { countLabel, formatPostedAt, isoInstant } from "./_components/board-format";

export const metadata = { title: "Grupos" };

export default async function GroupsPage() {
  const session = await requireApprovedSession();
  const copy = copyFor(session.org.businessType);
  const scoped = dalFor(session);
  // Two independent reads, one round trip's worth of waiting. A failure in
  // either throws to error.tsx — it is never shown as "no tienes grupos".
  const [groups, archived] = await Promise.all([
    scoped.groups.list(),
    scoped.groups.listArchived(),
  ]);

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1.5 -ml-2 px-2 min-h-11 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
      >
        <IconArrowLeft className="h-4 w-4" />
        Inicio
      </Link>

      <div>
        <h1 className="app-title text-3xl text-foreground">Grupos</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Un grupo junta a los {copy.customerPlural} que tienen algo en común —un edificio, una
          privada, una sucursal— para avisarles a todos de una sola vez. Lo que publicas en un
          grupo aparece en el portal de cada uno.
        </p>
      </div>

      {/* First run. Says what goes here and what the three steps to a first
          aviso are; the action that fills it is the form directly below, so
          there is no second button competing with it. */}
      {groups.length === 0 && (
        <div className="pt-4 text-muted-foreground">
          <IconUsers className="h-10 w-10 mx-auto mb-4" />
          <p className="font-medium text-foreground text-center">Aún no tienes grupos</p>
          <p className="text-sm mt-1 text-center">
            Sirve para lo que hoy le escribes a cada {copy.customer} por separado: un corte de
            agua, un cambio de cuenta para depositar, un día de mantenimiento.
          </p>
          <ol className="mt-4 mx-auto max-w-sm space-y-1.5 text-sm list-decimal list-inside">
            <li>Crea el grupo con el nombre con que ya lo conoces.</li>
            <li>Agrega a sus {copy.customerPlural}.</li>
            <li>Publica tu primer aviso: lo verán al abrir su enlace del portal.</li>
          </ol>
        </div>
      )}

      <section aria-label="Crear grupo" className="app-card p-4 sm:p-5">
        <CreateGroupForm customerPlural={copy.customerPlural} firstGroup={groups.length === 0} />
      </section>

      {groups.length > 0 && (
        <section aria-labelledby="grupos-activos" className="space-y-3">
          <h2 id="grupos-activos" className="text-sm font-semibold text-muted-foreground">
            {countLabel(groups.length, "grupo", "grupos", "")}
          </h2>
          <ul className="space-y-3">
            {groups.map((g) => (
              <li key={g.id}>
                <GroupCard group={g} customer={copy.customer} customerPlural={copy.customerPlural} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {archived.length > 0 && (
        <details>
          <summary className="cursor-pointer inline-flex items-center gap-2 min-h-11 text-sm font-medium text-primary">
            <IconArchive className="h-4 w-4" />
            Grupos archivados ({archived.length})
          </summary>
          <p className="text-sm text-muted-foreground mt-2">
            Un grupo archivado ya no se puede usar ni restaurar. Sus avisos se conservan para que
            los consultes; tus {copy.customerPlural} ya no los ven.
          </p>
          <ul className="mt-3 app-card divide-y divide-card-border">
            {archived.map((g) => (
              <li key={g.id}>
                <Link
                  href={`/groups/${g.id}`}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 min-h-11 hover:bg-muted transition-colors"
                >
                  <span className="text-sm font-medium text-foreground [overflow-wrap:anywhere]">
                    {g.name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {countLabel(g.announcementCount, "aviso", "avisos", "Sin avisos")}
                    {g.archivedAt && (
                      <>
                        {" "}
                        · archivado el{" "}
                        <time dateTime={isoInstant(g.archivedAt)}>{formatPostedAt(g.archivedAt)}</time>
                      </>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function GroupCard({
  group,
  customer,
  customerPlural,
}: {
  group: GroupSummary;
  customer: string;
  customerPlural: string;
}) {
  return (
    <Link href={`/groups/${group.id}`} className="app-card p-4 flex items-center gap-4">
      <span
        aria-hidden="true"
        className="w-11 h-11 rounded-full bg-muted flex items-center justify-center text-muted-foreground flex-shrink-0"
      >
        <IconUsers className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-foreground [overflow-wrap:anywhere]">
          {group.name}
        </span>
        <span className="block text-xs text-muted-foreground mt-0.5">
          {/* A zero is the next step, so it is worded as one: a group with
              nobody in it reaches nobody, and that should be visible from the
              list without opening the group. */}
          {countLabel(group.memberCount, customer, customerPlural, `Falta agregar ${customerPlural}`)}
          {" · "}
          {/* The contract gives a count, not the date of the latest
              announcement, so the hint is the count. */}
          {countLabel(group.announcementCount, "aviso", "avisos", "Aún sin avisos")}
        </span>
      </span>
    </Link>
  );
}
