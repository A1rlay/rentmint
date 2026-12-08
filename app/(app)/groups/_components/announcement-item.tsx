"use client";

import { useRef, useState, useTransition } from "react";
import { deleteAnnouncement, setAnnouncementPinned } from "@/app/(app)/groups/actions";
import { GROUP_ERRORS } from "@/lib/groups";
import { useConfirm } from "@/lib/confirm";
import { useToast } from "@/lib/toast";
import AnnouncementForm from "./announcement-form";
import { settle } from "./run-action";
import { BTN_QUIET, BTN_QUIET_DANGER } from "./ui";

type Props = {
  id: string;
  /** Id of the heading inside `children`; names the <article>. */
  headingId: string;
  title: string | null;
  body: string;
  pinned: boolean;
  /** Archived group: history only. Deleting is still allowed (contract §3.10). */
  readOnly: boolean;
  /** How many members see this aviso in their portal right now. */
  memberCount: number;
  /** Vertical vocabulary: "inquilino" / "inquilinos", "cliente" / "clientes". */
  customer: string;
  customerPlural: string;
  /** The server-rendered <AnnouncementContent>. */
  children: React.ReactNode;
};

/** Short, human name for an announcement, for button labels and dialogs. */
function nameOf(title: string | null, body: string): string {
  const text = (title ?? body).replace(/\s+/g, " ").trim();
  return text.length > 48 ? `${text.slice(0, 47)}…` : text;
}

/**
 * One row of the owner's board. The content is rendered on the server and
 * arrives as `children`; this component only adds what needs the browser —
 * pin, edit, delete.
 */
export default function AnnouncementItem({
  id,
  headingId,
  title,
  body,
  pinned,
  readOnly,
  memberCount,
  customer,
  customerPlural,
  children,
}: Props) {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const editButton = useRef<HTMLButtonElement>(null);
  const name = nameOf(title, body);

  function closeEditor() {
    setEditing(false);
    requestAnimationFrame(() => editButton.current?.focus());
  }

  function togglePin() {
    startTransition(async () => {
      const result = await settle(() => setAnnouncementPinned(id, !pinned));
      if (!result.ok) toast(result.error, "error");
      else {
        toast(
          pinned
            ? "Aviso desfijado: vuelve a su lugar por fecha."
            : "Aviso fijado: ahora aparece primero.",
          "info"
        );
      }
    });
  }

  async function handleDelete() {
    // Who loses sight of it, counted. In an archived group nobody sees the
    // avisos any more, so the only thing removed is the owner's own record.
    const reach =
      readOnly || memberCount === 0
        ? "Se quitará de este grupo; ahora mismo nadie lo ve en su portal."
        : `Se quitará de este grupo y del portal de ${
            memberCount === 1 ? `su único ${customer}` : `sus ${memberCount} ${customerPlural}`
          }.`;
    const ok = await confirm({
      title: "¿Eliminar este aviso?",
      message: `«${name}». ${reach} Un aviso eliminado no se puede recuperar${
        readOnly ? "." : "; si solo quieres corregirlo, usa Editar."
      }`,
      confirmLabel: "Eliminar aviso",
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await settle(() => deleteAnnouncement(id));
      // "Not found" here means it was already deleted (a second click, or
      // another tab). The owner wanted it gone and it is gone.
      if (result.ok || result.error === GROUP_ERRORS.announcementNotFound) {
        toast("Aviso eliminado. Ya no aparece en ningún portal.", "info");
      } else {
        toast(result.error, "error");
      }
    });
  }

  return (
    <article
      aria-labelledby={headingId}
      aria-busy={pending || undefined}
      className={`app-card p-4 sm:p-5 space-y-3 ${pending ? "opacity-60" : ""}`}
    >
      {/* The content stays mounted (hidden) while editing so the article keeps
          the heading that names it. */}
      <div className={editing ? "sr-only" : "space-y-3"}>{children}</div>

      {editing ? (
        <AnnouncementForm
          kind="edit"
          announcementId={id}
          initialTitle={title}
          initialBody={body}
          onClose={closeEditor}
        />
      ) : (
        <div className="flex flex-wrap gap-1 -mx-2 -mb-1 pt-1 border-t border-card-border">
          {!readOnly && (
            <>
              <button
                type="button"
                onClick={togglePin}
                disabled={pending}
                aria-label={`${pinned ? "Desfijar" : "Fijar"} aviso: ${name}`}
                className={BTN_QUIET}
              >
                {pinned ? "Desfijar" : "Fijar"}
              </button>
              <button
                ref={editButton}
                type="button"
                onClick={() => setEditing(true)}
                disabled={pending}
                aria-label={`Editar aviso: ${name}`}
                className={BTN_QUIET}
              >
                Editar
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleDelete}
            disabled={pending}
            aria-label={`Eliminar aviso: ${name}`}
            className={BTN_QUIET_DANGER}
          >
            Eliminar
          </button>
        </div>
      )}
    </article>
  );
}
