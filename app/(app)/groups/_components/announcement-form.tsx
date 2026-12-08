"use client";

import { useActionState, useId, useRef, useState } from "react";
import { createAnnouncement, updateAnnouncement } from "@/app/(app)/groups/actions";
import { ANNOUNCEMENT_BODY_MAX, ANNOUNCEMENT_TITLE_MAX, GROUP_ERRORS } from "@/lib/groups";
import { useToast } from "@/lib/toast";
import { settle } from "./run-action";
import { CharCounter, FormError } from "./form-bits";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD, LABEL, OPTIONAL } from "./ui";

type Props =
  | { kind: "create"; groupId: string }
  | {
      kind: "edit";
      announcementId: string;
      initialTitle: string | null;
      initialBody: string;
      onClose: () => void;
    };

const TITLE_ERRORS: readonly string[] = [GROUP_ERRORS.titleTooLong];
const BODY_ERRORS: readonly string[] = [GROUP_ERRORS.bodyRequired, GROUP_ERRORS.bodyTooLong];

/**
 * Compose a new announcement, or edit one. Same fields, same limits, same
 * error handling — so there is one form rather than two that drift.
 *
 * Every field is controlled. React resets an uncontrolled form once its
 * action has run, and here that would throw away a long announcement the
 * moment the server refused it; state survives the reset, so the text stays.
 */
export default function AnnouncementForm(props: Props) {
  const { toast } = useToast();
  const uid = useId();
  const editing = props.kind === "edit";

  const [title, setTitle] = useState(editing ? (props.initialTitle ?? "") : "");
  const [body, setBody] = useState(editing ? props.initialBody : "");
  const [pinned, setPinned] = useState(false);

  // Idempotency key for "Publicar": one uuid per draft, sent as `draftId` and
  // used by the server as the announcement's id. Submitting the same draft
  // again — a double click, a retry after "No se pudo guardar" when the post
  // had in fact gone through — then publishes nothing twice.
  //
  // Created in the submit path, not during render and not in an effect, so
  // the server-rendered markup never contains it (nothing to mismatch on
  // hydration). Dropped after a successful post, and whenever the draft is
  // edited: changed text is a different draft, and replaying the old id
  // would have the server answer "already published" and discard the edit.
  const draftId = useRef<string | null>(null);
  const edited = () => {
    draftId.current = null;
  };

  const [error, formAction, pending] = useActionState(
    async (_prev: string | null, formData: FormData) => {
      if (props.kind === "edit") {
        const result = await settle(() => updateAnnouncement(props.announcementId, null, formData));
        if (!result.ok) return result.error;
        toast("Aviso actualizado");
        props.onClose();
        return null;
      }
      draftId.current ??= globalThis.crypto?.randomUUID?.() ?? null;
      // Without an id (very old browser, insecure origin) the server
      // generates one; the post still works, only the replay protection is lost.
      if (draftId.current) formData.set("draftId", draftId.current);
      const result = await settle(() => createAnnouncement(props.groupId, null, formData));
      if (!result.ok) return result.error;
      draftId.current = null;
      toast("Aviso publicado");
      setTitle("");
      setBody("");
      setPinned(false);
      return null;
    },
    null
  );

  const titleInvalid = error !== null && TITLE_ERRORS.includes(error);
  const bodyInvalid = error !== null && BODY_ERRORS.includes(error);

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-1">
        <label htmlFor={`${uid}-title`} className={LABEL}>
          Título <span className={OPTIONAL}>(opcional)</span>
        </label>
        <input
          id={`${uid}-title`}
          name="title"
          type="text"
          maxLength={ANNOUNCEMENT_TITLE_MAX}
          autoComplete="off"
          value={title}
          onChange={(e) => {
            edited();
            setTitle(e.target.value);
          }}
          aria-invalid={titleInvalid ? true : undefined}
          aria-describedby={`${uid}-title-count${titleInvalid ? ` ${uid}-error` : ""}`}
          placeholder="Corte de agua el sábado"
          className={FIELD}
        />
        <CharCounter id={`${uid}-title-count`} value={title} max={ANNOUNCEMENT_TITLE_MAX} />
      </div>

      <div className="space-y-1">
        <label htmlFor={`${uid}-body`} className={LABEL}>
          Aviso
        </label>
        <textarea
          id={`${uid}-body`}
          name="body"
          required
          rows={editing ? 6 : 4}
          autoFocus={editing}
          maxLength={ANNOUNCEMENT_BODY_MAX}
          value={body}
          onChange={(e) => {
            edited();
            setBody(e.target.value);
          }}
          aria-invalid={bodyInvalid ? true : undefined}
          aria-describedby={`${uid}-body-hint ${uid}-body-count${bodyInvalid ? ` ${uid}-error` : ""}`}
          placeholder="Escribe aquí lo que quieres avisar…"
          className={`${FIELD} resize-y`}
        />
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <p id={`${uid}-body-hint`} className="text-xs text-muted-foreground">
            Solo texto. Los saltos de línea se respetan.
          </p>
          <CharCounter id={`${uid}-body-count`} value={body} max={ANNOUNCEMENT_BODY_MAX} />
        </div>
      </div>

      {!editing && (
        <label className="flex items-center gap-2.5 min-h-11 text-sm text-foreground">
          <input
            type="checkbox"
            name="pinned"
            checked={pinned}
            onChange={(e) => {
              edited();
              setPinned(e.target.checked);
            }}
            className="h-5 w-5 accent-[var(--brand-solid)]"
          />
          <span>
            Fijar arriba del tablero
            <span className="block text-xs text-muted-foreground">
              Los avisos fijados se muestran antes que los demás.
            </span>
          </span>
        </label>
      )}

      <FormError id={`${uid}-error`} message={error} />

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={BTN_PRIMARY}>
          {pending
            ? editing
              ? "Guardando…"
              : "Publicando…"
            : editing
              ? "Guardar cambios"
              : "Publicar aviso"}
        </button>
        {editing && (
          <button type="button" onClick={props.onClose} disabled={pending} className={BTN_SECONDARY}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
