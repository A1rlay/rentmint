"use client";

import { useTransition } from "react";
import Link from "next/link";
import { markPaymentPaid, unmarkPayment } from "@/app/(app)/tenants/actions";
import {
  dueDateFor,
  computeLateFee,
  isLateFeeDue,
  wasOnTime,
  formatMXN,
  todayMX,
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
                  rentAmountCentavos={tenant.rentAmountCentavos}
                  lateFeeAmountCentavos={lateFeeAmount}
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
  lateFeeGraceDays: number;
};

const stateBg: Record<CellState, string> = {
  "paid-on-time": "bg-green-100 border-green-300",
  "paid-late":    "bg-orange-100 border-orange-300",
  "unpaid-overdue":  "bg-red-50 border-red-300",
  "unpaid-upcoming": "bg-muted border-card-border",
  future:            "bg-muted border-card-border opacity-50",
};

const stateIcon: Record<CellState, string> = {
  "paid-on-time":    "✓",
  "paid-late":       "✓",
  "unpaid-overdue":  "!",
  "unpaid-upcoming": "–",
  future:            "–",
};

const stateIconColor: Record<CellState, string> = {
  "paid-on-time":    "text-green-700",
  "paid-late":       "text-orange-700",
  "unpaid-overdue":  "text-red-600",
  "unpaid-upcoming": "text-muted-foreground",
  future:            "text-muted-foreground",
};

function CalendarCell({
  tenantId,
  period,
  dueDate,
  state,
  payment,
  rentAmountCentavos,
  lateFeeAmountCentavos,
  lateFeeGraceDays,
}: CellProps) {
  const [pending, startTransition] = useTransition();
  const isLate = isLateFeeDue(dueDate, lateFeeGraceDays);
  const isPaid = state === "paid-on-time" || state === "paid-late";
  const isFuture = state === "future";
  const monthLabel = MONTH_NAMES_ES[period.month - 1];

  function handleMarkPaid(e: React.MouseEvent) {
    e.preventDefault();
    startTransition(async () => {
      await markPaymentPaid(tenantId, period.year, period.month, null, new FormData());
    });
  }

  function handleUnmark(e: React.MouseEvent) {
    e.preventDefault();
    startTransition(async () => {
      await unmarkPayment(tenantId, period.year, period.month);
    });
  }

  return (
    <div
      className={`rounded-xl border flex flex-col overflow-hidden transition-opacity ${stateBg[state]} ${pending ? "opacity-50 pointer-events-none" : ""}`}
    >
      {/* Top: month + icon — clicking navigates to detail */}
      <Link
        href={`/tenants/${tenantId}/payments/${period.year}/${period.month}`}
        className="flex flex-col items-center pt-3 pb-2 px-2 hover:opacity-80 transition-opacity"
      >
        <span className="text-xs font-semibold text-foreground">{monthLabel}</span>
        <span className={`text-xl font-bold mt-0.5 ${stateIconColor[state]}`}>
          {stateIcon[state]}
        </span>
        {state === "unpaid-overdue" && isLate && lateFeeAmountCentavos > 0 && (
          <span className="text-xs text-red-600 font-medium mt-0.5">
            +{formatMXN(lateFeeAmountCentavos)}
          </span>
        )}
      </Link>

      {/* Bottom: action button */}
      {!isFuture && (
        <div className="border-t border-black/5 px-2 py-1.5">
          {!isPaid ? (
            <button
              type="button"
              onClick={handleMarkPaid}
              disabled={pending}
              className="w-full text-xs font-semibold rounded-md py-1 bg-primary text-white hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {pending ? "…" : "Cobrar"}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleUnmark}
              disabled={pending}
              className="w-full text-xs font-medium rounded-md py-1 bg-black/5 text-foreground hover:bg-black/10 transition-colors disabled:opacity-50"
            >
              {pending ? "…" : "Revertir"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
