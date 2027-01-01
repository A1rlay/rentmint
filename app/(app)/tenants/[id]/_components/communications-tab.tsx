"use client";

import { useActionState, useState, useTransition } from "react";
import { createCommunication, deleteCommunication } from "../communications/actions";
import { IconChat } from "@/app/_components/icons";
import { formatES } from "@/lib/dates";
import { useToast } from "@/lib/toast";
import { useConfirm } from "@/lib/confirm";
import { useDocumentViewer, DocumentViewerModal } from "@/app/_components/document-viewer";
import type { CommunicationLog, Document } from "@/lib/db";

const TYPE_LABELS: Record<string, string> = {
  call: "Llamada",
  sms: "SMS",
  whatsapp: "WhatsApp",
  email: "Correo",
  visit: "Visita",
  other: "Otro",
};

/**
 * Attachment metadata only — see the note on LeaseDocument. The DAL row these
 * are derived from carries the whole file in `content`, and it must not cross
 * the server/client boundary.
 */
export type CommunicationAttachment = Pick<Document, "id" | "filename" | "mimeType">;

type Props = {
  tenantId: string;
  communications: CommunicationLog[];
  documentsByCommunication: Record<string, CommunicationAttachment[]>;
};

export default function CommunicationsTab({
  tenantId,
  communications,
  documentsByCommunication,
}: Props) {
  const [showForm, setShowForm] = useState(false);
  const viewer = useDocumentViewer();

  return (
    <div className="grid gap-6">
      {/* When there is nothing here the empty state below already says so and
          carries the action. Rendering this row too printed "Sin
          comunicaciones registradas" directly above "Sin comunicaciones", with
          two competing buttons — on a phone that read as a broken screen. */}
      {(communications.length > 0 || showForm) && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm rm-muted">
            {communications.length} comunicación
            {communications.length !== 1 ? "es" : ""}
          </p>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="rm-btn rm-btn--primary flex-shrink-0"
          >
            {showForm ? "Cancelar" : "+ Registrar"}
          </button>
        </div>
      )}

      {showForm && (
        <AddCommunicationForm tenantId={tenantId} onSuccess={() => setShowForm(false)} />
      )}

      {communications.length === 0 && !showForm ? (
        <div className="rm-empty rm-muted">
          <IconChat className="h-8 w-8" />
          <p className="rm-h2 text-foreground">Aún no hay comunicaciones registradas</p>
          <p className="text-sm">
            Anota aquí llamadas, mensajes y visitas para tener a la mano qué se acordó y cuándo.
            Solo tú las ves.
          </p>
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="rm-btn rm-btn--primary justify-self-start"
          >
            Registrar comunicación
          </button>
        </div>
      ) : (
        <div className="rm-panel rm-panel--pad">
          {communications.map((c) => (
            <CommunicationRow
              key={c.id}
              tenantId={tenantId}
              communication={c}
              attachments={documentsByCommunication[c.id] ?? []}
              onView={viewer.open}
            />
          ))}
        </div>
      )}

      <DocumentViewerModal doc={viewer.doc} onClose={viewer.close} />
    </div>
  );
}

function CommunicationRow({
  tenantId,
  communication,
  attachments,
  onView,
}: {
  tenantId: string;
  communication: CommunicationLog;
  attachments: CommunicationAttachment[];
  onView: (doc: { url: string; mimeType: string; filename: string }) => void;
}) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const { confirm } = useConfirm();

  async function handleDelete() {
    const ok = await confirm({
      title: "¿Eliminar este registro?",
      message: "Se borra de este historial. No se puede recuperar.",
      confirmLabel: "Eliminar registro",
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await deleteCommunication(tenantId, communication.id);
      toast(result.error ?? "Registro eliminado", result.error ? "error" : "info");
    });
  }

  return (
    <div
      className={`rm-note ${pending ? "opacity-50" : ""}`}
    >
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium text-foreground">
            {TYPE_LABELS[communication.type] ?? communication.type}
          </span>
          <span className="rm-small rm-muted">
            {formatES(new Date(communication.occurredAt), "d MMM yyyy")}
          </span>
        </div>
        <p className="text-sm text-foreground">{communication.summary}</p>
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {attachments.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => onView({ url: `/api/documents/${a.id}`, mimeType: a.mimeType, filename: a.filename })}
                className="rm-link rm-small"
              >
                {a.filename}
              </button>
            ))}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={handleDelete}
        className="rm-btn rm-btn--quiet rm-btn--icon rm-ink-danger text-lg leading-none"
        title="Eliminar registro"
        aria-label="Eliminar registro"
      >
        ×
      </button>
    </div>
  );
}

function AddCommunicationForm({
  tenantId,
  onSuccess,
}: {
  tenantId: string;
  onSuccess: () => void;
}) {
  const { toast } = useToast();
  const boundAction = createCommunication.bind(null, tenantId);
  const [state, formAction, pending] = useActionState(
    async (prev: unknown, fd: FormData) => {
      const result = await boundAction(prev, fd);
      if (!result.error) {
        toast("Comunicación registrada");
        onSuccess();
      }
      return result;
    },
    {}
  );

  return (
    <form
      action={formAction}
      className="rm-panel rm-panel--pad grid gap-4"
    >
      {state?.error && (
        <div className="rm-error">{state.error}</div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rm-field">
          <label>Tipo</label>
          <select
            name="type"
            required
            defaultValue="whatsapp"
            className="rm-input rm-select"
          >
            {Object.entries(TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div className="rm-field">
          <label>Fecha</label>
          <input
            name="occurredAt"
            type="date"
            defaultValue={new Date().toISOString().slice(0, 10)}
            className="rm-input"
          />
        </div>
        <div className="sm:col-span-2 rm-field">
          <label>Resumen</label>
          <textarea
            name="summary"
            rows={3}
            required
            placeholder="¿Qué se acordó o discutió?"
            className="rm-input py-3"
          />
        </div>
        <div className="sm:col-span-2 rm-field">
          <label>
            Adjunto <span className="rm-muted font-normal">(opcional)</span>
          </label>
          <input
            name="attachment"
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            className="w-full text-sm"
          />
        </div>
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rm-btn rm-btn--primary justify-self-start"
      >
        {pending ? "Guardando…" : "Guardar"}
      </button>
    </form>
  );
}
