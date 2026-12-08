"use client";

import { useActionState, useId, useState, useTransition } from "react";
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
import {
  IconClose,
  IconDocument,
  IconImage,
  IconSignedDocument,
  IconUpload,
} from "@/app/_components/icons";
import type { Lease, Document } from "@/lib/db";

/**
 * The Contrato tab.
 *
 * RentMind does not author contracts. The contract is signed on paper or as a
 * PDF somewhere else entirely; what this app holds is (a) the signed file and
 * (b) the terms — dates, rent, deposit — because the payment schedule needs
 * them as data. The screen used to say the opposite: a big "+ Crear contrato"
 * primary with "Subir documento" as a small secondary underneath, which told
 * the operator the app produces the document. It does not, and an operator who
 * believed it would never attach the real one.
 *
 * So the file comes first and the terms support it. Nothing here uses the verb
 * "crear" for a contract.
 */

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

const FIELD =
  "w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm";
const LABEL = "text-sm font-medium text-foreground";

/**
 * Only the columns this tab renders.
 *
 * `documents.forTenant` does a bare `SELECT *`, so every row carries the
 * file's bytes in `content`. Handing those rows straight to this client
 * component serialised every attached PDF — up to 15 MB each — into the RSC
 * payload of the customer page, and React warned about it (`Only plain
 * objects can be passed to Client Components`). The bytes are fetched by
 * `/api/documents/[id]` when someone actually opens a file.
 */
export type LeaseDocument = Pick<
  Document,
  "id" | "category" | "filename" | "mimeType"
>;

type Props = {
  tenantId: string;
  leases: Lease[]; // ordered by startDate desc; leases[0] is the current one
  documents: LeaseDocument[]; // lease-related attachments, metadata only
};

export default function LeaseTab({ tenantId, leases, documents }: Props) {
  const current = leases[0] ?? null;
  const history = leases.slice(1);
  const viewer = useDocumentViewer();

  // Nothing at all yet: one invitation, and it invites an upload.
  if (!current && documents.length === 0) {
    return (
      <div className="space-y-6">
        <FirstContractPrompt tenantId={tenantId} />
        <DocumentViewerModal doc={viewer.doc} onClose={viewer.close} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1 — the document. This is the thing that legally exists. */}
      <DocumentsSection
        tenantId={tenantId}
        leaseId={current?.id ?? null}
        documents={documents}
        onView={viewer.open}
      />

      {/* 2 — the terms. Supporting data, because the schedule needs numbers. */}
      <TermsSection tenantId={tenantId} lease={current} />

      {history.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-semibold text-foreground">Periodos anteriores</h3>
          <div className="space-y-2">
            {history.map((l) => (
              <div
                key={l.id}
                className="app-card p-4 flex items-center justify-between gap-4 flex-wrap"
              >
                <div className="text-sm">
                  <span className="font-medium text-foreground tnum">
                    {formatES(parseISO(l.startDate), "d MMM yyyy")} –{" "}
                    {l.endDate ? formatES(parseISO(l.endDate), "d MMM yyyy") : "Indefinido"}
                  </span>
                  <span className="text-muted-foreground ml-2 tnum">
                    {formatMXN(l.monthlyRentCentavos)}/mes
                  </span>
                </div>
                <span
                  className={`text-xs px-2 py-0.5 rounded-full border ${
                    STATUS_BADGE[l.status] ?? "badge-warning"
                  }`}
                >
                  {STATUS_LABELS[l.status] ?? l.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <DocumentViewerModal doc={viewer.doc} onClose={viewer.close} />
    </div>
  );
}

/* ── Cold start ──────────────────────────────────────────────────────────── */

/**
 * The empty state. Its job is to say what this tab is for, and the answer is
 * "put the signed contract here" — so that is the filled button. Recording the
 * terms is offered as the second path, not as the headline.
 */
function FirstContractPrompt({ tenantId }: { tenantId: string }) {
  const [mode, setMode] = useState<"idle" | "upload" | "terms">("idle");

  if (mode === "upload") {
    return (
      <section className="app-card p-5 space-y-4">
        <div className="space-y-1">
          <h3 className="font-semibold text-foreground">Adjuntar contrato firmado</h3>
          <p className="text-sm text-muted-foreground">
            El PDF o la foto del documento que ya firmaron.
          </p>
        </div>
        <UploadDocumentForm
          tenantId={tenantId}
          leaseId={null}
          onDone={() => setMode("idle")}
          onCancel={() => setMode("idle")}
        />
      </section>
    );
  }

  if (mode === "terms") {
    return (
      <section className="app-card p-5 space-y-4">
        <div className="space-y-1">
          <h3 className="font-semibold text-foreground">Términos del contrato</h3>
          <p className="text-sm text-muted-foreground">
            Fechas, renta y depósito tal como quedaron en el documento firmado.
          </p>
        </div>
        <LeaseForm tenantId={tenantId} lease={null} onDone={() => setMode("idle")} />
      </section>
    );
  }

  return (
    <section className="app-card px-5 py-10 text-center">
      <IconSignedDocument className="h-10 w-10 mx-auto mb-4 text-brand-text" />
      <h3 className="font-semibold text-foreground text-base">
        Guarda aquí el contrato firmado
      </h3>
      <p className="text-sm text-muted-foreground mt-1.5 max-w-sm mx-auto">
        El contrato se firma fuera de RentMind, en papel o en PDF. Adjunta el
        documento para tenerlo a la mano y que aparezca en el expediente.
      </p>
      <div className="mt-6 flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => setMode("upload")}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary text-primary-foreground px-5 py-3 text-sm font-semibold hover:opacity-90 transition-opacity w-full sm:w-auto"
        >
          <IconUpload className="h-[18px] w-[18px]" />
          Adjuntar contrato
        </button>
        <button
          type="button"
          onClick={() => setMode("terms")}
          className="text-sm font-medium text-brand-text hover:underline px-3 py-2"
        >
          O registrar solo los términos
        </button>
      </div>
    </section>
  );
}

/* ── 1. The signed document ──────────────────────────────────────────────── */

function DocumentsSection({
  tenantId,
  leaseId,
  documents,
  onView,
}: {
  tenantId: string;
  leaseId: string | null;
  documents: LeaseDocument[];
  onView: (doc: ViewableDocument) => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [pending, startTransition] = useTransition();

  // A signed lease present at all changes what the section is asking for: the
  // first upload is the point of the tab, later ones are annexes.
  const hasSignedLease = documents.some((d) => d.category === "lease");

  async function handleDelete(documentId: string, filename: string) {
    const ok = await confirm({
      title: "¿Eliminar este documento?",
      message: `Se borra «${filename}» de este registro y de su portal. No se puede recuperar.`,
      confirmLabel: "Eliminar documento",
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await deleteLeaseDocument(tenantId, documentId);
      toast(result.error ?? "Documento eliminado", result.error ? "error" : "info");
    });
  }

  return (
    <section className="app-card p-5 space-y-4">
      <div className="space-y-1">
        <h3 className="font-semibold text-foreground">Contrato firmado y anexos</h3>
        <p className="text-sm text-muted-foreground">
          El documento que firmaron, más inventarios, inspecciones o enmiendas.
        </p>
      </div>

      {documents.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Aún no hay archivos. Los que adjuntes aquí también se ven en su portal.
        </p>
      ) : (
        <ul className="space-y-2">
          {documents.map((d) => (
            <li
              key={d.id}
              className={`flex items-center gap-2 rounded-lg border border-card-border bg-background ${
                pending ? "opacity-50" : ""
              }`}
            >
              <button
                type="button"
                onClick={() =>
                  onView({
                    url: `/api/documents/${d.id}`,
                    mimeType: d.mimeType,
                    filename: d.filename,
                  })
                }
                className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left text-foreground hover:text-brand-text transition-colors"
              >
                <span className="text-muted-foreground flex-shrink-0">
                  {d.mimeType.startsWith("image/") ? (
                    <IconImage className="h-5 w-5" />
                  ) : (
                    <IconDocument className="h-5 w-5" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium truncate">
                    {CATEGORY_LABELS[d.category] ?? d.category}
                  </span>
                  <span className="block text-xs text-muted-foreground truncate">
                    {d.filename}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleDelete(d.id, d.filename)}
                disabled={pending}
                className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-destructive hover:bg-muted transition-colors disabled:opacity-50"
                aria-label={`Eliminar ${d.filename}`}
              >
                <IconClose className="h-[18px] w-[18px]" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {showForm ? (
        <UploadDocumentForm
          tenantId={tenantId}
          leaseId={leaseId}
          onDone={() => setShowForm(false)}
          onCancel={() => setShowForm(false)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setShowForm(true)}
          className={
            hasSignedLease
              ? "inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg border border-card-border px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
              : "inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-primary text-primary-foreground px-5 py-3 text-sm font-semibold hover:opacity-90 transition-opacity"
          }
        >
          <IconUpload className="h-[18px] w-[18px]" />
          {hasSignedLease ? "Adjuntar otro archivo" : "Adjuntar contrato firmado"}
        </button>
      )}
    </section>
  );
}

/* ── 2. The terms ────────────────────────────────────────────────────────── */

function TermsSection({ tenantId, lease }: { tenantId: string; lease: Lease | null }) {
  const [editing, setEditing] = useState(false);
  const [renewing, setRenewing] = useState(false);

  return (
    <section className="app-card p-5 space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-foreground">Términos del contrato</h3>
            {lease && (
              <span
                className={`text-xs px-2 py-0.5 rounded-full border ${
                  STATUS_BADGE[lease.status] ?? "badge-warning"
                }`}
              >
                {STATUS_LABELS[lease.status] ?? lease.status}
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Copiados del documento firmado. RentMind los usa para el plan de cobro.
          </p>
        </div>

        {lease && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="text-sm border border-card-border rounded-lg px-3 py-2 text-foreground hover:bg-muted transition-colors"
            >
              {editing ? "Cancelar" : "Editar"}
            </button>
            {lease.status === "active" && (
              <>
                <button
                  type="button"
                  onClick={() => setRenewing((v) => !v)}
                  className="text-sm border border-card-border rounded-lg px-3 py-2 text-foreground hover:bg-muted transition-colors"
                >
                  {renewing ? "Cancelar" : "Renovar"}
                </button>
                <TerminateButton tenantId={tenantId} leaseId={lease.id} />
              </>
            )}
          </div>
        )}
      </div>

      {!lease ? (
        editing ? (
          <LeaseForm tenantId={tenantId} lease={null} onDone={() => setEditing(false)} />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Sin términos registrados. Sin ellos el plan de cobro sigue usando
              el monto y la fecha del alta.
            </p>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex w-full sm:w-auto items-center justify-center rounded-lg border border-card-border px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              Registrar términos
            </button>
          </div>
        )
      ) : editing ? (
        <LeaseForm tenantId={tenantId} lease={lease} onDone={() => setEditing(false)} />
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Stat label="Inicio" value={formatES(parseISO(lease.startDate), "d MMM yyyy")} />
            <Stat
              label="Fin"
              value={lease.endDate ? formatES(parseISO(lease.endDate), "d MMM yyyy") : "Indefinido"}
            />
            <Stat label="Renta mensual" value={formatMXN(lease.monthlyRentCentavos)} />
            <Stat
              label="Depósito"
              value={lease.depositCentavos != null ? formatMXN(lease.depositCentavos) : "—"}
            />
          </div>
          {lease.notes && (
            <p className="text-sm text-muted-foreground border-t border-card-border pt-3">
              {lease.notes}
            </p>
          )}
        </>
      )}

      {lease && renewing && (
        <div className="border-t border-card-border pt-4">
          <RenewForm tenantId={tenantId} lease={lease} onDone={() => setRenewing(false)} />
        </div>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold text-foreground tnum">{value}</p>
    </div>
  );
}

/* ── Forms ───────────────────────────────────────────────────────────────── */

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
  const uid = useId();
  const boundAction = saveLease.bind(null, tenantId, lease?.id ?? null);
  const [state, formAction, pending] = useActionState(
    async (prev: unknown, fd: FormData) => {
      const result = await boundAction(prev, fd);
      if (!result.error) {
        toast(lease ? "Términos actualizados" : "Términos guardados");
        onDone();
      }
      return result;
    },
    {}
  );

  return (
    <form action={formAction} className="space-y-4 border-t border-card-border pt-4">
      {state?.error && (
        <div className="rounded-lg border alert-error px-4 py-2 text-sm" role="alert">
          {state.error}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1">
          <label htmlFor={`${uid}-start`} className={LABEL}>Fecha de inicio</label>
          <input
            id={`${uid}-start`}
            name="startDate"
            type="date"
            required
            defaultValue={lease?.startDate ?? ""}
            className={FIELD}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${uid}-end`} className={LABEL}>
            Fecha de fin <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <input
            id={`${uid}-end`}
            name="endDate"
            type="date"
            defaultValue={lease?.endDate ?? ""}
            className={FIELD}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${uid}-rent`} className={LABEL}>Renta mensual (MXN)</label>
          <input
            id={`${uid}-rent`}
            name="monthlyRentPesos"
            type="number"
            step="0.01"
            min="0"
            required
            inputMode="decimal"
            defaultValue={lease ? (lease.monthlyRentCentavos / 100).toFixed(2) : ""}
            className={FIELD}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${uid}-deposit`} className={LABEL}>
            Depósito (MXN) <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <input
            id={`${uid}-deposit`}
            name="depositPesos"
            type="number"
            step="0.01"
            min="0"
            inputMode="decimal"
            defaultValue={
              lease?.depositCentavos != null ? (lease.depositCentavos / 100).toFixed(2) : ""
            }
            className={FIELD}
          />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label htmlFor={`${uid}-notes`} className={LABEL}>
            Notas <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <textarea
            id={`${uid}-notes`}
            name="notes"
            rows={2}
            defaultValue={lease?.notes ?? ""}
            className={FIELD}
          />
        </div>
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-primary text-primary-foreground px-6 py-2.5 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {pending ? "Guardando…" : "Guardar términos"}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="rounded-lg border border-card-border px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
        >
          Cancelar
        </button>
      </div>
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
  const uid = useId();
  const boundAction = renewLease.bind(null, tenantId, lease.id);
  const [state, formAction, pending] = useActionState(
    async (prev: unknown, fd: FormData) => {
      const result = await boundAction(prev, fd);
      if (!result.error) {
        toast("Renovación registrada");
        onDone();
      }
      return result;
    },
    {}
  );

  return (
    <form action={formAction} className="space-y-4">
      <p className="text-sm text-muted-foreground">
        El periodo actual queda marcado como renovado y se registran los términos
        del nuevo. Cuando firmen la renovación, adjunta también ese documento.
      </p>
      {state?.error && (
        <div className="rounded-lg border alert-error px-4 py-2 text-sm" role="alert">
          {state.error}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1">
          <label htmlFor={`${uid}-start`} className={LABEL}>Nueva fecha de inicio</label>
          <input id={`${uid}-start`} name="startDate" type="date" required className={FIELD} />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${uid}-end`} className={LABEL}>
            Fecha de fin <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <input id={`${uid}-end`} name="endDate" type="date" className={FIELD} />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${uid}-rent`} className={LABEL}>Nueva renta mensual (MXN)</label>
          <input
            id={`${uid}-rent`}
            name="monthlyRentPesos"
            type="number"
            step="0.01"
            min="0"
            required
            inputMode="decimal"
            defaultValue={(lease.monthlyRentCentavos / 100).toFixed(2)}
            className={FIELD}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${uid}-deposit`} className={LABEL}>
            Depósito (MXN) <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <input
            id={`${uid}-deposit`}
            name="depositPesos"
            type="number"
            step="0.01"
            min="0"
            inputMode="decimal"
            defaultValue={
              lease.depositCentavos != null ? (lease.depositCentavos / 100).toFixed(2) : ""
            }
            className={FIELD}
          />
        </div>
      </div>
      <button
        type="submit"
        disabled={pending}
        className="w-full sm:w-auto rounded-lg bg-primary text-primary-foreground px-6 py-2.5 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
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
      title: "¿Marcar este contrato como terminado?",
      message:
        "Quedará como terminado en su historial y en su portal. No se puede volver a dejar vigente; para seguir, tendrías que registrar un contrato nuevo.",
      confirmLabel: "Marcar como terminado",
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await terminateLease(tenantId, leaseId);
      toast(result.error ?? "Contrato marcado como terminado", result.error ? "error" : "info");
    });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      className="text-sm border border-card-border rounded-lg px-3 py-2 text-destructive hover:bg-muted transition-colors disabled:opacity-50"
    >
      Terminar
    </button>
  );
}

function UploadDocumentForm({
  tenantId,
  leaseId,
  onDone,
  onCancel,
}: {
  tenantId: string;
  leaseId: string | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { toast } = useToast();
  const uid = useId();
  const boundAction = uploadLeaseDocument.bind(null, tenantId, leaseId);
  const [state, formAction, pending] = useActionState(
    async (prev: unknown, fd: FormData) => {
      const result = await boundAction(prev, fd);
      if (!result.error) {
        toast("Documento adjuntado");
        onDone();
      }
      return result;
    },
    {}
  );

  return (
    <form
      action={formAction}
      className="bg-muted border border-card-border rounded-xl p-4 space-y-3"
    >
      {state?.error && (
        <div className="rounded-lg border alert-error px-4 py-2 text-sm" role="alert">
          {state.error}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label htmlFor={`${uid}-category`} className={LABEL}>Tipo de documento</label>
          <select id={`${uid}-category`} name="category" required className={FIELD}>
            {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`${uid}-file`} className={LABEL}>Archivo</label>
          <input
            id={`${uid}-file`}
            name="file"
            type="file"
            required
            accept="application/pdf,image/jpeg,image/png,image/webp"
            aria-describedby={`${uid}-file-hint`}
            className="w-full text-sm"
          />
          <p id={`${uid}-file-hint`} className="text-xs text-muted-foreground">
            PDF o foto (JPG, PNG, WebP). Máximo 15 MB.
          </p>
        </div>
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-primary text-primary-foreground px-5 py-2.5 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {pending ? "Subiendo…" : "Adjuntar"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-card-border bg-card px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
