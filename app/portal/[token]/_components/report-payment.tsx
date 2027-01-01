"use client";

import { useActionState, useState } from "react";
import { formatES, parseISO } from "@/lib/dates";
import { formatPesos } from "@/lib/money";
import { reportPayment } from "../actions";

const METHODS = [
  { value: "transferencia", label: "Transferencia" },
  { value: "efectivo", label: "Efectivo" },
  { value: "deposito", label: "Depósito" },
  { value: "otro", label: "Otro" },
];

export default function ReportPayment({
  token,
  ownerName,
  today,
  suggestedCentavos,
  pendingAmountCentavos,
  rejected,
}: {
  token: string;
  ownerName: string;
  today: string;
  suggestedCentavos: number;
  pendingAmountCentavos: number | null;
  rejected: { amountCentavos: number; paidOn: string } | null;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(() =>
    formatPesos(suggestedCentavos).replace(/[$\s]/g, "")
  );
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState("");
  const [reference, setReference] = useState("");
  const [state, formAction, pending] = useActionState(
    reportPayment.bind(null, token),
    {}
  );

  if (pendingAmountCentavos !== null) {
    return (
      <div className="rm-sent" role="status">
        <div>
          <b className="rm-row__name">
            Avisaste que pagaste {formatPesos(pendingAmountCentavos)}
          </b>
          <p className="rm-muted">
            Cuando {ownerName} lo confirme, verás tu recibo aquí.
          </p>
        </div>
      </div>
    );
  }

  const rejectedNotice =
    rejected === null ? null : (
      <p role="status" className="rm-error">
        {ownerName} no encontró tu pago de {formatPesos(rejected.amountCentavos)} del{" "}
        {formatES(parseISO(rejected.paidOn), "d 'de' MMMM")}. Revisa tu comprobante y avísale de
        nuevo.
      </p>
    );

  if (!open) {
    return (
      <>
        {rejectedNotice}
        <button
          type="button"
          className="rm-btn rm-btn--line rm-btn--lg rm-btn--block"
          onClick={() => setOpen(true)}
        >
          Ya pagué
        </button>
      </>
    );
  }

  return (
    <>
      {rejectedNotice}
      <form action={formAction} className="rm-form">
        <div className="rm-pair">
          <div className="rm-field">
            <label htmlFor="report-amount">Cuánto pagaste</label>
            <div className="rm-moneybox">
              <input
                id="report-amount"
                name="amount"
                inputMode="decimal"
                className="rm-input rm-input--money"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
          </div>
          <div className="rm-field">
            <label htmlFor="report-paid-on">Qué día</label>
            <input
              id="report-paid-on"
              name="paidOn"
              type="date"
              max={today}
              className="rm-input"
              value={paidOn}
              onChange={(e) => setPaidOn(e.target.value)}
            />
          </div>
        </div>
        <div className="rm-field">
          <span className="rm-legend">Cómo</span>
          <div className="rm-seg" role="radiogroup" aria-label="Cómo pagaste">
            {METHODS.map((m) => (
              <label key={m.value}>
                <input
                  type="radio"
                  name="method"
                  value={m.value}
                  checked={method === m.value}
                  onChange={() => setMethod(m.value)}
                />
                {m.label}
              </label>
            ))}
          </div>
        </div>
        <div className="rm-field">
          <label htmlFor="report-reference">
            Referencia <span className="rm-muted font-normal">(si la tienes)</span>
          </label>
          <input
            id="report-reference"
            name="reference"
            placeholder="Folio o clave de rastreo"
            className="rm-input"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
        </div>
        {state.error && (
          <p role="alert" className="rm-error">
            {state.error}
          </p>
        )}
        <button
          type="submit"
          className="rm-btn rm-btn--primary rm-btn--lg rm-btn--block"
          disabled={pending}
        >
          {pending ? "Avisando…" : `Avisar a ${ownerName}`}
        </button>
      </form>
    </>
  );
}
