import Link from "next/link";
import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import { dalFor } from "@/lib/dal";
import type { GroupSummary } from "@/lib/dal";
import { IconArchive, IconUsers } from "@/app/_components/icons";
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
    <div className="grid gap-6 max-w-3xl">
      <header className="rm-head">
        <div>
          <h1 className="rm-h1">Grupos</h1>
          <p className="rm-muted">
            Un grupo junta a los {copy.customerPlural} que tienen algo en común —un edificio, una
            privada, una sucursal— para avisarles a todos de una sola vez. Lo que publicas en un
            grupo aparece en el portal de cada uno.
          </p>
        </div>
      </header>

      {/* First run. Says what goes here and what the three steps to a first
          aviso are; the action that fills it is the form directly below, so
          there is no second button competing with it. */}
      {groups.length === 0 && (
        <div className="rm-empty rm-muted">
          <IconUsers className="rm-icon" />
          <p className="rm-h2 text-foreground">Aún no tienes grupos</p>
          <p className="rm-small">
            Sirve para lo que hoy le escribes a cada {copy.customer} por separado: un corte de
            agua, un cambio de cuenta para depositar, un día de mantenimiento.
          </p>
          <ol className="max-w-sm grid gap-1.5 text-sm list-decimal list-inside">
            <li>Crea el grupo con el nombre con que ya lo conoces.</li>
            <li>Agrega a sus {copy.customerPlural}.</li>
            <li>Publica tu primer aviso: lo verán al abrir su enlace del portal.</li>
          </ol>
        </div>
      )}

      <section aria-label="Crear grupo" className="rm-panel rm-panel--pad">
        <CreateGroupForm customerPlural={copy.customerPlural} firstGroup={groups.length === 0} />
      </section>

      {groups.length > 0 && (
        <section aria-labelledby="grupos-activos" className="grid gap-3">
          <h2 id="grupos-activos" className="rm-h2">
            {countLabel(groups.length, "grupo", "grupos", "")}
          </h2>
          <div className="rm-panel">
            {groups.map((g) => (
              <GroupCard
                key={g.id}
                group={g}
                customer={copy.customer}
                customerPlural={copy.customerPlural}
              />
            ))}
          </div>
        </section>
      )}

      {archived.length > 0 && (
        <details>
          <summary className="rm-btn rm-btn--line">
            <IconArchive className="rm-icon" />
            Grupos archivados ({archived.length})
          </summary>
          <p className="rm-small rm-muted mt-2">
            Un grupo archivado ya no se puede usar ni restaurar. Sus avisos se conservan para que
            los consultes; tus {copy.customerPlural} ya no los ven.
          </p>
          <div className="rm-panel rm-panel--pad mt-3">
            {archived.map((g) => (
              <Link key={g.id} href={`/groups/${g.id}`} className="rm-note">
                <div>
                  <span className="rm-row__name break-words">{g.name}</span>
                  <span className="rm-small rm-muted">
                    {countLabel(g.announcementCount, "aviso", "avisos", "Sin avisos")}
                    {g.archivedAt && (
                      <>
                        {" "}
                        · archivado el{" "}
                        <time dateTime={isoInstant(g.archivedAt)}>{formatPostedAt(g.archivedAt)}</time>
                      </>
                    )}
                  </span>
                </div>
              </Link>
            ))}
          </div>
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
    <Link href={`/groups/${group.id}`} className="rm-row rm-row--simple">
      <span aria-hidden="true" className="rm-avatar">
        <IconUsers className="rm-icon" />
      </span>
      <span className="min-w-0">
        <span className="rm-row__name break-words">{group.name}</span>
        <span className="rm-row__sub whitespace-normal">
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
