"use client";

import { useActionState, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { addTenantsToGroup, removeTenantFromGroup } from "@/app/(app)/groups/actions";
import { BULK_ASSIGN_MAX, GROUP_ERRORS } from "@/lib/groups";
import { useToast } from "@/lib/toast";
import { IconUsers } from "@/app/_components/icons";
import { plural } from "./board-format";
import { settle } from "./run-action";
import { FormError } from "./form-bits";
import { BTN_PRIMARY, BTN_QUIET_DANGER, BTN_SECONDARY, FIELD, LABEL } from "./ui";

export type MemberRow = { id: string; name: string; address: string | null };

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
    const { added, alreadyMembers } = result;
    toast(
      added > 0
        ? `${added} ${plural(added, `${customer} agregado`, `${customerPlural} agregados`)} a «${groupName}»`
        : `${alreadyMembers} ya ${plural(alreadyMembers, "estaba", "estaban")} en el grupo`,
      added > 0 ? "success" : "info"
    );
    closePicker();
    return null;
  }, null);

  function toggle(id: string, on: boolean) {
    setPicked((prev) => (on ? [...prev.filter((x) => x !== id), id] : prev.filter((x) => x !== id)));
  }

  return (
    <div className="space-y-4">
      {members.length === 0 ? (
        !open && (
          <div className="app-card px-4 py-10 text-center text-muted-foreground">
            <IconUsers className="h-8 w-8 mx-auto mb-3" />
            <p className="font-medium text-foreground">Este grupo aún no tiene {customerPlural}</p>
            <p className="text-sm mt-1">
              Agrega al menos uno para que alguien vea los avisos en su portal.
            </p>
          </div>
        )
      ) : (
        <ul className="app-card divide-y divide-card-border">
          {members.map((m) => (
            <MemberItem key={m.id} groupId={groupId} member={m} />
          ))}
        </ul>
      )}

      {!open &&
        (candidates.length > 0 ? (
          <button
            ref={openButton}
            type="button"
            onClick={() => setOpen(true)}
            className={members.length === 0 ? BTN_PRIMARY : BTN_SECONDARY}
          >
            {members.length === 0 ? `Agregar el primer ${customer}` : `Agregar ${customerPlural}`}
          </button>
        ) : members.length === 0 ? (
          // Nobody to add at all: the action that fills this is one step back.
          <p className="text-sm text-muted-foreground">
            Todavía no tienes {customerPlural} registrados.{" "}
            <Link href="/tenants/new" className="text-primary font-medium underline">
              Registrar un {customer}
            </Link>
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Todos tus {customerPlural} activos ya están en este grupo.
          </p>
        ))}

      {open && (
        <form action={addAction} className="app-card p-4 space-y-4">
          <fieldset className="space-y-3">
            <legend className="text-base font-semibold text-foreground">
              Agregar {customerPlural} a «{groupName}»
            </legend>
            <p className="text-sm text-muted-foreground">
              Cada {customer} pertenece a un solo grupo: si eliges a alguien que ya está en otro,
              se moverá a este.
            </p>

            {candidates.length > SEARCH_FROM && (
              <div className="space-y-1">
                <label htmlFor={`${uid}-q`} className={LABEL}>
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
              <p className="text-sm text-muted-foreground py-2">
                Ningún {customer} coincide con «{query.trim()}».
              </p>
            ) : (
              <ul className="max-h-80 overflow-y-auto rounded-lg border border-card-border divide-y divide-card-border">
                {visible.map((c) => {
                  const checked = selected.includes(c.id);
                  return (
                    <li key={c.id}>
                      <label className="flex items-center gap-3 px-3 py-2 min-h-11 cursor-pointer hover:bg-muted">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => toggle(c.id, e.target.checked)}
                          className="h-5 w-5 flex-shrink-0 accent-[var(--brand-solid)]"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-foreground [overflow-wrap:anywhere]">
                            {c.name}
                          </span>
                          {c.address && (
                            <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">
                              {c.address}
                            </span>
                          )}
                          {c.currentGroupName && (
                            <span className="block text-xs text-muted-foreground">
                              Ahora en «{c.currentGroupName}» — se moverá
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

          <p className="text-sm text-muted-foreground" aria-live="polite">
            {selected.length === 0
              ? "Ninguno seleccionado"
              : `${selected.length} ${plural(selected.length, "seleccionado", "seleccionados")}`}
            {tooMany && ` — el máximo por vez es ${BULK_ASSIGN_MAX}`}
          </p>

          <FormError message={error} />

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={adding || selected.length === 0 || tooMany}
              className={BTN_PRIMARY}
            >
              {adding ? "Agregando…" : "Agregar al grupo"}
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

function MemberItem({ groupId, member }: { groupId: string; member: MemberRow }) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      const result = await settle(() => removeTenantFromGroup(groupId, member.id));
      if (result.ok) {
        toast(`${member.name} ya no está en el grupo`, "info");
        return;
      }
      toast(result.error, "error");
      // The list on screen was stale; show what is true now.
      if (result.error === GROUP_ERRORS.tenantNotInGroup) router.refresh();
    });
  }

  return (
    <li
      aria-busy={pending || undefined}
      className={`flex items-center gap-3 px-4 py-2 ${pending ? "opacity-60" : ""}`}
    >
      <span
        aria-hidden="true"
        className="w-9 h-9 rounded-full bg-muted flex items-center justify-center text-sm font-bold text-muted-foreground flex-shrink-0"
      >
        {member.name.charAt(0).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <Link
          href={`/tenants/${member.id}`}
          className="inline-flex items-center min-h-11 text-sm font-medium text-foreground hover:underline [overflow-wrap:anywhere]"
        >
          {member.name}
        </Link>
        {member.address && (
          <span className="block -mt-2 pb-1 text-xs text-muted-foreground truncate">
            {member.address}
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
