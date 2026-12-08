"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { unmarkPayment } from "@/app/(app)/tenants/actions";
import {
  dueDateFor,
  computeLateFee,
  isLateFeeDue,
  wasOnTime,
  formatMXN,
  todayMX,
} from "@/lib/dates";
import { useToast } from "@/lib/toast";
import { useConfirm } from "@/lib/confirm";
import PayModal from "./pay-modal";
import type { RentPayment, Tenant } from "@/lib/db";

type Period = { year: number; month: number };
type PaymentMapRaw = Record<string, RentPayment>;

type Props = {
  tenantId: string;
  tenant: Tenant;
  periods: Period[];
  paymentMap: PaymentMapRaw;
};

const MONTH_NAMES_ES = [
  "Ene","Feb","Mar","Abr","May","Jun",
  "Jul","Ago","Sep","Oct","Nov","Dic",
];

/** How many periods to reveal at a time. Mirrors installment-list.tsx. */
const PAGE = 10;

type CellState = "paid-on-time" | "paid-late" | "unpaid-overdue" | "unpaid-upcoming";

function getCellState(
  payment: RentPayment | undefined,
  dueDate: string,
  today: string
): CellState {
  if (payment?.paidAt) {
    return wasOnTime(dueDate, new Date(payment.paidAt)) ? "paid-on-time" : "paid-late";
  }
  if (dueDate <= today) return "unpaid-overdue";
  return "unpaid-upcoming";
}

export default function PaymentCalendar({ tenantId, tenant, periods, paymentMap }: Props) {
  const today = todayMX();
  // A tenant since 2019 has 94 of these. Rendering all of them produced a wall
  // of cells nobody scrolls to the end of and a lot of DOM to pay for on a
  // phone. Same PAGE, same button copy and same reset as installment-list.tsx
  // — one schedule idea should not have two interactions.
  const [visible, setVisible] = useState(PAGE);

  // Newest first, then take a page. Grouping happens AFTER slicing so a year
  // heading only exists when that year still has a cell under it.
  const ordered = useMemo(() => [...periods].reverse(), [periods]);
  const shown = ordered.slice(0, visible);
  const remaining = ordered.length - shown.length;

  const byYear = new Map<number, Period[]>();
  for (const p of shown) {
    if (!byYear.has(p.year)) byYear.set(p.year, []);
    byYear.get(p.year)!.push(p);
  }

  return (
    <div className="space-y-6">
      {Array.from(byYear.entries()).map(([year, yearPeriods]) => (
        <div key={year} className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">{year}</h3>
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
            {yearPeriods.map((period) => {
              const key = `${period.year}-${period.month}`;
              const payment = paymentMap[key];
              const dueDate = dueDateFor(tenant.rentSince, period.year, period.month);
              const state = getCellState(payment, dueDate, today);
              const lateFeeAmount = computeLateFee(
                tenant.rentAmountCentavos,
                tenant.lateFeePercent ?? "0"
              );

              return (
                <CalendarCell
                  key={key}
                  tenantId={tenantId}
                  period={period}
                  dueDate={dueDate}
                  state={state}
                  payment={payment}
                  tenant={tenant}
                  lateFeeAmountCentavos={lateFeeAmount}
                  lateFeeGraceDays={tenant.lateFeeGraceDays ?? 0}
                />
              );
            })}
          </div>
        </div>
      ))}

      {remaining > 0 && (
        <button
          type="button"
          onClick={() => setVisible((v) => v + PAGE)}
          className="w-full rounded-lg border border-card-border px-4 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          Ver {Math.min(PAGE, remaining)} pagos más · {remaining} restantes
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

      <div className="flex flex-wrap gap-3 pt-2 text-xs">
        <LegendItem color="legend-dot-paid" label="Pagado a tiempo" />
        <LegendItem color="legend-dot-late" label="Pagado con retraso" />
        <LegendItem color="legend-dot-overdue" label="Vencido sin pagar" />
        <LegendItem color="bg-muted border-card-border" label="Pendiente" />
      </div>
    </div>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={`w-3 h-3 rounded border ${color}`} />
      <span className="text-muted-foreground">{label}</span>
    </div>
  );
}

type CellProps = {
  tenantId: string;
  period: Period;
  dueDate: string;
  state: CellState;
  payment: RentPayment | undefined;
  tenant: Tenant;
  lateFeeAmountCentavos: number;
  lateFeeGraceDays: number;
};

const stateBg: Record<CellState, string> = {
  "paid-on-time":    "cell-paid",
  "paid-late":       "cell-late",
  "unpaid-overdue":  "cell-overdue",
  "unpaid-upcoming": "cell-upcoming",
};

const stateIcon: Record<CellState, string> = {
  "paid-on-time":    "✓",
  "paid-late":       "✓",
  "unpaid-overdue":  "!",
  "unpaid-upcoming": "–",
};

/** What the glyph and the fill colour mean, for anything that cannot see them. */
const stateLabel: Record<CellState, string> = {
  "paid-on-time":    "pagado a tiempo",
  "paid-late":       "pagado con retraso",
  "unpaid-overdue":  "vencido sin pagar",
  "unpaid-upcoming": "pendiente",
};

function CalendarCell({
  tenantId,
  period,
  dueDate,
  state,
  payment,
  tenant,
  lateFeeAmountCentavos,
  lateFeeGraceDays,
}: CellProps) {
  const [pending, startTransition] = useTransition();
  const [showPayModal, setShowPayModal] = useState(false);
  const { toast } = useToast();
  const { confirm } = useConfirm();

  const isLate = isLateFeeDue(dueDate, lateFeeGraceDays);
  const isPaid = state === "paid-on-time" || state === "paid-late";
  const monthLabel = MONTH_NAMES_ES[period.month - 1];

  // B5: show late fee on paid-late cells too
  const showLateFee =
    (state === "unpaid-overdue" && isLate && lateFeeAmountCentavos > 0) ||
    (state === "paid-late" && Number(payment?.lateFeeAmountCentavos) > 0);

  const lateFeeDisplay =
    state === "paid-late"
      ? Number(payment?.lateFeeAmountCentavos ?? 0)
      : lateFeeAmountCentavos;

  async function handleUnmark() {
    const ok = await confirm({
      title: `¿Revertir el pago de ${monthLabel} ${period.year}?`,
      message: payment?.receiptNumber
        ? // The server refuses this one; say so before asking, not after.
          `Este mes ya tiene el recibo ${payment.receiptNumber}, y un pago con recibo no se puede revertir. Si continúas, no cambiará nada.`
        : "El mes volverá a quedar como pendiente y se borrarán la fecha y el monto cobrado que registraste. Si después emites un recibo para este mes, ya no podrás revertirlo.",
      confirmLabel: "Revertir pago",
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const res = await unmarkPayment(tenantId, period.year, period.month);
      if (!res.ok) {
        toast(
          res.error ?? "No pudimos revertir el pago. Actualiza la página e inténtalo de nuevo.",
          "error"
        );
        return;
      }
      toast(`Pago de ${monthLabel} ${period.year} revertido: el mes volvió a pendiente.`, "info");
    });
  }

  return (
    <>
      <div
        className={`app-cell flex flex-col overflow-hidden ${stateBg[state]} ${pending ? "opacity-50 pointer-events-none" : ""}`}
      >
        {/* The month plus a glyph reads as "Ene ✓" to a screen reader, which
            says nothing about what happened. The colour is not available to it
            at all, so the state has to be in the name. */}
        <Link
          href={`/tenants/${tenantId}/payments/${period.year}/${period.month}`}
          aria-label={`${monthLabel} ${period.year}: ${stateLabel[state]}`}
          className="flex flex-col items-center pt-3 pb-2 px-2 hover:opacity-80 transition-opacity"
        >
          <span
            aria-hidden="true"
            className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {monthLabel}
          </span>
          <span aria-hidden="true" className="text-lg font-bold mt-0.5 leading-none">
            {stateIcon[state]}
          </span>
          {showLateFee && (
            <span className="text-xs font-medium mt-0.5">
              +{formatMXN(lateFeeDisplay)}
            </span>
          )}
        </Link>

        <div className="border-t border-tone-line px-2 py-1.5">
          {!isPaid ? (
            <button
              type="button"
              onClick={() => setShowPayModal(true)}
              disabled={pending}
              className="w-full text-xs font-semibold rounded-lg py-1.5 bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {pending ? "…" : "Cobrar"}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleUnmark}
              disabled={pending}
              className="w-full text-xs font-medium rounded-lg py-1.5 bg-foreground/5 text-foreground hover:bg-foreground/10 transition-colors disabled:opacity-50"
            >
              {pending ? "…" : "Revertir"}
            </button>
          )}
        </div>
      </div>

      {showPayModal && (
        <PayModal
          tenantId={tenantId}
          period={period}
          dueDate={dueDate}
          rentAmountCentavos={tenant.rentAmountCentavos}
          lateFeeAmountCentavos={lateFeeAmountCentavos}
          isLate={isLate}
          onClose={() => setShowPayModal(false)}
          onPaid={() => {
            setShowPayModal(false);
            toast(`Pago de ${monthLabel} ${period.year} registrado`);
          }}
        />
      )}
    </>
  );
}
