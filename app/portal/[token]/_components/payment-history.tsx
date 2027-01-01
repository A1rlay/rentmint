"use client";

import { useState } from "react";

export type PaymentHistoryItem = {
  id: string;
  name: string;
  paidOn: string;
  method: string | null;
  late: boolean;
  amount: string;
};

const FIRST_SHOWN = 4;

function detailOf(item: PaymentHistoryItem): string {
  const suffix = item.late
    ? ", con retraso"
    : item.method !== null
      ? ` · ${item.method}`
      : "";
  return `Pagado el ${item.paidOn}${suffix}`;
}

export default function PaymentHistory({
  token,
  items,
}: {
  token: string;
  items: PaymentHistoryItem[];
}) {
  const [expanded, setExpanded] = useState(false);
  const hidden = items.length - FIRST_SHOWN;
  const shown = expanded ? items : items.slice(0, FIRST_SHOWN);

  return (
    <>
      {shown.map((item) => (
        <div key={item.id} className="rm-note">
          <div>
            <b className="rm-row__name">{item.name}</b>
            <span className="rm-small rm-muted">{detailOf(item)}</span>
          </div>
          <b className="rm-money">{item.amount}</b>
          <a
            className="rm-link"
            href={`/recibo/${item.id}?token=${token}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Recibo
          </a>
        </div>
      ))}
      {!expanded && hidden > 0 && (
        <button
          type="button"
          className="rm-btn rm-btn--quiet rm-btn--block"
          onClick={() => setExpanded(true)}
        >
          {hidden === 1 ? "Ver el anterior" : `Ver los ${hidden} anteriores`}
        </button>
      )}
    </>
  );
}
