"use client";

import { useActionState, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { archiveGroup, renameGroup } from "@/app/(app)/groups/actions";
import { GROUP_NAME_MAX } from "@/lib/groups";
import { useConfirm } from "@/lib/confirm";
import { useToast } from "@/lib/toast";
import { IconArchive } from "@/app/_components/icons";
import { plural } from "./board-format";
import { settle } from "./run-action";
import { CharCounter, FormError } from "./form-bits";
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, FIELD, LABEL } from "./ui";

type Props = {
  groupId: string;
  name: string;
  memberCount: number;
  announcementCount: number;
  /** Vertical vocabulary: "inquilino" / "inquilinos", "cliente" / "clientes". */
  customer: string;
  customerPlural: string;
};

/** Rename and archive, for a live group. Not rendered for an archived one. */
export default function GroupSettings({
  groupId,
  name,
  memberCount,
  announcementCount,
  customer,
  customerPlural,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const uid = useId();
  const renameButton = useRef<HTMLButtonElement>(null);

  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(name);
  const [archiving, startArchive] = useTransition();

  function closeRename() {
    setRenaming(false);
    // The form unmounts with the focus inside it; hand it back to the control
    // that opened it once that control is on screen again.
    requestAnimationFrame(() => renameButton.current?.focus());
  }

  const [error, renameAction, saving] = useActionState(
    async (_prev: string | null, formData: FormData) => {
      const result = await settle(() => renameGroup(groupId, null, formData));
      if (!result.ok) return result.error;
      toast("Nombre del grupo actualizado");
      closeRename();
      return null;
    },
    null
  );

  async function handleArchive() {
    // Three things happen and none can be taken back from the app, so each
    // is said with its number: who is cut off, what happens to what was
    // published, and what "undoing" it would really cost.
    const who =
      memberCount === 1 ? `Su único ${customer}` : `Sus ${memberCount} ${customerPlural}`;
    const people =
      memberCount > 0
        ? `${who} ${plural(memberCount, "quedará", "quedarán")} sin grupo y ${plural(memberCount, "dejará", "dejarán")} de ver estos avisos en su portal. `
        : `Nadie está en este grupo, así que nadie deja de ver nada. `;
    const board =
      announcementCount > 0
        ? `${plural(announcementCount, "Su aviso se guarda", `Sus ${announcementCount} avisos se guardan`)} solo para tu consulta y aquí ya no podrás publicar. `
        : "Aquí ya no podrás publicar. ";
    const wayBack =
      memberCount > 0
        ? `Un grupo archivado no se puede restaurar: para deshacerlo tendrías que crear otro grupo y volver a agregar a cada ${customer}.`
        : "Un grupo archivado no se puede restaurar.";
    const ok = await confirm({
      title: `¿Archivar «${name}»?`,
      message: people + board + wayBack,
      confirmLabel: "Archivar grupo",
      destructive: true,
    });
    if (!ok) return;
    startArchive(async () => {
      const result = await settle(() => archiveGroup(groupId));
      if (!result.ok) {
        toast(result.error, "error");
        return;
      }
      const n = result.ungroupedCount;
      toast(
        n > 0
          ? `Grupo archivado. ${n} ${plural(n, customer, customerPlural)} ${plural(n, "quedó", "quedaron")} sin grupo.`
          : "Grupo archivado",
        "info"
      );
      router.push("/groups");
    });
  }

  if (renaming) {
    return (
      <form action={renameAction} className="app-card p-4 space-y-3">
        <div className="space-y-1">
          <label htmlFor={`${uid}-name`} className={LABEL}>
            Nombre del grupo
          </label>
          <input
            id={`${uid}-name`}
            name="name"
            type="text"
            required
            autoFocus
            maxLength={GROUP_NAME_MAX}
            autoComplete="off"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${uid}-hint ${uid}-count${error ? ` ${uid}-error` : ""}`}
            className={FIELD}
          />
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <p id={`${uid}-hint`} className="text-xs text-muted-foreground">
              Tus {customerPlural} verán el nombre nuevo en su portal.
            </p>
            <CharCounter id={`${uid}-count`} value={draft} max={GROUP_NAME_MAX} />
          </div>
        </div>
        <FormError id={`${uid}-error`} message={error} />
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={saving} className={BTN_PRIMARY}>
            {saving ? "Guardando…" : "Guardar nombre"}
          </button>
          <button type="button" onClick={closeRename} disabled={saving} className={BTN_SECONDARY}>
            Cancelar
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      <button
        ref={renameButton}
        type="button"
        onClick={() => {
          setDraft(name);
          setRenaming(true);
        }}
        disabled={archiving}
        className={BTN_SECONDARY}
      >
        Cambiar nombre
      </button>
      <button type="button" onClick={handleArchive} disabled={archiving} className={BTN_DANGER}>
        <IconArchive className="h-4 w-4" />
        {archiving ? "Archivando…" : "Archivar grupo"}
      </button>
    </div>
  );
}
