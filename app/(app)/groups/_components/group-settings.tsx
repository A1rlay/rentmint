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
  /** Vertical vocabulary: "inquilino" / "inquilinos", "cliente" / "clientes". */
  customer: string;
  customerPlural: string;
};

/** Rename and archive, for a live group. Not rendered for an archived one. */
export default function GroupSettings({
  groupId,
  name,
  memberCount,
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
      toast("Nombre actualizado");
      closeRename();
      return null;
    },
    null
  );

  async function handleArchive() {
    const who = `${memberCount} ${plural(memberCount, customer, customerPlural)}`;
    const ok = await confirm({
      title: "¿Archivar este grupo?",
      message:
        `Se archivará el grupo «${name}». ` +
        (memberCount > 0
          ? `${plural(memberCount, "Su", "Sus")} ${who} ${plural(memberCount, "quedará", "quedarán")} sin grupo y ${plural(memberCount, "dejará", "dejarán")} de ver los avisos. `
          : "") +
        "Los avisos se conservan como historial, pero ya no podrás publicar en él. " +
        "Esta acción no se puede deshacer.",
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
            aria-describedby={`${uid}-count${error ? ` ${uid}-error` : ""}`}
            className={FIELD}
          />
          <CharCounter id={`${uid}-count`} value={draft} max={GROUP_NAME_MAX} />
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
        Renombrar
      </button>
      <button type="button" onClick={handleArchive} disabled={archiving} className={BTN_DANGER}>
        <IconArchive className="h-4 w-4" />
        {archiving ? "Archivando…" : "Archivar grupo"}
      </button>
    </div>
  );
}
