"use client";

import { useState, type ReactNode } from "react";
import PayButton from "@/app/(app)/_components/pay-button";
import { RmIcon } from "@/app/_components/icons";
import { differenceInCalendarDays, formatES, formatInAppTZ, parseISO } from "@/lib/dates";
import { lateFeeOn, obligationName } from "@/lib/ledger";
import type { Obligation } from "@/lib/ledger";
import { formatPesos, methodLabel } from "@/lib/money";
import type { PayTarget } from "@/lib/pay-target";
import { markOf } from "@/lib/plan-rows";
import type { PlanView, TrackMark } from "@/lib/plan-rows";
import UndoButton from "./undo-button";

type Props = {
  view: PlanView;
  target: PayTarget;
  today: string;
  paymentCount: number | null;
  amountLine: string;
};

const LEGEND: { s: Exclude<TrackMark, "">; label: string }[] = [
  { s: "paid", label: "A tiempo" },
  { s: "slow", label: "Con retraso" },
  { s: "late", label: "Vencido" },
  { s: "next", label: "Sigue" },
];

function Swatch({ s }: { s: Exclude<TrackMark, ""> }) {
  if (s === "slow") {
    return (
      <i
        className="rm-bar"
        aria-hidden="true"
        style={{ background: "linear-gradient(0deg, var(--t-warning-solid) 0 40%, var(--t-success-solid) 40%)" }}
      />
    );
  }
  if (s === "next") {
    return <i className="rm-bar" aria-hidden="true" style={{ background: "var(--brand-tint)" }} />;
  }
  return <i className="rm-bar" data-s={s} aria-hidden="true" />;
}

/** The pay sheet must offer the row's obligation even when the target left it out. */
function targetWith(target: PayTarget, o: Obligation): PayTarget {
  if (target.options.some((option) => option.dueDate === o.dueDate)) return target;
  return { ...target, options: [...target.options, o] };
}

function paidOn(o: Obligation): string {
  return o.paidAt === null ? "" : formatInAppTZ(o.paidAt, "d MMM");
}

function overdueText(days: number): string {
  return days === 1 ? "Venció ayer" : `Venció hace ${days} días`;
}

/**
 * Every payment of the plan in one component, for any frequency. The track
 * is the whole plan at a glance; the rows are the ones the customer is
 * working on, with the older and the later ones behind their own buttons.
 */
export default function PaymentPlan({ view, target, today, paymentCount, amountLine }: Props) {
  const [showBefore, setShowBefore] = useState(false);
  const [showAfter, setShowAfter] = useState(false);

  const all = [...view.before, ...view.main, ...view.after];
  const paidCount = all.filter((o) => o.paidAt !== null).length;

  // A plan without numero (monthly, perpetual) is numbered by its position.
  const ordered = [...all].sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
    return (a.numero ?? 0) - (b.numero ?? 0);
  });
  const position = new Map<Obligation, number>(
    ordered.map((o, i): [Obligation, number] => [o, i + 1])
  );

  const trackPaid = view.track.filter((p) => p.s === "paid" || p.s === "slow").length;
  const trackLate = view.track.filter((p) => p.s === "late").length;
  const trackAhead = view.track.length - trackPaid - trackLate;
  const drawn = LEGEND.filter((item) => view.track.some((p) => p.s === item.s));

  function renderRow(o: Obligation) {
    const n = o.numero ?? position.get(o) ?? 0;
    const mark = markOf(o, today);
    const rowTarget = targetWith(target, o);
    let amount = o.owedCentavos;
    let due: ReactNode;
    let actions: ReactNode = null;

    switch (o.state) {
      case "opening":
        amount = o.paidCentavos;
        due = "Pagado antes de usar RentMind";
        break;
      case "settled":
      case "settled-late": {
        amount = o.paidCentavos;
        const parts = [
          `Pagado el ${paidOn(o)}`,
          methodLabel(o.method),
          o.state === "settled-late" ? "con retraso" : null,
        ].filter((part): part is string => part !== null);
        due = parts.join(" · ");
        if (o.paymentId !== null) {
          actions = (
            <span className="inline-flex items-center gap-1">
              <a
                className="rm-link"
                href={`/recibo/${o.paymentId}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Recibo
              </a>
              <UndoButton
                tenantId={target.tenantId}
                paymentId={o.paymentId}
                receipt={o.receiptNumber}
                variant="menu"
              />
            </span>
          );
        }
        break;
      }
      case "partial":
        due = (
          <>
            {`Abonado ${formatPesos(o.paidCentavos)} · faltan ${formatPesos(o.owedCentavos)}`}
            {o.paymentId !== null && (
              <>
                {" · "}
                <UndoButton
                  tenantId={target.tenantId}
                  paymentId={o.paymentId}
                  receipt={o.receiptNumber}
                  variant="link"
                />
              </>
            )}
          </>
        );
        actions = (
          <PayButton target={rowTarget} today={today} initialDueDate={o.dueDate} variant="tonal" />
        );
        break;
      case "overdue": {
        const days = differenceInCalendarDays(parseISO(today), parseISO(o.dueDate));
        const fee = o.lateFeeCentavos > 0 ? 0 : lateFeeOn(target.ledger, o, today);
        due = (
          <>
            <span className="rm-ink-danger">{overdueText(days)}</span>
            {fee > 0 && ` · recargo de ${formatPesos(fee)} disponible`}
          </>
        );
        actions = (
          <PayButton target={rowTarget} today={today} initialDueDate={o.dueDate} variant="tonal" />
        );
        break;
      }
      case "today":
        due = "Vence hoy";
        actions = (
          <PayButton target={rowTarget} today={today} initialDueDate={o.dueDate} variant="tonal" />
        );
        break;
      default:
        due = `Vence el ${formatES(parseISO(o.dueDate), "d 'de' MMMM")}`;
        actions = (
          <PayButton
            target={rowTarget}
            today={today}
            initialDueDate={o.dueDate}
            variant="quiet"
            label="Adelantar pago"
          />
        );
    }

    return (
      <div key={`${o.dueDate}-${n}`} className="rm-pay" data-s={mark}>
        <span className="rm-pay__n">{n}</span>
        <div className="min-w-0">
          <b className="rm-row__name">{obligationName(o, paymentCount)}</b>
          <span className="rm-pay__due rm-muted">{due}</span>
        </div>
        <strong className="rm-pay__amt rm-money">{formatPesos(amount)}</strong>
        <div className="rm-pay__act">{actions}</div>
      </div>
    );
  }

  const beforeLabel =
    view.before.length === 1 ? "Ver el pago anterior" : `Ver ${view.before.length} pagos anteriores`;
  const afterLabel =
    view.after.length === 1 ? "Ver el pago que falta" : `Ver ${view.after.length} pagos que faltan`;

  return (
    <div className="rm-panel">
      <div className="rm-plan__head">
        <h2 className="rm-h2">
          {paymentCount !== null
            ? `${paidCount} de ${paymentCount} pagos hechos`
            : `${paidCount} ${paidCount === 1 ? "pago hecho" : "pagos hechos"}`}
        </h2>
        <span className="rm-muted">{amountLine}</span>
      </div>

      <div
        className="rm-track"
        data-long={view.track.length > 60 ? "" : undefined}
        role="img"
        aria-label={`${trackPaid} pagados, ${trackLate} vencidos, ${trackAhead} por venir`}
      >
        {view.track.map((p, i) => (
          <i key={`${p.key}-${i}`} data-s={p.s} />
        ))}
      </div>

      <ul className="rm-key px-5">
        {drawn.map((item) => (
          <li key={item.s}>
            <Swatch s={item.s} />
            {item.label}
          </li>
        ))}
      </ul>

      {view.before.length > 0 && (
        <button
          type="button"
          className="rm-plan__more"
          data-dir="up"
          aria-expanded={showBefore}
          onClick={() => setShowBefore((v) => !v)}
        >
          <RmIcon name="arriba" />
          {showBefore ? "Ocultar" : beforeLabel}
        </button>
      )}
      {showBefore && view.before.map((o) => renderRow(o))}

      {view.main.map((o) => renderRow(o))}

      {view.after.length > 0 && (
        <button
          type="button"
          className="rm-plan__more"
          data-dir="down"
          aria-expanded={showAfter}
          onClick={() => setShowAfter((v) => !v)}
        >
          <RmIcon name="abajo" />
          {showAfter ? "Ocultar" : afterLabel}
        </button>
      )}
      {showAfter && view.after.map((o) => renderRow(o))}
    </div>
  );
}
