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

  // Narrowed here, on the server: a `Tenant` row carries far more than a
  // picker needs, and everything passed to a Client Component is serialised
  // into the page.
  const memberRows: MemberRow[] = members.map(({ id, name, address }) => ({ id, name, address }));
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
                  `Sin ${copy.customerPlural}`
                )}
            {" · "}
            {countLabel(group.announcementCount, "aviso", "avisos", "Sin avisos")}
          </p>
        </div>

        {archived ? (
          <p data-tone="warning" className="rounded-lg border px-4 py-3 text-sm tone-surface">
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
            . Sus avisos se conservan como historial, pero ya no se muestran en ningún portal y no
            se puede publicar ni agregar {copy.customerPlural}.
          </p>
        ) : (
          <GroupSettings
            groupId={group.id}
            name={group.name}
            memberCount={group.memberCount}
            customer={copy.customer}
            customerPlural={copy.customerPlural}
          />
        )}
      </div>

      {/* ── Avisos ─────────────────────────────────────────────────────── */}
      <section aria-labelledby="avisos" className="space-y-4">
        <h2 id="avisos" className="app-title text-xl text-foreground">
          Avisos
        </h2>

        {!archived && (
          <div className="app-card p-4 sm:p-5 space-y-4">
            {group.memberCount === 0 && (
              <p data-tone="warning" className="rounded-lg border px-3 py-2 text-sm tone-surface">
                Este grupo aún no tiene {copy.customerPlural}: nadie verá el aviso hasta que{" "}
                <a href="#integrantes" className="font-semibold underline">
                  agregues al menos uno
                </a>
                .
              </p>
            )}
            <AnnouncementForm kind="create" groupId={group.id} />
          </div>
        )}

        {announcements.length === 0 ? (
          <div className="text-center py-10 text-muted-foreground">
            <IconMegaphone className="h-8 w-8 mx-auto mb-3" />
            <p className="font-medium text-foreground">Aún no hay avisos</p>
            <p className="text-sm mt-1">
              {archived
                ? "Este grupo se archivó sin avisos publicados."
                : `Publica el primero con el formulario de arriba. Los ${copy.customerPlural} del grupo lo verán en su portal.`}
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
                it, so a truncated board is never presented as complete. */}
            {boardHasMore && (
              <p className="text-xs text-muted-foreground text-center">
                Se muestran los {OWNER_BOARD_LIMIT} avisos más recientes; puede haber anteriores
                que no aparecen aquí.
              </p>
            )}
          </>
        )}
      </section>

      {/* ── Integrantes ────────────────────────────────────────────────── */}
      {!archived && (
        <section aria-labelledby="integrantes" className="space-y-4 scroll-mt-24">
          <h2 id="integrantes" tabIndex={-1} className="app-title text-xl text-foreground scroll-mt-24">
            {customersTitle} del grupo
          </h2>
          <GroupMembers
            groupId={group.id}
            groupName={group.name}
            members={memberRows}
            candidates={candidates}
            customer={copy.customer}
            customerPlural={copy.customerPlural}
          />
        </section>
      )}
    </div>
  );
}
