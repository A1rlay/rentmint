"use client";

import { useState } from "react";
import { useActionState } from "react";
import type { RentPayment, Tenant } from "@/lib/db";
import { periodLabel, type Frequency } from "@/lib/schedule";
import { formatMXN, formatES, parseISO, todayMX } from "@/lib/dates";
import { recordAbono } from "@/app/(app)/tenants/actions";
import Modal from "@/app/_components/modal";
import { useToast } from "@/lib/toast";

/** How many obligations to reveal at a time. */
const PAGE = 10;

/**
 * The fixed-term schedule view.
 *
 * A month grid cannot represent a weekly or fortnightly plan — those put two
 * to five obligations inside one calendar month, and a 12-cell year has
 * nowhere to put them. This renders the obligations themselves, in payment
 * order, which is also how the customer's contract is written ("pago 12 de
 * 36") and how they will ask about it on the phone.
 */
export default function InstallmentList({
  tenant,
  payments,
}: {
  tenant: Tenant;
  payments: RentPayment[];
}) {
  const [abonoFor, setAbonoFor] = useState<RentPayment | null>(null);
  // A 48-payment plan is an unreadable wall of rows. Show a page at a time —
  // but never hard-truncate: an operator whose customer is on payment 22 has
  // to be able to reach payment 22 to record it.
  const [visible, setVisible] = useState(PAGE);
  const frequency = (tenant.frequency ?? "MENSUAL") as Frequency;
  const today = todayMX();

  const settled = payments.filter((p) => p.paidAt).length;
  const total = tenant.paymentCount ?? payments.length;

  return (
    <div className="space-y-4">
      <div className="app-card p-4 sm:p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="app-title text-lg">Plan de pagos</h2>
          <span className="text-sm font-semibold tnum">
            {settled} de {total}
          </span>
        </div>
        <div
          className="app-rail mt-3"
          role="img"
          aria-label={`${settled} de ${total} pagos cubiertos`}
        >
          <div
            className="app-rail__fill"
            style={{ width: `${total ? Math.round((settled / total) * 100) : 0}%` }}
          />
        </div>
      </div>

      <ul className="space-y-2">
        {payments.slice(0, visible).map((p) => {
          const due = String(p.dueDate);
          const paid = Boolean(p.paidAt);
          const partial = !paid && (p.paidAmountCentavos ?? 0) > 0;
          const overdue = !paid && due < today;
          const owed =
            p.expectedAmountCentavos +
            p.lateFeeAmountCentavos -
            (p.paidAmountCentavos ?? 0);

          return (
            <li
              key={p.id}
              className={`app-card p-3 sm:p-4 flex items-center gap-3 ${
                overdue ? "accent-red" : paid ? "accent-green" : ""
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground truncate">
                  {periodLabel(frequency, p.numero ?? 0, due)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Vence {formatES(parseISO(due), "d MMM yyyy")}
                  {partial && (
                    <> · abonado {formatMXN(p.paidAmountCentavos ?? 0)}</>
                  )}
                </p>
              </div>

              <div className="text-right flex-shrink-0">
                <p className="text-sm font-semibold tnum">
                  {formatMXN(p.expectedAmountCentavos)}
                </p>
                {paid ? (
                  <span className="text-xs px-2 py-0.5 rounded-full border badge-paid">
                    Pagado
                  </span>
                ) : partial ? (
                  <span className="text-xs px-2 py-0.5 rounded-full border badge-warning">
                    Faltan {formatMXN(owed)}
                  </span>
                ) : overdue ? (
                  <span className="text-xs px-2 py-0.5 rounded-full border badge-overdue">
                    Vencido
                  </span>
                ) : (
                  <span className="text-xs px-2 py-0.5 rounded-full border badge-pending">
                    Pendiente
                  </span>
                )}
              </div>

              {!paid && (
                <button
                  type="button"
                  onClick={() => setAbonoFor(p)}
                  className="flex-shrink-0 text-xs font-semibold rounded-lg bg-primary text-primary-foreground px-3 py-1.5 hover:opacity-90 transition-opacity"
                >
                  Abonar
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {payments.length > visible && (
        <button
          type="button"
          onClick={() => setVisible((v) => v + PAGE)}
          className="w-full rounded-lg border border-card-border px-4 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          Ver {Math.min(PAGE, payments.length - visible)} pagos más ·{" "}
          {payments.length - visible} restantes
        </button>
      )}

      {visible > PAGE && (
        <button
          type="button"
          onClick={() => setVisible(PAGE)}
          className="w-full text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          Mostrar menos
        </button>
      )}

      {abonoFor && (
        <AbonoModal
          tenantId={tenant.id}
          payment={abonoFor}
          frequency={frequency}
          onClose={() => setAbonoFor(null)}
        />
      )}
    </div>
  );
}

function AbonoModal({
  tenantId,
  payment,
  frequency,
  onClose,
}: {
  tenantId: string;
  payment: RentPayment;
  frequency: Frequency;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const owed =
    payment.expectedAmountCentavos +
    payment.lateFeeAmountCentavos -
    (payment.paidAmountCentavos ?? 0);

  const [state, formAction, pending] = useActionState(
    async (prev: unknown, fd: FormData) => {
      const r = await recordAbono(tenantId, prev, fd);
      if (r.ok) {
        toast("Abono registrado");
        onClose();
      }
      return r;
    },
    null as { ok: boolean; error?: string } | null
  );

  return (
    <Modal
      onClose={onClose}
      labelledBy="abono-title"
      // Mirrors pay-modal: a bottom sheet on a phone, a centred card on
      // desktop. Modal itself is unstyled by design — padding and rounding
      // come from here, and omitting them renders the panel flush and square.
      overlayAlignClassName="items-end sm:items-center justify-center p-0 sm:p-4"
      panelClassName="rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md p-6 space-y-5 max-h-[90vh] overflow-y-auto"
    >
      <div>
        <p className="text-sm text-muted-foreground">Registrar abono</p>
        <h3 id="abono-title" className="app-title text-lg text-foreground">
          {periodLabel(frequency, payment.numero ?? 0, String(payment.dueDate))}
        </h3>
      </div>

      <form action={formAction} className="space-y-4">
        <input type="hidden" name="paymentId" value={payment.id} />

        <div className="rounded-lg bg-muted px-4 py-3">
          <p className="text-xs text-muted-foreground">Falta por cubrir</p>
          <p className="text-2xl font-bold text-foreground tnum">{formatMXN(owed)}</p>
          <p className="text-xs text-muted-foreground mt-1">
            Puedes abonar una parte. El pago se marca como liquidado solo cuando
            se cubre completo.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="amountPesos" className="text-sm font-medium">Monto</label>
            <input
              id="amountPesos" name="amountPesos" type="text" inputMode="decimal" required
              defaultValue={(owed / 100).toFixed(2)}
              className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="receivedDate" className="text-sm font-medium">Fecha</label>
            <input
              id="receivedDate" name="receivedDate" type="date" required
              defaultValue={todayMX()}
              className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="method" className="text-sm font-medium">Método</label>
          <select
            id="method" name="method" defaultValue="efectivo"
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="efectivo">Efectivo</option>
            <option value="transferencia">Transferencia</option>
            <option value="deposito">Depósito</option>
            <option value="otro">Otro</option>
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="reference" className="text-sm font-medium">
            Referencia <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <input
            id="reference" name="reference" type="text" maxLength={200}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        {state && !state.ok && (
          <p className="text-sm text-destructive" role="alert">{state.error}</p>
        )}

        <div className="flex items-center gap-2 pt-2 border-t border-card-border">
          <button
            type="submit" disabled={pending}
            className="flex-1 rounded-lg bg-primary text-primary-foreground px-4 py-2.5 mt-4 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {pending ? "Guardando…" : "Registrar abono"}
          </button>
          <button
            type="button" onClick={onClose}
            className="rounded-lg border border-card-border px-4 py-2.5 mt-4 text-sm font-medium hover:bg-muted transition-colors"
          >
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  );
}
