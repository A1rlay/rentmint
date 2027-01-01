"use client";

import { useActionState, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { addTenantsToGroup, removeTenantFromGroup } from "@/app/(app)/groups/actions";
import { BULK_ASSIGN_MAX, GROUP_ERRORS } from "@/lib/groups";
import { useConfirm } from "@/lib/confirm";
import { useToast } from "@/lib/toast";
import { initials } from "@/lib/money";
import { IconUsers } from "@/app/_components/icons";
import { plural } from "./board-format";
import { settle } from "./run-action";
import { FormError } from "./form-bits";
import { BTN_PRIMARY, BTN_QUIET_DANGER, BTN_SECONDARY, FIELD } from "./ui";

export type MemberRow = {
  id: string;
  name: string;
  address: string | null;
  /** Has a portal link that works. Without one they cannot see any aviso. */
  hasLink: boolean;
};

export type CandidateRow = {
  id: string;
  name: string;
  address: string | null;
  /** Name of the live group this customer is in now; adding MOVES them. */
  currentGroupName: string | null;
};

type Props = {
  groupId: string;
  groupName: string;
  members: MemberRow[];
  candidates: CandidateRow[];
  customer: string;
  customerPlural: string;
};

/** Above this many candidates the picker shows a search box. */
const SEARCH_FROM = 8;

export default function GroupMembers({
  groupId,
  groupName,
  members,
  candidates,
  customer,
  customerPlural,
}: Props) {
  const { toast } = useToast();
  const uid = useId();
  const openButton = useRef<HTMLButtonElement>(null);

  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [query, setQuery] = useState("");

  // The candidate list is server data and can change under an open picker
  // (another tab, a revalidation). Only ids still on offer are ever sent.
  const offered = new Set(candidates.map((c) => c.id));
  const selected = picked.filter((id) => offered.has(id));
  const needle = query.trim().toLocaleLowerCase("es");
  const visible = needle
    ? candidates.filter((c) =>
        `${c.name} ${c.address ?? ""}`.toLocaleLowerCase("es").includes(needle)
      )
    : candidates;
  const tooMany = selected.length > BULK_ASSIGN_MAX;

  function closePicker() {
    setOpen(false);
    setPicked([]);
    setQuery("");
    requestAnimationFrame(() => openButton.current?.focus());
  }

  const [error, addAction, adding] = useActionState(async () => {
    const result = await settle(() => addTenantsToGroup(groupId, selected));
    if (!result.ok) return result.error;
    const { added, alreadyMembers, inactive } = result;
    // `added` is exactly how many more rows the list now shows. Archived
    // customers are placed in the group but are not members until restored,
    // so they are reported apart and never counted as added.
    const archivedNote =
      inactive > 0
        ? ` ${inactive} ${plural(inactive, "está archivado y aparecerá", "están archivados y aparecerán")} aquí cuando ${plural(inactive, "lo", "los")} restaures.`
        : "";
    toast(
      added > 0
        ? `${added} ${plural(added, `${customer} agregado`, `${customerPlural} agregados`)} a «${groupName}».${archivedNote}`
        : alreadyMembers > 0
          ? `${plural(alreadyMembers, "Ya estaba", "Ya estaban")} en el grupo; no cambió nada.${archivedNote}`
          : `No se agregó a nadie.${archivedNote}`,
      added > 0 ? "success" : "info"
    );
    closePicker();
    return null;
  }, null);

  function toggle(id: string, on: boolean) {
    setPicked((prev) => (on ? [...prev.filter((x) => x !== id), id] : prev.filter((x) => x !== id)));
  }

  return (
    <div className="grid gap-4">
      {members.length === 0 ? (
        !open && (
          <div className="rm-panel rm-empty rm-muted">
            <IconUsers className="rm-icon" />
            <p className="rm-h2 text-foreground">Este grupo aún no tiene {customerPlural}</p>
            {candidates.length > 0 ? (
              <>
                <p className="rm-muted mt-1">
                  Agrega a quienes deban leer tus avisos. Puedes marcar a varios a la vez.
                </p>
                <button
                  ref={openButton}
                  type="button"
                  onClick={() => setOpen(true)}
                  className={`${BTN_PRIMARY} mt-5`}
                >
                  Agregar {customerPlural}
                </button>
              </>
            ) : (
              // Nobody to add at all: the action that fills this is one step
              // back, and the way from there into this group is said here so
              // the owner does not have to come back to finish.
              <>
                <p className="rm-muted mt-1">
                  Para llenarlo primero necesitas registrar a tus {customerPlural}. Al registrar a
                  cada uno podrás elegir «{groupName}» en el campo Grupo del mismo formulario.
                </p>
                <Link href="/tenants/new" className={`${BTN_PRIMARY} mt-5`}>
                  Registrar {customer}
                </Link>
              </>
            )}
          </div>
        )
      ) : (
        <ul className="rm-panel">
          {members.map((m) => (
            <MemberItem
              key={m.id}
              groupId={groupId}
              groupName={groupName}
              member={m}
              customerPlural={customerPlural}
            />
          ))}
        </ul>
      )}

      {!open &&
        members.length > 0 &&
        (candidates.length > 0 ? (
          <button
            ref={openButton}
            type="button"
            onClick={() => setOpen(true)}
            className={`${BTN_SECONDARY} justify-self-start`}
          >
            Agregar {customerPlural}
          </button>
        ) : (
          <p className="rm-muted">
            Todos tus {customerPlural} activos ya están en este grupo.{" "}
            <Link href="/tenants/new" className="rm-link">
              Registrar otro {customer}
            </Link>
          </p>
        ))}

      {open && (
        <form action={addAction} className="rm-panel rm-panel--pad grid gap-4">
          <fieldset className="grid gap-3">
            <legend className="rm-h2">
              Agregar {customerPlural} a «{groupName}»
            </legend>
            <p className="rm-muted">
              Cada {customer} puede estar en un solo grupo: si eliges a alguien que ya está en
              otro, saldrá de ese y dejará de ver sus avisos.
            </p>

            {candidates.length > SEARCH_FROM && (
              <div className="rm-field">
                <label htmlFor={`${uid}-q`}>
                  Buscar por nombre o dirección
                </label>
                <input
                  id={`${uid}-q`}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  // Enter in a filter box must not submit the selection.
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  autoComplete="off"
                  className={FIELD}
                />
              </div>
            )}

            {visible.length === 0 ? (
              <p className="rm-muted py-2">
                Ningún {customer} coincide con «{query.trim()}». Borra la búsqueda para ver a
                todos.
              </p>
            ) : (
              <ul className="max-h-80 overflow-y-auto divide-y divide-card-border">
                {visible.map((c) => {
                  const checked = selected.includes(c.id);
                  return (
                    <li key={c.id}>
                      <label className="flex items-center gap-3 px-3 py-2 min-h-11 cursor-pointer hover:bg-muted">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => toggle(c.id, e.target.checked)}
                          className="h-5 w-5 flex-shrink-0 accent-primary"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="rm-row__name break-words">
                            {c.name}
                          </span>
                          {c.address && (
                            <span className="rm-small rm-muted block break-words">
                              {c.address}
                            </span>
                          )}
                          {c.currentGroupName && (
                            <span className="rm-small rm-muted block">
                              Está en «{c.currentGroupName}»: al agregarlo saldrá de ese grupo
                            </span>
                          )}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </fieldset>

          <p className="rm-muted" aria-live="polite">
            {selected.length === 0
              ? "Marca a quién quieres agregar."
              : `${selected.length} ${plural(selected.length, "seleccionado", "seleccionados")}.`}
            {tooMany &&
              ` Se pueden agregar hasta ${BULK_ASSIGN_MAX} a la vez: desmarca ${
                selected.length - BULK_ASSIGN_MAX
              } y agrégalos después.`}
          </p>

          <FormError message={error} />

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={adding || selected.length === 0 || tooMany}
              className={BTN_PRIMARY}
            >
              {adding
                ? "Agregando…"
                : selected.length > 0 && !tooMany
                  ? `Agregar ${selected.length} al grupo`
                  : "Agregar al grupo"}
            </button>
            <button type="button" onClick={closePicker} disabled={adding} className={BTN_SECONDARY}>
              Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function MemberItem({
  groupId,
  groupName,
  member,
  customerPlural,
}: {
  groupId: string;
  groupName: string;
  member: MemberRow;
  customerPlural: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [pending, startTransition] = useTransition();

  // Asked first, although it can be undone by adding them again: the toast is
  // the only other signal, it lasts seconds, and what it would be reporting —
  // a person who silently stops seeing avisos — is invisible afterwards.
  // The await stays outside the transition (see invite-link.tsx for why).
  async function remove() {
    const ok = await confirm({
      title: `¿Quitar a ${member.name} del grupo?`,
      message: `Dejará de ver los avisos de «${groupName}» en su portal. Sus pagos y su enlace no cambian, y puedes volver a agregarlo cuando quieras con «Agregar ${customerPlural}».`,
      confirmLabel: "Quitar del grupo",
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await settle(() => removeTenantFromGroup(groupId, member.id));
      if (result.ok) {
        toast(`${member.name} salió del grupo y ya no ve sus avisos.`, "info");
        return;
      }
      if (result.error === GROUP_ERRORS.tenantNotInGroup) {
        // The list on screen was stale; say it with the name, then show what
        // is true now.
        toast(
          `${member.name} ya no estaba en este grupo: se movió a otro. Actualizamos la lista.`,
          "info"
        );
        router.refresh();
        return;
      }
      toast(result.error, "error");
    });
  }

  return (
    <li
      aria-busy={pending || undefined}
      className={`rm-row rm-row--simple ${pending ? "opacity-60" : ""}`}
    >
      <span aria-hidden="true" className="rm-avatar">
        {initials(member.name)}
      </span>
      <span className="min-w-0">
        <Link href={`/tenants/${member.id}`} className="rm-row__name break-words">
          {member.name}
        </Link>
        {member.address && <span className="rm-row__sub">{member.address}</span>}
        {/* The dead end between "published" and "seen": without a working
            link this person reads nothing. Said in words on the row, with the
            place where it is fixed — the link card lives on their own page. */}
        {!member.hasLink && (
          <span className="rm-small flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span data-tone="warning" className="rm-status">
              Sin enlace del portal
            </span>
            <span className="rm-muted">
              No verá los avisos hasta tenerlo.{" "}
              <Link
                href={`/tenants/${member.id}`}
                aria-label={`Generar el enlace del portal de ${member.name}`}
                className="rm-link"
              >
                Generar enlace
              </Link>
            </span>
          </span>
        )}
      </span>
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        aria-label={`Quitar a ${member.name} del grupo`}
        className={BTN_QUIET_DANGER}
      >
        {pending ? "Quitando…" : "Quitar"}
      </button>
    </li>
  );
}
