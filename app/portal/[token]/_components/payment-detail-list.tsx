"use client";

import { useState } from "react";
import { formatES, formatMXN, parseISO } from "@/lib/dates";

const MONTH_NAMES_FULL = [
  "Enero","Febrero","Marzo","Abril","Mayo","Junio",
  "Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre",
];

const METHOD_LABEL: Record<string, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  deposito: "Depósito bancario",
  otro: "Otro",
};

const PAGE_SIZE = 5;

export type PaymentDetailItem = {
  year: number;
  month: number;
  dueDate: string;
  isPaid: boolean;
  paidLate: boolean;
  overdue: boolean;
  amountCentavos: number;
  paidAtStr: string | null;
  paymentMethod: string | null;
  paymentReference: string | null;
  note: string | null;
};

export default function PaymentDetailList({ items }: { items: PaymentDetailItem[] }) {
  const [shown, setShown] = useState(PAGE_SIZE);
  const visible = items.slice(0, shown);
  const remaining = items.length - shown;

  return (
    <div className="divide-y divide-card-border">
      {visible.map((item) => {
        let statusLabel = "Pendiente";
        let statusClass = "badge-warning";
        if (item.isPaid && !item.paidLate) {
          statusLabel = "Pagado a tiempo";
          statusClass = "badge-paid";
        } else if (item.isPaid && item.paidLate) {
          statusLabel = "Pagado con retraso";
          statusClass = "badge-late";
        } else if (item.overdue) {
          statusLabel = "Vencido";
          statusClass = "badge-overdue";
        }

        return (
          <div key={`${item.year}-${item.month}`} className="py-3 first:pt-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-foreground text-sm">
                {MONTH_NAMES_FULL[item.month - 1]} {item.year}
              </span>
              <span className={`text-xs px-2 py-0.5 rounded-full border flex-shrink-0 ${statusClass}`}>
                {statusLabel}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Vencimiento</p>
                <p className="text-foreground">{formatES(parseISO(item.dueDate), "d MMM yyyy")}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Monto</p>
                <p className="font-semibold text-foreground">{formatMXN(item.amountCentavos)}</p>
              </div>
              {item.isPaid && item.paidAtStr && (
                <div>
                  <p className="text-xs text-muted-foreground">Fecha de pago</p>
                  <p className="text-foreground">
                    {formatES(new Date(item.paidAtStr), "d MMM yyyy")}
                  </p>
                </div>
              )}
              {item.isPaid && item.paymentMethod && (
                <div>
                  <p className="text-xs text-muted-foreground">Método</p>
                  <p className="text-foreground">
                    {METHOD_LABEL[item.paymentMethod] ?? item.paymentMethod}
                  </p>
                </div>
              )}
              {item.isPaid && item.paymentReference && (
                <div className="col-span-2">
                  <p className="text-xs text-muted-foreground">Referencia</p>
                  <p className="text-foreground">{item.paymentReference}</p>
                </div>
              )}
              {item.isPaid && item.note && (
                <div className="col-span-2">
                  <p className="text-xs text-muted-foreground">Nota</p>
                  <p className="text-foreground">{item.note}</p>
                </div>
              )}
            </div>
          </div>
        );
      })}

      {remaining > 0 && (
        <div className="pt-3 last:pb-0">
          <button
            type="button"
            onClick={() => setShown((n) => n + PAGE_SIZE)}
            className="w-full text-sm text-primary font-medium py-1 hover:underline transition-colors"
          >
            Ver {Math.min(remaining, PAGE_SIZE)} más · {remaining} restante{remaining !== 1 ? "s" : ""}
          </button>
        </div>
      )}
    </div>
  );
}
