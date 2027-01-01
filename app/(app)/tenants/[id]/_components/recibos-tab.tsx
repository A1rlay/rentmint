"use client";

import { useActionState, useTransition, useState } from "react";
import { createBill, updateBill, toggleBillPaid, deleteBill } from "../bills/actions";
import { formatMXN } from "@/lib/dates";
import { useToast } from "@/lib/toast";
import { useConfirm } from "@/lib/confirm";
import { useDocumentViewer, DocumentViewerModal } from "@/app/_components/document-viewer";
import type { ViewableDocument } from "@/app/_components/document-viewer";
import { IconDocument, IconImage, IconReceipt } from "@/app/_components/icons";
import type { BillType } from "@/lib/db";

const MONTH_NAMES_ES = [
  "Enero","Febrero","Marzo","Abril","Mayo","Junio",
  "Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre",
];

const CURRENT_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 5 }, (_, i) => CURRENT_YEAR - i);

type BillWithType = {
  id: string;
  typeName: string;
  periodYear: number | null;
  periodMonth: number | null;
  amountCentavos: number | null;
  imageUrl: string | null;
  imageMimeType: string | null;
  paid: boolean;
  paidAt: Date | null;
  note: string | null;
  createdAt: Date;
};

type Props = {
  tenantId: string;
  bills: BillWithType[];
  billTypes: BillType[];
};

export default function RecibosTab({ tenantId, bills, billTypes }: Props) {
  const [showForm, setShowForm] = useState(false);
  const viewer = useDocumentViewer();

  const byType = new Map<string, BillWithType[]>();
  for (const b of bills) {
    if (!byType.has(b.typeName)) byType.set(b.typeName, []);
    byType.get(b.typeName)!.push(b);
  }

  return (
    <div className="grid gap-6">
      {/* Hidden while empty — see the same note in communications-tab.tsx. */}
      {(bills.length > 0 || showForm) && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm rm-muted">
            {bills.length} recibo{bills.length !== 1 ? "s" : ""}
          </p>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="rm-btn rm-btn--primary flex-shrink-0"
          >
            {showForm ? "Cancelar" : "+ Agregar"}
          </button>
        </div>
      )}

      {showForm && (
        <AddBillForm
          tenantId={tenantId}
          billTypes={billTypes}
          onSuccess={() => setShowForm(false)}
        />
      )}

      {bills.length === 0 && !showForm ? (
        <div className="rm-empty rm-muted">
          <IconReceipt className="h-8 w-8" />
          <p className="rm-h2 text-foreground">Aún no hay recibos de servicios</p>
          <p className="text-sm">
            Sube aquí los de agua, luz, gas u otros: quedan guardados y también aparecen en su
            portal.
          </p>
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="rm-btn rm-btn--primary justify-self-start"
          >
            Agregar recibo
          </button>
        </div>
      ) : (
        <div className="grid gap-6">
          {Array.from(byType.entries()).map(([typeName, typeBills]) => (
            <BillTypeGroup
              key={typeName}
              typeName={typeName}
              count={typeBills.length}
            >
              <div className="rm-panel rm-panel--pad">
                {typeBills.map((b) => (
                  <BillRow
                    key={b.id}
                    bill={b}
                    tenantId={tenantId}
                    billTypes={billTypes}
                    onView={viewer.open}
                  />
                ))}
              </div>
            </BillTypeGroup>
          ))}
        </div>
      )}

      <DocumentViewerModal doc={viewer.doc} onClose={viewer.close} />
    </div>
  );
}

/**
 * One utility's receipts, collapsed to the most recent.
 *
 * A tenant with two years of water bills produces 24 rows of near-identical
 * text, which buries the other utilities entirely. The newest is the one an
 * operator wants ninety percent of the time; the rest are one click away.
 */
function BillTypeGroup({
  typeName,
  count,
  children,
}: {
  typeName: string;
  count: number;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const hidden = count - 1;

  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold rm-muted uppercase tracking-wide">
          {typeName}
          <span className="ml-2 normal-case font-normal">
            {count} {count === 1 ? "recibo" : "recibos"}
          </span>
        </h3>
        {hidden > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rm-btn rm-btn--quiet flex-shrink-0"
          >
            {expanded ? "Ver solo el último" : `Ver los ${hidden} anteriores`}
          </button>
        )}
      </div>
      <div className={expanded ? "" : "[&>div>*:not(:first-child)]:hidden"}>
        {children}
      </div>
    </div>
  );
}

function BillRow({
  bill,
  tenantId,
  billTypes,
  onView,
}: {
  bill: BillWithType;
  tenantId: string;
  billTypes: BillType[];
  onView: (doc: ViewableDocument) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const { toast } = useToast();
  const { confirm } = useConfirm();

  const isImage = bill.imageMimeType?.startsWith("image/") ?? false;

  function handleToggle() {
    startTransition(async () => {
      await toggleBillPaid(tenantId, bill.id, bill.paid);
      toast(bill.paid ? "Recibo marcado como pendiente" : "Recibo marcado como pagado");
    });
  }

  async function handleDelete() {
    const ok = await confirm({
      title: "¿Eliminar este recibo?",
      message:
        "Se borra de este registro y de su portal. No se puede recuperar.",
      confirmLabel: "Eliminar recibo",
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      // A refused delete used to announce success all the same.
      const result = await deleteBill(tenantId, bill.id);
      toast(result?.error ?? "Recibo eliminado", result?.error ? "error" : "info");
    });
  }

  const periodLabel =
    bill.periodYear && bill.periodMonth
      ? `${MONTH_NAMES_ES[bill.periodMonth - 1]} ${bill.periodYear}`
      : bill.periodYear
      ? String(bill.periodYear)
      : null;

  if (editing) {
    return (
      <BillForm
        tenantId={tenantId}
        billTypes={billTypes}
        bill={bill}
        onSuccess={() => setEditing(false)}
        onCancel={() => setEditing(false)}
      />
    );
  }

  return (
    <>
      <div
        className={`rm-note transition-opacity ${pending ? "opacity-50 pointer-events-none" : ""}`}
      >
        <button
          type="button"
          onClick={handleToggle}
          title={bill.paid ? "Marcar como pendiente" : "Marcar como pagado"}
          className={`w-8 h-8 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
            bill.paid
              ? "bg-success border-success text-success-foreground"
              : "border-card-border bg-background text-muted-foreground hover:border-success"
          }`}
        >
          {bill.paid ? "✓" : ""}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {periodLabel && (
              <span className="text-sm font-medium text-foreground">{periodLabel}</span>
            )}
            {bill.amountCentavos != null && (
              <span className="text-sm font-semibold text-foreground">
                {formatMXN(bill.amountCentavos)}
              </span>
            )}
            <span data-tone={bill.paid ? "success" : "warning"} className="rm-status">
              {bill.paid ? "Pagado" : "Pendiente"}
            </span>
          </div>
          {bill.note && (
            <p className="rm-small rm-muted truncate">{bill.note}</p>
          )}
        </div>

        {bill.imageUrl ? (
          <button
            type="button"
            onClick={() =>
              onView({ url: bill.imageUrl!, mimeType: bill.imageMimeType ?? "application/pdf", filename: "Recibo" })
            }
            title={isImage ? "Ver imagen" : "Ver PDF"}
            className="rm-btn rm-btn--quiet rm-btn--icon"
          >
            {isImage ? <IconImage className="h-5 w-5" /> : <IconDocument className="h-5 w-5" />}
          </button>
        ) : (
          <span
            title="Sin archivo adjunto"
            className="w-10 h-10 rounded-lg border border-card-border flex-shrink-0 flex items-center justify-center rm-small rm-muted"
          >
            N/A
          </span>
        )}

        <button
          type="button"
          onClick={() => setEditing(true)}
          className="rm-btn rm-btn--quiet flex-shrink-0"
          title="Editar recibo"
        >
          Editar
        </button>

        <button
          type="button"
          onClick={handleDelete}
          className="rm-btn rm-btn--quiet rm-btn--icon rm-ink-danger text-lg leading-none"
          title="Eliminar recibo"
          aria-label="Eliminar recibo"
        >
          ×
        </button>
      </div>
    </>
  );
}

function AddBillForm({
  tenantId,
  billTypes,
  onSuccess,
}: {
  tenantId: string;
  billTypes: BillType[];
  onSuccess: () => void;
}) {
  return <BillForm tenantId={tenantId} billTypes={billTypes} bill={null} onSuccess={onSuccess} />;
}

function BillForm({
  tenantId,
  billTypes,
  bill,
  onSuccess,
  onCancel,
}: {
  tenantId: string;
  billTypes: BillType[];
  bill: BillWithType | null;
  onSuccess: () => void;
  onCancel?: () => void;
}) {
  const { toast } = useToast();
  const boundAction = bill ? updateBill.bind(null, tenantId, bill.id) : createBill.bind(null, tenantId);
  const [state, formAction, pending] = useActionState(
    async (prev: unknown, fd: FormData) => {
      const result = await boundAction(prev, fd);
      if (!result.error) {
        toast(bill ? "Recibo actualizado" : "Recibo guardado");
        onSuccess();
      }
      return result;
    },
    {}
  );

  const [preview, setPreview] = useState<string | null>(
    bill?.imageUrl && bill.imageMimeType?.startsWith("image/") ? bill.imageUrl : null
  );
  const [typeInput, setTypeInput] = useState(bill?.typeName ?? "");

  return (
    <form
      action={formAction}
      className="rm-panel rm-panel--pad grid gap-4"
    >
      {state?.error && (
        <div className="rm-error">
          {state.error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rm-field">
          <label>Tipo de servicio</label>
          <input
            name="typeName"
            type="text"
            list="bill-types-list"
            required
            value={typeInput}
            onChange={(e) => setTypeInput(e.target.value)}
            placeholder="Agua, Luz, Gas…"
            className="rm-input"
          />
          <datalist id="bill-types-list">
            {billTypes.map((bt) => <option key={bt.id} value={bt.name} />)}
            {!billTypes.find((bt) => bt.name === "Agua") && <option value="Agua" />}
            {!billTypes.find((bt) => bt.name === "Luz") && <option value="Luz" />}
            {!billTypes.find((bt) => bt.name === "Gas") && <option value="Gas" />}
            {!billTypes.find((bt) => bt.name === "Internet") && <option value="Internet" />}
          </datalist>
        </div>

        <div className="rm-field">
          <label>Monto (MXN, opcional)</label>
          <input
            name="amountPesos"
            type="number"
            step="0.01"
            min="0"
            placeholder="0.00"
            defaultValue={bill?.amountCentavos != null ? (bill.amountCentavos / 100).toFixed(2) : ""}
            className="rm-input"
          />
        </div>

        <div className="rm-field">
          <label>Mes</label>
          <select
            name="periodMonth"
            defaultValue={bill?.periodMonth ?? new Date().getMonth() + 1}
            className="rm-input rm-select"
          >
            <option value="">— Sin mes —</option>
            {MONTH_NAMES_ES.map((m, i) => (
              <option key={i + 1} value={i + 1}>{m}</option>
            ))}
          </select>
        </div>

        <div className="rm-field">
          <label>Año</label>
          <select
            name="periodYear"
            defaultValue={bill?.periodYear ?? CURRENT_YEAR}
            className="rm-input rm-select"
          >
            <option value="">— Sin año —</option>
            {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>

        <div className="sm:col-span-2 rm-field">
          <label>Nota (opcional)</label>
          <input
            name="note"
            type="text"
            placeholder="Observaciones…"
            defaultValue={bill?.note ?? ""}
            className="rm-input"
          />
        </div>

        <div className="sm:col-span-2 rm-field">
          <label>
            Imagen del recibo <span className="rm-muted font-normal">(opcional)</span>
          </label>
          <div className="flex items-center gap-4">
            {preview && (
              <div className="relative w-20 h-20 rounded-lg overflow-hidden border border-card-border flex-shrink-0">
                <img src={preview} alt="Vista previa" className="w-full h-full object-cover" />
              </div>
            )}
            {!preview && bill?.imageUrl && (
              <a
                href={bill.imageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rm-link rm-small"
              >
                Ver archivo actual (PDF)
              </a>
            )}
            <label className="rm-btn rm-btn--line">
              {bill?.imageUrl ? "Cambiar archivo" : "Seleccionar imagen o PDF"}
              <input
                name="image"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f && f.type !== "application/pdf") {
                    setPreview(URL.createObjectURL(f));
                  } else if (f) {
                    setPreview(null);
                  }
                }}
              />
            </label>
          </div>
          <p className="rm-small rm-muted">JPEG, PNG, WebP o PDF · máx. 10 MB</p>
        </div>
      </div>

      <div className="flex gap-3 pt-1">
        <button
          type="submit"
          disabled={pending}
          className="rm-btn rm-btn--primary"
        >
          {pending ? "Guardando…" : bill ? "Guardar cambios" : "Guardar recibo"}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rm-btn rm-btn--line"
          >
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
