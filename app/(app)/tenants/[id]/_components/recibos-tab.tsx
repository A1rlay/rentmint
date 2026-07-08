"use client";

import { useActionState, useTransition, useState } from "react";
import Image from "next/image";
import { createBill, toggleBillPaid, deleteBill } from "../bills/actions";
import { formatMXN } from "@/lib/dates";
import { useToast } from "@/lib/toast";
import { useConfirm } from "@/lib/confirm";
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

  const byType = new Map<string, BillWithType[]>();
  for (const b of bills) {
    if (!byType.has(b.typeName)) byType.set(b.typeName, []);
    byType.get(b.typeName)!.push(b);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {bills.length === 0
            ? "Sin recibos registrados"
            : `${bills.length} recibo${bills.length !== 1 ? "s" : ""}`}
        </p>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="text-sm rounded-lg bg-primary text-white px-4 py-2 font-semibold hover:opacity-90 transition-opacity"
        >
          {showForm ? "Cancelar" : "+ Agregar recibo"}
        </button>
      </div>

      {showForm && (
        <AddBillForm
          tenantId={tenantId}
          billTypes={billTypes}
          onSuccess={() => setShowForm(false)}
        />
      )}

      {bills.length === 0 && !showForm ? (
        <div className="text-center py-12 text-muted-foreground">
          <p className="text-3xl mb-3">🧾</p>
          <p className="font-medium">Sin recibos</p>
          <p className="text-sm mt-1">Agrega agua, luz, gas u otros servicios</p>
        </div>
      ) : (
        <div className="space-y-6">
          {Array.from(byType.entries()).map(([typeName, typeBills]) => (
            <div key={typeName} className="space-y-2">
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                {typeName}
              </h3>
              <div className="space-y-2">
                {typeBills.map((b) => (
                  <BillRow key={b.id} bill={b} tenantId={tenantId} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BillRow({ bill, tenantId }: { bill: BillWithType; tenantId: string }) {
  const [pending, startTransition] = useTransition();
  const [lightbox, setLightbox] = useState(false);
  const { toast } = useToast();
  const { confirm } = useConfirm();

  function handleToggle() {
    startTransition(async () => {
      await toggleBillPaid(tenantId, bill.id, bill.paid);
      toast(bill.paid ? "Recibo marcado como pendiente" : "Recibo marcado como pagado");
    });
  }

  function handleDelete() {
    startTransition(async () => {
      const ok = await confirm({
        message: "¿Eliminar este recibo? Esta acción no se puede deshacer.",
        confirmLabel: "Eliminar",
        destructive: true,
      });
      if (!ok) return;
      await deleteBill(tenantId, bill.id);
      toast("Recibo eliminado", "info");
    });
  }

  const periodLabel =
    bill.periodYear && bill.periodMonth
      ? `${MONTH_NAMES_ES[bill.periodMonth - 1]} ${bill.periodYear}`
      : bill.periodYear
      ? String(bill.periodYear)
      : null;

  return (
    <>
      <div
        className={`bg-card border border-card-border rounded-xl p-4 flex items-center gap-4 transition-opacity ${pending ? "opacity-50 pointer-events-none" : ""}`}
      >
        <button
          type="button"
          onClick={handleToggle}
          title={bill.paid ? "Marcar como pendiente" : "Marcar como pagado"}
          className={`w-8 h-8 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
            bill.paid
              ? "bg-green-500 border-green-500 text-white"
              : "border-card-border bg-background text-muted-foreground hover:border-green-400"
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
                bill.paid
                  ? "bg-green-100 text-green-700 border-green-200"
                  : "bg-yellow-50 text-yellow-700 border-yellow-200"
              }`}
            >
              {bill.paid ? "Pagado" : "Pendiente"}
            </span>
          </div>
          {bill.note && (
            <p className="text-xs text-muted-foreground mt-0.5 truncate">{bill.note}</p>
          )}
        </div>

        {bill.imageUrl && (
          <button
            type="button"
            onClick={() => setLightbox(true)}
            className="relative w-12 h-12 rounded-lg overflow-hidden border border-card-border flex-shrink-0 hover:opacity-80 transition-opacity"
          >
            <Image src={bill.imageUrl} alt="Recibo" fill className="object-cover" sizes="48px" />
          </button>
        )}

        <button
          type="button"
          onClick={handleDelete}
          className="text-muted-foreground hover:text-destructive transition-colors flex-shrink-0 text-lg leading-none"
          title="Eliminar recibo"
        >
          ×
        </button>
      </div>

      {lightbox && bill.imageUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightbox(false)}
        >
          <div
            className="relative max-w-2xl max-h-[90vh] w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={bill.imageUrl}
              alt="Recibo"
              className="w-full h-auto max-h-[85vh] object-contain rounded-lg"
            />
            <button
              type="button"
              onClick={() => setLightbox(false)}
              className="absolute -top-3 -right-3 w-8 h-8 bg-white rounded-full text-foreground font-bold shadow flex items-center justify-center hover:bg-muted"
            >
              ×
            </button>
          </div>
        </div>
      )}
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
  const { toast } = useToast();
  const boundAction = createBill.bind(null, tenantId);
  const [state, formAction, pending] = useActionState(
    async (prev: unknown, fd: FormData) => {
      const result = await boundAction(prev, fd);
      if (!result.error) {
        toast("Recibo guardado");
        onSuccess();
      }
      return result;
    },
    {}
  );

  const [preview, setPreview] = useState<string | null>(null);
  const [typeInput, setTypeInput] = useState("");

  return (
    <form
      action={formAction}
      className="bg-muted border border-card-border rounded-xl p-5 space-y-4"
    >
      {state?.error && (
        <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 px-4 py-2 text-sm">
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
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="space-y-1">
          <label className="text-sm font-medium text-foreground">Mes</label>
          <select
            name="periodMonth"
            defaultValue={new Date().getMonth() + 1}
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
            defaultValue={CURRENT_YEAR}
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
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="sm:col-span-2 space-y-2">
          <label className="text-sm font-medium text-foreground">
            Imagen del recibo (opcional)
          </label>
          <div className="flex items-center gap-4">
            {preview && (
              <div className="relative w-20 h-20 rounded-lg overflow-hidden border border-card-border flex-shrink-0">
                <img src={preview} alt="Vista previa" className="w-full h-full object-cover" />
              </div>
            )}
            <label className="cursor-pointer text-sm text-primary font-medium hover:underline">
              {preview ? "Cambiar imagen" : "Seleccionar imagen o PDF"}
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
          {pending ? "Guardando…" : "Guardar recibo"}
        </button>
      </div>
    </form>
  );
}
