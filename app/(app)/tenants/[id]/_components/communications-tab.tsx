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
    <div className="space-y-6">
      {/* When there is nothing here the empty state below already says so and
          carries the action. Rendering this row too printed "Sin
          comunicaciones registradas" directly above "Sin comunicaciones", with
          two competing buttons — on a phone that read as a broken screen. */}
      {(communications.length > 0 || showForm) && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {communications.length} comunicación
            {communications.length !== 1 ? "es" : ""}
          </p>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="flex-shrink-0 text-sm rounded-lg bg-primary text-primary-foreground px-4 py-2.5 font-semibold hover:opacity-90 transition-opacity"
          >
            {showForm ? "Cancelar" : "+ Registrar"}
          </button>
        </div>
      )}

      {showForm && (
        <AddCommunicationForm tenantId={tenantId} onSuccess={() => setShowForm(false)} />
      )}

      {communications.length === 0 && !showForm ? (
        <div className="text-center py-12 text-muted-foreground">
          <IconChat className="h-8 w-8 mx-auto mb-3" />
          <p className="font-medium text-foreground">Aún no hay comunicaciones registradas</p>
          <p className="text-sm mt-1">
            Anota aquí llamadas, mensajes y visitas para tener a la mano qué se acordó y cuándo.
            Solo tú las ves.
          </p>
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="mt-5 inline-flex items-center justify-center rounded-lg bg-primary text-primary-foreground px-5 py-3 text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Registrar comunicación
          </button>
        </div>
      ) : (
        <div className="space-y-2">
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
      className={`app-card p-4 flex items-start justify-between gap-4 ${pending ? "opacity-50" : ""}`}
    >
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium text-foreground">
            {TYPE_LABELS[communication.type] ?? communication.type}
          </span>
          <span className="text-xs text-muted-foreground">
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
                className="text-xs text-primary underline"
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
        className="text-muted-foreground hover:text-destructive transition-colors flex-shrink-0 text-lg leading-none"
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
      className="bg-muted border border-card-border rounded-xl p-5 space-y-4"
    >
      {state?.error && (
        <div className="rounded-lg border alert-error px-4 py-2 text-sm">{state.error}</div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">Tipo</label>
          <select
            name="type"
            required
            defaultValue="whatsapp"
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          >
            {Object.entries(TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">Fecha</label>
          <input
            name="occurredAt"
            type="date"
            defaultValue={new Date().toISOString().slice(0, 10)}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label className="text-sm font-medium text-foreground">Resumen</label>
          <textarea
            name="summary"
            rows={3}
            required
            placeholder="¿Qué se acordó o discutió?"
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label className="text-sm font-medium text-foreground">
            Adjunto <span className="text-muted-foreground font-normal">(opcional)</span>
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
        className="rounded-lg bg-primary text-white px-6 py-2 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
      >
        {pending ? "Guardando…" : "Guardar"}
      </button>
    </form>
  );
}
