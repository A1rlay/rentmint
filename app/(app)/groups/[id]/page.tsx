import Link from "next/link";
import { notFound } from "next/navigation";
import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import { dalFor } from "@/lib/dal";
import { OWNER_BOARD_LIMIT, isUuid } from "@/lib/groups";
import { IconArrowLeft, IconMegaphone } from "@/app/_components/icons";
import AnnouncementContent from "../_components/announcement-content";
import AnnouncementForm from "../_components/announcement-form";
import AnnouncementItem from "../_components/announcement-item";
import GroupMembers from "../_components/group-members";
import type { CandidateRow, MemberRow } from "../_components/group-members";
import GroupSettings from "../_components/group-settings";
import { countLabel, formatPostedAt, isoInstant } from "../_components/board-format";

type Props = { params: Promise<{ id: string }> };

export default async function GroupDetailPage({ params }: Props) {
  const { id } = await params;
  // DAL reads throw on a malformed uuid (Postgres 22P02). A bad id is a
  // missing page, not a server error — and it must be decided before any query.
  if (!isUuid(id)) notFound();

  const session = await requireApprovedSession();
  const copy = copyFor(session.org.businessType);
  const scoped = dalFor(session);

  // All five reads are scoped to the organization, so issuing them together
  // is safe even before we know the group exists: for a foreign or unknown id
  // `get` is null and the rest are empty — and nothing below renders.
  const [group, members, board, tenants, liveGroups] = await Promise.all([
    scoped.groups.get(id),
    scoped.groups.members(id),
    scoped.announcements.board(id),
    scoped.tenants.list(),
    scoped.groups.list(),
  ]);
  if (!group) notFound();
  const { rows: announcements, hasMore: boardHasMore } = board;

  const archived = group.archivedAt !== null;
  const customersTitle = copy.customerPlural[0].toUpperCase() + copy.customerPlural.slice(1);

  // Who can actually read an aviso: a member whose portal link exists and has
  // not been revoked. `tenants.list()` is already on this page for the picker
  // and carries both columns, so this costs no query. A member missing from
  // that list (a write between the two reads) is not flagged: an unfounded
  // "sin enlace" warning is worse than a missing one.
  const linkActive = new Map(
    tenants.map((t) => [t.id, Boolean(t.inviteToken) && !t.inviteRevokedAt])
  );

  // Narrowed here, on the server: a `Tenant` row carries far more than a
  // picker needs, and everything passed to a Client Component is serialised
  // into the page.
  const memberRows: MemberRow[] = members.map(({ id, name, address }) => ({
    id,
    name,
    address,
    hasLink: linkActive.get(id) ?? true,
  }));
  const withoutLink = memberRows.filter((m) => !m.hasLink).length;
  const groupNames = new Map(liveGroups.map((g) => [g.id, g.name]));
  const candidates: CandidateRow[] = archived
    ? []
    : tenants
        .filter((t) => t.groupId !== group.id)
        .map((t) => ({
          id: t.id,
          name: t.name,
          address: t.address,
          currentGroupName: t.groupId ? (groupNames.get(t.groupId) ?? null) : null,
        }));

  const pinnedCount = announcements.filter((a) => a.pinned).length;
  const noMembers = group.memberCount === 0;
  const many = (n: number) => (n === 1 ? copy.customer : copy.customerPlural);

  // ── Avisos ───────────────────────────────────────────────────────────────
  const avisos = (
    <section aria-labelledby="avisos" className="space-y-4">
      <div>
        <h2 id="avisos" className="app-title text-xl text-foreground">
          Avisos
        </h2>
        {!archived && (
          <p className="text-sm text-muted-foreground mt-1">
            Cada {copy.customer} del grupo los ve en su portal al abrir su enlace. RentMind no
            les envía notificación: si algo es urgente, avísales también por WhatsApp.
          </p>
        )}
      </div>

      {!archived && (
        <div className="app-card p-4 sm:p-5 space-y-4">
          {/* Nobody would read it — said before the owner writes, with the way
              out. Never a block: a board is not a mailbox, so an aviso left
              ready is seen by whoever joins later. */}
          {noMembers ? (
            <p data-tone="warning" className="rounded-lg border px-3 py-2 text-sm tone-surface">
              Todavía no hay nadie en este grupo, así que por ahora nadie verá lo que publiques.
              Puedes dejar un aviso listo —lo verá cada {copy.customer} que agregues después— o{" "}
              <a href="#integrantes" className="font-semibold underline">
                agregar primero a tus {copy.customerPlural}
              </a>
              .
            </p>
          ) : withoutLink === memberRows.length && withoutLink > 0 ? (
            <p data-tone="warning" className="rounded-lg border px-3 py-2 text-sm tone-surface">
              {withoutLink === 1
                ? `El único ${copy.customer} de este grupo no tiene`
                : `Ninguno de los ${withoutLink} ${copy.customerPlural} de este grupo tiene`}{" "}
              un enlace del portal activo, así que nadie verá el aviso todavía.{" "}
              <a href="#integrantes" className="font-semibold underline">
                Revisa la lista
              </a>{" "}
              y genera su enlace desde la página de cada uno.
            </p>
          ) : withoutLink > 0 ? (
            <p data-tone="info" className="rounded-lg border px-3 py-2 text-sm tone-surface">
              {withoutLink} de {memberRows.length} {many(memberRows.length)} aún no{" "}
              {withoutLink === 1 ? "tiene" : "tienen"} un enlace del portal activo y no{" "}
              {withoutLink === 1 ? "verá" : "verán"} los avisos.{" "}
              <a href="#integrantes" className="font-semibold underline">
                Ver quiénes
              </a>
              .
            </p>
          ) : null}
          <AnnouncementForm
            kind="create"
            groupId={group.id}
            pinnedCount={pinnedCount}
            memberCount={group.memberCount}
            customer={copy.customer}
            customerPlural={copy.customerPlural}
          />
        </div>
      )}

      {announcements.length === 0 ? (
        <div className="text-center py-10 text-muted-foreground">
          <IconMegaphone className="h-8 w-8 mx-auto mb-3" />
          <p className="font-medium text-foreground">
            {archived ? "Este grupo no tiene avisos" : "Aún no has publicado avisos aquí"}
          </p>
          <p className="text-sm mt-1">
            {archived
              ? "Se archivó sin que se publicara ninguno."
              : noMembers
                ? `Aquí quedará lo que publiques para este grupo. Lo más útil ahora es agregar a sus ${copy.customerPlural}.`
                : `Escribe el primero en el formulario de arriba: un corte de servicio, un cambio en la forma de pago, una fecha que deban recordar.`}
          </p>
        </div>
      ) : (
        <>
          <ul className="space-y-3">
            {announcements.map((a) => {
              const headingId = `aviso-${a.id}`;
              return (
                <li key={a.id}>
                  <AnnouncementItem
                    id={a.id}
                    headingId={headingId}
                    title={a.title}
                    body={a.body}
                    pinned={a.pinned}
                    readOnly={archived}
                    memberCount={group.memberCount}
                    customer={copy.customer}
                    customerPlural={copy.customerPlural}
                  >
                    <AnnouncementContent
                      headingId={headingId}
                      title={a.title}
                      body={a.body}
                      pinned={a.pinned}
                      createdAt={a.createdAt}
                      updatedAt={a.updatedAt}
                    />
                  </AnnouncementItem>
                </li>
              );
            })}
          </ul>
          {/* The read is capped; `hasMore` says whether older rows exist beyond
              it, so a truncated list is never presented as complete. There is
              no way to reach the older ones from the product yet, and the line
              says so instead of implying one. */}
          {boardHasMore && (
            <p className="text-xs text-muted-foreground text-center">
              Aquí ves los {OWNER_BOARD_LIMIT} avisos más recientes de este grupo. Los anteriores
              siguen guardados, pero por ahora esta pantalla no los muestra.
            </p>
          )}
        </>
      )}
    </section>
  );

  // ── Integrantes ──────────────────────────────────────────────────────────
  const integrantes = archived ? null : (
    <section aria-labelledby="integrantes" className="space-y-4 scroll-mt-24">
      <div>
        <h2 id="integrantes" tabIndex={-1} className="app-title text-xl text-foreground scroll-mt-24">
          {customersTitle} del grupo
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Quienes están aquí ven los avisos de este grupo. Cada {copy.customer} puede estar en un
          solo grupo a la vez.
        </p>
      </div>
      <GroupMembers
        groupId={group.id}
        groupName={group.name}
        members={memberRows}
        candidates={candidates}
        customer={copy.customer}
        customerPlural={copy.customerPlural}
      />
    </section>
  );

  return (
    <div className="space-y-8 max-w-3xl mx-auto">
      <Link
        href="/groups"
        className="inline-flex items-center gap-1.5 -ml-2 px-2 min-h-11 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
      >
        <IconArrowLeft className="h-4 w-4" />
        Grupos
      </Link>

      <div className="space-y-4 -mt-4">
        <div>
          <h1 className="app-title text-3xl text-foreground [overflow-wrap:anywhere]">
            {group.name}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {archived
              ? "Grupo archivado"
              : countLabel(
                  group.memberCount,
                  copy.customer,
                  copy.customerPlural,
                  `Aún sin ${copy.customerPlural}`
                )}
            {" · "}
            {countLabel(
              group.announcementCount,
              "aviso",
              "avisos",
              archived ? "Sin avisos" : "Aún sin avisos"
            )}
          </p>
        </div>

        {archived ? (
          <div data-tone="warning" className="rounded-lg border px-4 py-3 text-sm tone-surface space-y-2">
            <p>
              <strong className="font-semibold">Este grupo está archivado</strong>
              {group.archivedAt && (
                <>
                  {" "}
                  desde el{" "}
                  <time dateTime={isoInstant(group.archivedAt)}>
                    {formatPostedAt(group.archivedAt)}
                  </time>
                </>
              )}
              . Sus avisos se guardan solo para tu consulta: ya nadie los ve en su portal, y aquí
              no se puede publicar ni agregar {copy.customerPlural}.
            </p>
            <p>
              Un grupo archivado no se puede restaurar. Si lo necesitas otra vez,{" "}
              <Link href="/groups" className="font-semibold underline">
                crea un grupo nuevo
              </Link>{" "}
              —puede llevar el mismo nombre— y vuelve a agregar a sus {copy.customerPlural}.
            </p>
          </div>
        ) : (
          <GroupSettings
            groupId={group.id}
            name={group.name}
            memberCount={group.memberCount}
            announcementCount={group.announcementCount}
            customer={copy.customer}
            customerPlural={copy.customerPlural}
          />
        )}
      </div>

      {/* A group with nobody in it has one useful next step, and it is not
          writing: the people come first, then the board. Once someone is in,
          the board — the thing the owner returns for — leads again. */}
      {noMembers && !archived ? (
        <>
          {integrantes}
          {avisos}
        </>
      ) : (
        <>
          {avisos}
          {integrantes}
        </>
      )}
    </div>
  );
}
