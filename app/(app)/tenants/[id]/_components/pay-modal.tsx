"use client";

import { useTransition, useRef, useState } from "react";
import { markPaymentPaid } from "@/app/(app)/tenants/actions";
import { formatMXN } from "@/lib/dates";

const MONTH_NAMES_ES = [
  "Enero","Febrero","Marzo","Abril","Mayo","Junio",
  "Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre",
];

type Props = {
  tenantId: string;
  period: { year: number; month: number };
  dueDate: string;
  rentAmountCentavos: number;
  lateFeeAmountCentavos: number;
  isLate: boolean;
  onClose: () => void;
  onPaid: () => void;
};

export default function PayModal({
  tenantId,
  period,
  dueDate,
  rentAmountCentavos,
  lateFeeAmountCentavos,
  isLate,
  onClose,
  onPaid,
}: Props) {
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const [customRent, setCustomRent] = useState(rentAmountCentavos);

  const total = customRent + (isLate ? lateFeeAmountCentavos : 0);

  // For past periods default to the due date so historical entries show as on-time.
  // For the current / future period default to today.
  const todayStr = new Date().toISOString().slice(0, 10);
  const defaultPaymentDate = dueDate < todayStr ? dueDate : todayStr;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const fd = new FormData(formRef.current!);
    startTransition(async () => {
      await markPaymentPaid(tenantId, period.year, period.month, null, fd);
      onPaid();
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-card border border-card-border rounded-t-2xl sm:rounded-2xl w-full sm:max-w-sm shadow-xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <p className="text-sm text-muted-foreground">Registrar pago</p>
          <h3 className="text-base font-semibold text-foreground">
            {MONTH_NAMES_ES[period.month - 1]} {period.year}
          </h3>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
          {/* Editable rent amount */}
          <div className="space-y-1">
            <label className="text-sm font-medium text-foreground">
              Monto de renta{" "}
              <span className="text-muted-foreground font-normal">(este mes)</span>
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                $
              </span>
              <input
                name="rentAmount"
                type="number"
                step="0.01"
                min="0.01"
                required
                className="w-full rounded-lg border border-card-border bg-background pl-7 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                defaultValue={(rentAmountCentavos / 100).toFixed(2)}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  setCustomRent(isNaN(v) ? 0 : Math.round(v * 100));
                }}
              />
            </div>
          </div>

          {/* Amount breakdown */}
          <div className="bg-muted rounded-xl p-4 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Renta</span>
              <span className="font-medium">{formatMXN(customRent)}</span>
            </div>
            {isLate && lateFeeAmountCentavos > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-red-600">Recargo por mora</span>
                <span className="text-red-600 font-medium">+{formatMXN(lateFeeAmountCentavos)}</span>
              </div>
            )}
            <div className="border-t border-card-border pt-2 flex justify-between">
              <span className="text-sm font-semibold">Total</span>
              <span className="font-bold">{formatMXN(total)}</span>
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium text-foreground">Fecha de pago</label>
            <input
              name="paymentDate"
              type="date"
              required
              defaultValue={defaultPaymentDate}
              max={todayStr}
              className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium text-foreground">Método de pago</label>
            <select
              name="paymentMethod"
              className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="efectivo">Efectivo</option>
              <option value="transferencia">Transferencia</option>
              <option value="deposito">Depósito bancario</option>
              <option value="otro">Otro</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium text-foreground">
              Referencia <span className="text-muted-foreground font-normal">(opcional)</span>
            </label>
            <input
              name="paymentReference"
              type="text"
              placeholder="Folio, concepto…"
              className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium text-foreground">
              Nota <span className="text-muted-foreground font-normal">(opcional)</span>
            </label>
            <input
              name="note"
              type="text"
              placeholder="Observaciones…"
              className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              className="flex-1 rounded-lg border border-card-border bg-background py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={pending}
              className="flex-1 rounded-lg bg-primary text-white py-2.5 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {pending ? "Guardando…" : "Confirmar cobro"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
