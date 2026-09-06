"use client";

import { useActionState, useState, useTransition } from "react";
import {
  saveLease,
  renewLease,
  terminateLease,
  uploadLeaseDocument,
  deleteLeaseDocument,
} from "../lease/actions";
import { formatMXN, formatES, parseISO } from "@/lib/dates";
import { useToast } from "@/lib/toast";
import { useConfirm } from "@/lib/confirm";
import { useDocumentViewer, DocumentViewerModal } from "@/app/_components/document-viewer";
import type { ViewableDocument } from "@/app/_components/document-viewer";
import type { Lease, Document } from "@/lib/db";

const CATEGORY_LABELS: Record<string, string> = {
  lease: "Contrato firmado",
  amendment: "Enmienda",
  inventory: "Inventario",
  move_in_inspection: "Inspección de entrada",
  move_out_inspection: "Inspección de salida",
};

const STATUS_LABELS: Record<string, string> = {
  active: "Vigente",
  expired: "Vencido",
  terminated: "Terminado",
  renewed: "Renovado",
};

const STATUS_BADGE: Record<string, string> = {
  active: "badge-paid",
  expired: "badge-warning",
  terminated: "badge-overdue",
  renewed: "badge-warning",
};

type Props = {
  tenantId: string;
  leases: Lease[]; // ordered by startDate desc; leases[0] is the current one
  documents: Document[]; // all lease-related documents for this tenant
};

export default function LeaseTab({ tenantId, leases, documents }: Props) {
  const current = leases[0] ?? null;
  const history = leases.slice(1);
  const [editing, setEditing] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const viewer = useDocumentViewer();

  if (!current) {
    return (
      <div className="space-y-6">
        {editing ? (
          <LeaseForm tenantId={tenantId} lease={null} onDone={() => setEditing(false)} />
        ) : (
          <div className="text-center py-12 text-muted-foreground">
            <p className="text-3xl mb-3">📄</p>
            <p className="font-medium">Sin contrato registrado</p>
            <p className="text-sm mt-1 mb-4">Registra las fechas, renta y depósito del contrato</p>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="rounded-lg bg-primary text-white px-4 py-2 text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              + Crear contrato
            </button>
          </div>
        )}

        {/* Documents can be attached even before the structured lease
            terms exist — e.g. upload the signed PDF right away. */}
        <div className="space-y-3">
          <h3 className="font-semibold text-foreground">Documentos</h3>
          <LeaseDocuments tenantId={tenantId} leaseId={null} documents={documents} onView={viewer.open} />
        </div>

        <DocumentViewerModal doc={viewer.doc} onClose={viewer.close} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-card border border-card-border rounded-xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-foreground">Contrato actual</h3>
            <span className={`text-xs px-2 py-0.5 rounded-full border ${STATUS_BADGE[current.status] ?? "badge-warning"}`}>
              {STATUS_LABELS[current.status] ?? current.status}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="text-sm border border-card-border rounded-lg px-3 py-1.5 text-foreground hover:bg-muted transition-colors"
            >
              {editing ? "Cancelar" : "Editar"}
            </button>
            {current.status === "active" && (
              <>
                <button
                  type="button"
                  onClick={() => setRenewing((v) => !v)}
                  className="text-sm border border-card-border rounded-lg px-3 py-1.5 text-foreground hover:bg-muted transition-colors"
                >
                  Renovar
                </button>
                <TerminateButton tenantId={tenantId} leaseId={current.id} />
              </>
            )}
          </div>
        </div>

        {editing ? (
          <LeaseForm tenantId={tenantId} lease={current} onDone={() => setEditing(false)} />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Stat label="Inicio" value={formatES(parseISO(current.startDate), "d MMM yyyy")} />
            <Stat
              label="Fin"
              value={current.endDate ? formatES(parseISO(current.endDate), "d MMM yyyy") : "Indefinido"}
            />
            <Stat label="Renta mensual" value={formatMXN(current.monthlyRentCentavos)} />
            <Stat
              label="Depósito"
              value={current.depositCentavos != null ? formatMXN(current.depositCentavos) : "—"}
            />
          </div>
        )}

        {current.notes && !editing && (
          <p className="text-sm text-muted-foreground border-t border-card-border pt-3">{current.notes}</p>
        )}

        {renewing && (
          <div className="border-t border-card-border pt-4">
            <RenewForm tenantId={tenantId} lease={current} onDone={() => setRenewing(false)} />
          </div>
        )}
      </div>

      {/* Documents */}
      <div className="space-y-3">
        <h3 className="font-semibold text-foreground">Documentos</h3>
        <LeaseDocuments tenantId={tenantId} leaseId={current.id} documents={documents} onView={viewer.open} />
      </div>

      {/* Renewal history */}
      {history.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-semibold text-foreground">Historial de contratos</h3>
          <div className="space-y-2">
            {history.map((l) => (
              <div
                key={l.id}
                className="bg-card border border-card-border rounded-xl p-4 flex items-center justify-between gap-4 flex-wrap"
              >
                <div className="text-sm">
                  <span className="font-medium text-foreground">
                    {formatES(parseISO(l.startDate), "d MMM yyyy")} –{" "}
                    {l.endDate ? formatES(parseISO(l.endDate), "d MMM yyyy") : "Indefinido"}
                  </span>
                  <span className="text-muted-foreground ml-2">{formatMXN(l.monthlyRentCentavos)}/mes</span>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full border ${STATUS_BADGE[l.status] ?? "badge-warning"}`}>
                  {STATUS_LABELS[l.status] ?? l.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <DocumentViewerModal doc={viewer.doc} onClose={viewer.close} />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}

function LeaseForm({
  tenantId,
  lease,
  onDone,
}: {
  tenantId: string;
  lease: Lease | null;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const boundAction = saveLease.bind(null, tenantId, lease?.id ?? null);
  const [state, formAction, pending] = useActionState(
    async (prev: unknown, fd: FormData) => {
      const result = await boundAction(prev, fd);
      if (!result.error) {
        toast(lease ? "Contrato actualizado" : "Contrato creado");
        onDone();
      }
      return result;
    },
    {}
  );

  return (
    <form action={formAction} className="space-y-4 border-t border-card-border pt-4">
      {state?.error && (
        <div className="rounded-lg border alert-error px-4 py-2 text-sm">{state.error}</div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">Fecha de inicio</label>
          <input
            name="startDate"
            type="date"
            required
            defaultValue={lease?.startDate ?? ""}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">
            Fecha de fin <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <input
            name="endDate"
            type="date"
            defaultValue={lease?.endDate ?? ""}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">Renta mensual (MXN)</label>
          <input
            name="monthlyRentPesos"
            type="number"
            step="0.01"
            min="0"
            required
            defaultValue={lease ? (lease.monthlyRentCentavos / 100).toFixed(2) : ""}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">
            Depósito (MXN) <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <input
            name="depositPesos"
            type="number"
            step="0.01"
            min="0"
            defaultValue={lease?.depositCentavos != null ? (lease.depositCentavos / 100).toFixed(2) : ""}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label className="text-sm font-medium text-foreground">
            Notas <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <textarea
            name="notes"
            rows={2}
            defaultValue={lease?.notes ?? ""}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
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

function RenewForm({
  tenantId,
  lease,
  onDone,
}: {
  tenantId: string;
  lease: Lease;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const boundAction = renewLease.bind(null, tenantId, lease.id);
  const [state, formAction, pending] = useActionState(
    async (prev: unknown, fd: FormData) => {
      const result = await boundAction(prev, fd);
      if (!result.error) {
        toast("Contrato renovado");
        onDone();
      }
      return result;
    },
    {}
  );

  return (
    <form action={formAction} className="space-y-4">
      <p className="text-sm text-muted-foreground">
        El contrato actual se marcará como renovado y se creará uno nuevo.
      </p>
      {state?.error && (
        <div className="rounded-lg border alert-error px-4 py-2 text-sm">{state.error}</div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">Nueva fecha de inicio</label>
          <input
            name="startDate"
            type="date"
            required
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">
            Fecha de fin <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <input
            name="endDate"
            type="date"
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">Nueva renta mensual (MXN)</label>
          <input
            name="monthlyRentPesos"
            type="number"
            step="0.01"
            min="0"
            required
            defaultValue={(lease.monthlyRentCentavos / 100).toFixed(2)}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">
            Depósito (MXN) <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <input
            name="depositPesos"
            type="number"
            step="0.01"
            min="0"
            defaultValue={lease.depositCentavos != null ? (lease.depositCentavos / 100).toFixed(2) : ""}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-primary text-white px-6 py-2 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
      >
        {pending ? "Guardando…" : "Confirmar renovación"}
      </button>
    </form>
  );
}

function TerminateButton({ tenantId, leaseId }: { tenantId: string; leaseId: string }) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const { confirm } = useConfirm();

  async function handleClick() {
    const ok = await confirm({
      message: "¿Terminar este contrato? Esta acción no se puede deshacer.",
      confirmLabel: "Terminar",
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await terminateLease(tenantId, leaseId);
      toast(result.error ?? "Contrato terminado", result.error ? "error" : "info");
    });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      className="text-sm border border-card-border rounded-lg px-3 py-1.5 text-destructive hover:bg-muted transition-colors disabled:opacity-50"
    >
      Terminar
    </button>
  );
}

function LeaseDocuments({
  tenantId,
  leaseId,
  documents,
  onView,
}: {
  tenantId: string;
  leaseId: string | null;
  documents: Document[];
  onView: (doc: ViewableDocument) => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [pending, startTransition] = useTransition();

  async function handleDelete(documentId: string) {
    const ok = await confirm({
      message: "¿Eliminar este documento? Esta acción no se puede deshacer.",
      confirmLabel: "Eliminar",
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await deleteLeaseDocument(tenantId, documentId);
      toast(result.error ?? "Documento eliminado", result.error ? "error" : "info");
    });
  }

  return (
    <div className="space-y-3">
      {documents.length === 0 && !showForm && (
        <p className="text-sm text-muted-foreground">Sin documentos adjuntos</p>
      )}
      {documents.map((d) => (
        <div
          key={d.id}
          className={`bg-card border border-card-border rounded-xl p-3 flex items-center justify-between gap-3 ${pending ? "opacity-50" : ""}`}
        >
          <button
            type="button"
            onClick={() => onView({ url: `/api/documents/${d.id}`, mimeType: d.mimeType, filename: d.filename })}
            className="text-sm text-left text-foreground hover:text-primary transition-colors truncate"
          >
            <span className="font-medium">{CATEGORY_LABELS[d.category] ?? d.category}</span>
            <span className="text-muted-foreground ml-2">{d.filename}</span>
          </button>
          <button
            type="button"
            onClick={() => handleDelete(d.id)}
            className="text-muted-foreground hover:text-destructive transition-colors flex-shrink-0 text-lg leading-none"
            title="Eliminar documento"
            aria-label="Eliminar documento"
          >
            ×
          </button>
        </div>
      ))}

      {showForm ? (
        <UploadDocumentForm
          tenantId={tenantId}
          leaseId={leaseId}
          onDone={() => setShowForm(false)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setShowForm(true)}
          className="text-sm rounded-lg border border-card-border px-4 py-2 text-foreground hover:bg-muted transition-colors"
        >
          + Subir documento
        </button>
      )}
    </div>
  );
}

function UploadDocumentForm({
  tenantId,
  leaseId,
  onDone,
}: {
  tenantId: string;
  leaseId: string | null;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const boundAction = uploadLeaseDocument.bind(null, tenantId, leaseId);
  const [state, formAction, pending] = useActionState(
    async (prev: unknown, fd: FormData) => {
      const result = await boundAction(prev, fd);
      if (!result.error) {
        toast("Documento subido");
        onDone();
      }
      return result;
    },
    {}
  );

  return (
    <form action={formAction} className="bg-muted border border-card-border rounded-xl p-4 space-y-3">
      {state?.error && (
        <div className="rounded-lg border alert-error px-4 py-2 text-sm">{state.error}</div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">Categoría</label>
          <select
            name="category"
            required
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          >
            {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">Archivo</label>
          <input
            name="file"
            type="file"
            required
            accept="application/pdf,image/jpeg,image/png,image/webp"
            className="w-full text-sm"
          />
        </div>
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-primary text-white px-4 py-2 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
      >
        {pending ? "Subiendo…" : "Subir"}
      </button>
    </form>
  );
}
