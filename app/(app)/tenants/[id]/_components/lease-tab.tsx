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
  active: "success",
  expired: "warning",
  terminated: "danger",
  renewed: "warning",
};

const FIELD = "rm-input";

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
      <div className="grid gap-6">
        <FirstContractPrompt tenantId={tenantId} />
        <DocumentViewerModal doc={viewer.doc} onClose={viewer.close} />
      </div>
    );
  }

  return (
    <div className="grid gap-6">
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
        <section className="grid gap-2">
          <h3 className="rm-h2">Periodos anteriores</h3>
          <div className="rm-panel rm-panel--pad">
            {history.map((l) => (
              <div
                key={l.id}
                className="rm-note flex-wrap"
              >
                <div className="text-sm">
                  <span className="font-medium text-foreground tnum">
                    {formatES(parseISO(l.startDate), "d MMM yyyy")} –{" "}
                    {l.endDate ? formatES(parseISO(l.endDate), "d MMM yyyy") : "Indefinido"}
                  </span>
                  <span className="rm-muted ml-2 tnum">
                    {formatMXN(l.monthlyRentCentavos)}/mes
                  </span>
                </div>
                <span
                  data-tone={STATUS_BADGE[l.status] ?? "warning"}
                  className="rm-status"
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
      <section className="rm-panel rm-panel--pad grid gap-4">
        <div className="space-y-1">
          <h3 className="rm-h2">Adjuntar contrato firmado</h3>
          <p className="text-sm rm-muted">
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
      <section className="rm-panel rm-panel--pad grid gap-4">
        <div className="space-y-1">
          <h3 className="rm-h2">Términos del contrato</h3>
          <p className="text-sm rm-muted">
            Fechas, renta y depósito tal como quedaron en el documento firmado.
          </p>
        </div>
        <LeaseForm tenantId={tenantId} lease={null} onDone={() => setMode("idle")} />
      </section>
    );
  }

  return (
    <section className="rm-panel rm-empty">
      <IconSignedDocument className="h-10 w-10 text-brand-text" />
      <h3 className="rm-h2">
        Guarda aquí el contrato firmado
      </h3>
      <p className="text-sm rm-muted max-w-sm">
        El contrato se firma fuera de RentMind, en papel o en PDF. Adjunta el
        documento para tenerlo a la mano y que aparezca en el expediente.
      </p>
      <div className="mt-6 flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => setMode("upload")}
          className="rm-btn rm-btn--primary w-full sm:w-auto"
        >
          <IconUpload className="rm-icon" />
          Adjuntar contrato
        </button>
        <button
          type="button"
          onClick={() => setMode("terms")}
          className="rm-btn rm-btn--line"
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
    <section className="rm-panel rm-panel--pad grid gap-4">
      <div className="space-y-1">
        <h3 className="rm-h2">Contrato firmado y anexos</h3>
        <p className="text-sm rm-muted">
          El documento que firmaron, más inventarios, inspecciones o enmiendas.
        </p>
      </div>

      {documents.length === 0 ? (
        <p className="text-sm rm-muted">
          Aún no hay archivos. Los que adjuntes aquí también se ven en su portal.
        </p>
      ) : (
        <ul className="grid">
          {documents.map((d) => (
            <li
              key={d.id}
              className={`rm-note ${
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
                className="flex min-w-0 flex-1 items-center gap-3 text-left text-foreground hover:text-brand-text transition-colors"
              >
                <span className="rm-muted flex-shrink-0">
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
                  <span className="block rm-small rm-muted truncate">
                    {d.filename}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleDelete(d.id, d.filename)}
                disabled={pending}
                className="rm-btn rm-btn--quiet rm-btn--icon rm-ink-danger"
                aria-label={`Eliminar ${d.filename}`}
              >
                <IconClose className="rm-icon" />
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
              ? "rm-btn rm-btn--line w-full sm:w-auto justify-self-start"
              : "rm-btn rm-btn--primary w-full sm:w-auto justify-self-start"
          }
        >
          <IconUpload className="rm-icon" />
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
    <section className="rm-panel rm-panel--pad grid gap-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="rm-h2">Términos del contrato</h3>
            {lease && (
              <span
                data-tone={STATUS_BADGE[lease.status] ?? "warning"}
                className="rm-status"
              >
                {STATUS_LABELS[lease.status] ?? lease.status}
              </span>
            )}
          </div>
          <p className="text-sm rm-muted">
            Copiados del documento firmado. RentMind los usa para el plan de cobro.
          </p>
        </div>

        {lease && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="rm-btn rm-btn--line"
            >
              {editing ? "Cancelar" : "Editar"}
            </button>
            {lease.status === "active" && (
              <>
                <button
                  type="button"
                  onClick={() => setRenewing((v) => !v)}
                  className="rm-btn rm-btn--line"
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
          <div className="grid gap-3">
            <p className="text-sm rm-muted">
              Sin términos registrados. Sin ellos el plan de cobro sigue usando
              el monto y la fecha del alta.
            </p>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="rm-btn rm-btn--line w-full sm:w-auto justify-self-start"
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
            <p className="text-sm rm-muted border-t border-card-border pt-3">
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
      <p className="rm-small rm-muted">{label}</p>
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
    <form action={formAction} className="grid gap-4 border-t border-card-border pt-4">
      {state?.error && (
        <div className="rm-error" role="alert">
          {state.error}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rm-field">
          <label htmlFor={`${uid}-start`}>Fecha de inicio</label>
          <input
            id={`${uid}-start`}
            name="startDate"
            type="date"
            required
            defaultValue={lease?.startDate ?? ""}
            className={FIELD}
          />
        </div>
        <div className="rm-field">
          <label htmlFor={`${uid}-end`}>
            Fecha de fin <span className="rm-muted font-normal">(opcional)</span>
          </label>
          <input
            id={`${uid}-end`}
            name="endDate"
            type="date"
            defaultValue={lease?.endDate ?? ""}
            className={FIELD}
          />
        </div>
        <div className="rm-field">
          <label htmlFor={`${uid}-rent`}>Renta mensual (MXN)</label>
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
        <div className="rm-field">
          <label htmlFor={`${uid}-deposit`}>
            Depósito (MXN) <span className="rm-muted font-normal">(opcional)</span>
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
        <div className="sm:col-span-2 rm-field">
          <label htmlFor={`${uid}-notes`}>
            Notas <span className="rm-muted font-normal">(opcional)</span>
          </label>
          <textarea
            id={`${uid}-notes`}
            name="notes"
            rows={2}
            defaultValue={lease?.notes ?? ""}
            className="rm-input py-3"
          />
        </div>
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rm-btn rm-btn--primary"
        >
          {pending ? "Guardando…" : "Guardar términos"}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="rm-btn rm-btn--line"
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
    <form action={formAction} className="grid gap-4">
      <p className="text-sm rm-muted">
        El periodo actual queda marcado como renovado y se registran los términos
        del nuevo. Cuando firmen la renovación, adjunta también ese documento.
      </p>
      {state?.error && (
        <div className="rm-error" role="alert">
          {state.error}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rm-field">
          <label htmlFor={`${uid}-start`}>Nueva fecha de inicio</label>
          <input id={`${uid}-start`} name="startDate" type="date" required className={FIELD} />
        </div>
        <div className="rm-field">
          <label htmlFor={`${uid}-end`}>
            Fecha de fin <span className="rm-muted font-normal">(opcional)</span>
          </label>
          <input id={`${uid}-end`} name="endDate" type="date" className={FIELD} />
        </div>
        <div className="rm-field">
          <label htmlFor={`${uid}-rent`}>Nueva renta mensual (MXN)</label>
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
        <div className="rm-field">
          <label htmlFor={`${uid}-deposit`}>
            Depósito (MXN) <span className="rm-muted font-normal">(opcional)</span>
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
        className="rm-btn rm-btn--primary w-full sm:w-auto justify-self-start"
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
      className="rm-btn rm-btn--line rm-ink-danger"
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
      className="rm-panel rm-panel--pad grid gap-4"
    >
      {state?.error && (
        <div className="rm-error" role="alert">
          {state.error}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rm-field">
          <label htmlFor={`${uid}-category`}>Tipo de documento</label>
          <select id={`${uid}-category`} name="category" required className="rm-input rm-select">
            {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div className="rm-field">
          <label htmlFor={`${uid}-file`}>Archivo</label>
          <input
            id={`${uid}-file`}
            name="file"
            type="file"
            required
            accept="application/pdf,image/jpeg,image/png,image/webp"
            aria-describedby={`${uid}-file-hint`}
            className="w-full text-sm"
          />
          <p id={`${uid}-file-hint`} className="rm-small rm-muted">
            PDF o foto (JPG, PNG, WebP). Máximo 15 MB.
          </p>
        </div>
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rm-btn rm-btn--primary"
        >
          {pending ? "Subiendo…" : "Adjuntar"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rm-btn rm-btn--line"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
