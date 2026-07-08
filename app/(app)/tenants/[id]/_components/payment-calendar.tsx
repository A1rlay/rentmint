"use client";

import { useActionState, useOptimistic, useTransition } from "react";
import Link from "next/link";
import {
  markPaymentPaid,
  unmarkPayment,
} from "@/app/(app)/tenants/actions";
import {
  dueDateFor,
  computeLateFee,
  isLateFeeDue,
  wasOnTime,
  formatMXN,
  todayMX,
  parseISO,
  format,
} from "@/lib/dates";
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
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
];

type CellState = "paid-on-time" | "paid-late" | "unpaid-overdue" | "unpaid-upcoming" | "future";

function getCellState(
  period: Period,
  payment: RentPayment | undefined,
  dueDate: string,
  today: string
): CellState {
  const todayStr = today;
  if (payment?.paidAt) {
    return wasOnTime(dueDate, new Date(payment.paidAt))
      ? "paid-on-time"
      : "paid-late";
  }
  if (dueDate <= todayStr) return "unpaid-overdue";
  return "unpaid-upcoming";
}

const stateClasses: Record<CellState, string> = {
  "paid-on-time":
    "bg-green-100 border-green-300 text-green-800 hover:bg-green-200",
  "paid-late":
    "bg-orange-100 border-orange-300 text-orange-800 hover:bg-orange-200",
  "unpaid-overdue":
    "bg-red-100 border-red-300 text-red-700 hover:bg-red-200 cursor-pointer",
  "unpaid-upcoming":
    "bg-muted border-card-border text-foreground hover:bg-slate-100 cursor-pointer",
  future: "bg-muted border-card-border text-muted-foreground opacity-50",
};

const stateIcons: Record<CellState, string> = {
  "paid-on-time": "✓",
  "paid-late": "✓",
  "unpaid-overdue": "!",
  "unpaid-upcoming": "–",
  future: "–",
};

export default function PaymentCalendar({
  tenantId,
  tenant,
  periods,
  paymentMap,
}: Props) {
  const today = todayMX();

  // Group periods by year for display
  const byYear = new Map<number, Period[]>();
  for (const p of [...periods].reverse()) {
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
              const state = getCellState(period, payment, dueDate, today);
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
                  rentAmountCentavos={tenant.rentAmountCentavos}
                  lateFeeAmountCentavos={lateFeeAmount}
                  lateFeePercent={tenant.lateFeePercent ?? "0"}
                  lateFeeGraceDays={tenant.lateFeeGraceDays ?? 0}
                />
              );
            })}
          </div>
        </div>
      ))}

      {/* Legend */}
      <div className="flex flex-wrap gap-3 pt-2 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-green-200 border border-green-300" />
          <span className="text-muted-foreground">Pagado a tiempo</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-orange-200 border border-orange-300" />
          <span className="text-muted-foreground">Pagado con retraso</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-red-200 border border-red-300" />
          <span className="text-muted-foreground">Vencido sin pagar</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-muted border border-card-border" />
          <span className="text-muted-foreground">Pendiente</span>
        </div>
      </div>
    </div>
  );
}

type CellProps = {
  tenantId: string;
  period: Period;
  dueDate: string;
  state: CellState;
  payment: RentPayment | undefined;
  rentAmountCentavos: number;
  lateFeeAmountCentavos: number;
  lateFeePercent: string;
  lateFeeGraceDays: number;
};

function CalendarCell({
  tenantId,
  period,
  dueDate,
  state,
  payment,
  rentAmountCentavos,
  lateFeeAmountCentavos,
  lateFeePercent,
  lateFeeGraceDays,
}: CellProps) {
  const [pending, startTransition] = useTransition();
  const today = todayMX();

  const isLate = isLateFeeDue(dueDate, lateFeeGraceDays);
  const expectedWithFee =
    state === "unpaid-overdue" && isLate
      ? rentAmountCentavos + lateFeeAmountCentavos
      : rentAmountCentavos;

  function handleMarkPaid() {
    const fd = new FormData();
    startTransition(async () => {
      await markPaymentPaid(tenantId, period.year, period.month, null, fd);
    });
  }

  function handleUnmark() {
    startTransition(async () => {
      await unmarkPayment(tenantId, period.year, period.month);
    });
  }

  const isPaid = state === "paid-on-time" || state === "paid-late";

  return (
    <div
      className={`relative rounded-lg border p-3 text-center transition-colors ${stateClasses[state]} ${pending ? "opacity-50 pointer-events-none" : ""}`}
    >
      <p className="text-xs font-semibold">{MONTH_NAMES_ES[period.month - 1]}</p>
      <p className="text-lg font-bold">{stateIcons[state]}</p>

      {/* Tooltip-like bottom info */}
      {state === "unpaid-overdue" && isLate && (
        <p className="text-xs mt-0.5 font-medium">
          +{formatMXN(lateFeeAmountCentavos)}
        </p>
      )}

      {/* Actions */}
      {!isPaid && state !== "future" && (
        <button
          type="button"
          onClick={handleMarkPaid}
          disabled={pending}
          className="mt-1 text-xs underline underline-offset-2 text-current opacity-70 hover:opacity-100"
        >
          Cobrar
        </button>
      )}

      {isPaid && (
        <button
          type="button"
          onClick={handleUnmark}
          disabled={pending}
          className="mt-1 text-xs underline underline-offset-2 text-current opacity-70 hover:opacity-100"
        >
          Revertir
        </button>
      )}

      {/* Link to detail */}
      <Link
        href={`/tenants/${tenantId}/payments/${period.year}/${period.month}`}
        className="absolute inset-0"
        aria-label={`Ver detalle ${MONTH_NAMES_ES[period.month - 1]} ${period.year}`}
        tabIndex={-1}
      />
    </div>
  );
}
