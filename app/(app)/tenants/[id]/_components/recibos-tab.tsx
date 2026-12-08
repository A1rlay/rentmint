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
    <div className="space-y-6">
      {/* Hidden while empty — see the same note in communications-tab.tsx. */}
      {(bills.length > 0 || showForm) && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {bills.length} recibo{bills.length !== 1 ? "s" : ""}
          </p>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="flex-shrink-0 text-sm rounded-lg bg-primary text-primary-foreground px-4 py-2.5 font-semibold hover:opacity-90 transition-opacity"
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
        <div className="text-center py-12 text-muted-foreground">
          <IconReceipt className="h-8 w-8 mx-auto mb-3" />
          <p className="font-medium text-foreground">Aún no hay recibos de servicios</p>
          <p className="text-sm mt-1">
            Sube aquí los de agua, luz, gas u otros: quedan guardados y también aparecen en su
            portal.
          </p>
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="mt-5 inline-flex items-center justify-center rounded-lg bg-primary text-primary-foreground px-5 py-3 text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Agregar recibo
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {Array.from(byType.entries()).map(([typeName, typeBills]) => (
            <BillTypeGroup
              key={typeName}
              typeName={typeName}
              count={typeBills.length}
            >
              <div className="space-y-2">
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
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
          {typeName}
          <span className="ml-2 normal-case font-normal">
            {count} {count === 1 ? "recibo" : "recibos"}
          </span>
        </h3>
        {hidden > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-xs font-medium text-primary hover:underline flex-shrink-0"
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
        className={`app-card p-4 flex items-center gap-4 transition-opacity ${pending ? "opacity-50 pointer-events-none" : ""}`}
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
            <span
              className={`text-xs px-2 py-0.5 rounded-full border ${
                bill.paid ? "badge-paid" : "badge-warning"
              }`}
            >
              {bill.paid ? "Pagado" : "Pendiente"}
            </span>
          </div>
          {bill.note && (
            <p className="text-xs text-muted-foreground mt-0.5 truncate">{bill.note}</p>
          )}
        </div>

        {bill.imageUrl ? (
          <button
            type="button"
            onClick={() =>
              onView({ url: bill.imageUrl!, mimeType: bill.imageMimeType ?? "application/pdf", filename: "Recibo" })
            }
            title={isImage ? "Ver imagen" : "Ver PDF"}
            className="w-11 h-11 rounded-lg border border-card-border flex-shrink-0 flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            {isImage ? <IconImage className="h-5 w-5" /> : <IconDocument className="h-5 w-5" />}
          </button>
        ) : (
          <span
            title="Sin archivo adjunto"
            className="w-10 h-10 rounded-lg border border-card-border flex-shrink-0 flex items-center justify-center text-xs text-muted-foreground"
          >
            N/A
          </span>
        )}

        <button
          type="button"
          onClick={() => setEditing(true)}
          className="text-sm text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
          title="Editar recibo"
        >
          Editar
        </button>

        <button
          type="button"
          onClick={handleDelete}
          className="text-muted-foreground hover:text-destructive transition-colors flex-shrink-0 text-lg leading-none"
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
      className="bg-muted border border-card-border rounded-xl p-5 space-y-4"
    >
      {state?.error && (
        <div className="rounded-lg border alert-error px-4 py-2 text-sm">
          {state.error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">Tipo de servicio</label>
          <input
            name="typeName"
            type="text"
            list="bill-types-list"
            required
            value={typeInput}
            onChange={(e) => setTypeInput(e.target.value)}
            placeholder="Agua, Luz, Gas…"
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <datalist id="bill-types-list">
            {billTypes.map((bt) => <option key={bt.id} value={bt.name} />)}
            {!billTypes.find((bt) => bt.name === "Agua") && <option value="Agua" />}
            {!billTypes.find((bt) => bt.name === "Luz") && <option value="Luz" />}
            {!billTypes.find((bt) => bt.name === "Gas") && <option value="Gas" />}
            {!billTypes.find((bt) => bt.name === "Internet") && <option value="Internet" />}
          </datalist>
        </div>

        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">Monto (MXN, opcional)</label>
          <input
            name="amountPesos"
            type="number"
            step="0.01"
            min="0"
            placeholder="0.00"
            defaultValue={bill?.amountCentavos != null ? (bill.amountCentavos / 100).toFixed(2) : ""}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">Mes</label>
          <select
            name="periodMonth"
            defaultValue={bill?.periodMonth ?? new Date().getMonth() + 1}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">— Sin mes —</option>
            {MONTH_NAMES_ES.map((m, i) => (
              <option key={i + 1} value={i + 1}>{m}</option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">Año</label>
          <select
            name="periodYear"
            defaultValue={bill?.periodYear ?? CURRENT_YEAR}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">— Sin año —</option>
            {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>

        <div className="sm:col-span-2 space-y-1">
          <label className="text-sm font-medium text-foreground">Nota (opcional)</label>
          <input
            name="note"
            type="text"
            placeholder="Observaciones…"
            defaultValue={bill?.note ?? ""}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="sm:col-span-2 space-y-2">
          <label className="text-sm font-medium text-foreground">
            Imagen del recibo <span className="text-muted-foreground font-normal">(opcional)</span>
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
                className="text-xs text-primary underline"
              >
                Ver archivo actual (PDF)
              </a>
            )}
            <label className="cursor-pointer text-sm text-primary font-medium hover:underline">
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
          <p className="text-xs text-muted-foreground">JPEG, PNG, WebP o PDF · máx. 10 MB</p>
        </div>
      </div>

      <div className="flex gap-3 pt-1">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-primary text-white px-6 py-2 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {pending ? "Guardando…" : bill ? "Guardar cambios" : "Guardar recibo"}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-card-border px-6 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
          >
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
