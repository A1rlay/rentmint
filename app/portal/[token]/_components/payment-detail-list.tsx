"use client";

import { useActionState, useState } from "react";
import { formatES, formatMXN, parseISO } from "@/lib/dates";
import { acknowledgePayment } from "../actions";
import DocumentViewButton from "./document-view-button";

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
  acknowledgedAt: string | null;
  acknowledgedByName: string | null;
  acknowledgmentVerifiedAt: string | null;
};

export default function PaymentDetailList({
  items,
  token,
  tenantId,
  ownerName,
}: {
  items: PaymentDetailItem[];
  token: string;
  tenantId: string;
  /** The business the customer pays — named instead of "el propietario". */
  ownerName: string;
}) {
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
              <div className="flex items-center gap-2 flex-shrink-0">
                {item.isPaid && (
                  <DocumentViewButton
                    url={`/tenants/${tenantId}/payments/${item.year}/${item.month}/recibo/pdf?token=${token}`}
                    mimeType="application/pdf"
                    filename={`recibo-${item.year}-${item.month}`}
                    label="Ver recibo"
                    className="text-xs text-primary underline"
                  />
                )}
                <span className={`text-xs px-2 py-0.5 rounded-full border ${statusClass}`}>
                  {statusLabel}
                </span>
              </div>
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

            {item.isPaid && (
              <AcknowledgmentSection
                ownerName={ownerName}
                token={token}
                year={item.year}
                month={item.month}
                acknowledgedAt={item.acknowledgedAt}
                acknowledgedByName={item.acknowledgedByName}
                acknowledgmentVerifiedAt={item.acknowledgmentVerifiedAt}
              />
            )}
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

function AcknowledgmentSection({
  ownerName,
  token,
  year,
  month,
  acknowledgedAt,
  acknowledgedByName,
  acknowledgmentVerifiedAt,
}: {
  ownerName: string;
  token: string;
  year: number;
  month: number;
  acknowledgedAt: string | null;
  acknowledgedByName: string | null;
  acknowledgmentVerifiedAt: string | null;
}) {
  const [showForm, setShowForm] = useState(false);
  const boundAction = acknowledgePayment.bind(null, token, year, month);
  const [state, formAction, pending] = useActionState(boundAction, {});

  if (acknowledgedAt && acknowledgmentVerifiedAt) {
    return (
      <p className="mt-2 pt-2 border-t border-card-border text-xs text-muted-foreground">
        ✓ {acknowledgedByName} confirmó haber pagado; {ownerName} lo verificó el{" "}
        {formatES(new Date(acknowledgmentVerifiedAt), "d MMM yyyy")}
      </p>
    );
  }

  if (acknowledgedAt) {
    return (
      <p className="mt-2 pt-2 border-t border-card-border text-xs text-muted-foreground">
        {acknowledgedByName} confirmó haber pagado el {formatES(new Date(acknowledgedAt), "d MMM yyyy")} ·{" "}
        <span className="portal-text-yellow">falta que {ownerName} lo verifique</span>
      </p>
    );
  }

  if (state.ok) {
    return (
      <p className="mt-2 pt-2 border-t border-card-border text-xs portal-text-green">
        ✓ Confirmación enviada. {ownerName} la revisará.
      </p>
    );
  }

  if (!showForm) {
    return (
      <div className="mt-2 pt-2 border-t border-card-border">
        <button
          type="button"
          onClick={() => setShowForm(true)}
          className="text-xs text-primary font-medium hover:underline"
        >
          Confirmar que hice este pago
        </button>
      </div>
    );
  }

  return (
    <form action={formAction} className="mt-2 pt-2 border-t border-card-border space-y-2">
      {state.error && (
        <p role="alert" className="text-xs text-destructive">
          {state.error}
        </p>
      )}
      <input
        name="name"
        type="text"
        required
        aria-label="Tu nombre completo"
        placeholder="Tu nombre completo"
        className="w-full rounded-lg border border-card-border bg-background px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary"
      />
      <textarea
        name="comment"
        rows={2}
        aria-label="Comentario (opcional)"
        placeholder="Comentario (opcional)"
        className="w-full rounded-lg border border-card-border bg-background px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-primary text-white px-3 py-1.5 text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
      >
        {pending ? "Enviando…" : "Enviar confirmación"}
      </button>
    </form>
  );
}
