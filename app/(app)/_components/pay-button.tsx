"use client";

import { useOpenPayment } from "@/app/(app)/_components/payment-sheet-host";
import type { SheetReport } from "@/app/(app)/_components/payment-sheet";
import type { PayTarget } from "@/lib/pay-target";

const VARIANT_CLASS = {
  primary: "rm-btn--primary",
  tonal: "rm-btn--tonal",
  quiet: "rm-btn--quiet",
} as const;

export default function PayButton({
  target,
  today,
  initialDueDate,
  report,
  label = "Registrar pago",
  variant = "tonal",
  className,
}: {
  target: PayTarget;
  today: string;
  initialDueDate?: string;
  report?: SheetReport;
  label?: string;
  variant?: "primary" | "tonal" | "quiet";
  className?: string;
}) {
  const openPayment = useOpenPayment();

  if (target.options.length === 0) return null;

  const classes = ["rm-btn", VARIANT_CLASS[variant], className].filter(Boolean).join(" ");

  return (
    <button
      type="button"
      className={classes}
      onClick={() => openPayment({ target, today, initialDueDate, report })}
    >
      {label}
    </button>
  );
}
