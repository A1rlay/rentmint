"use client";

import { useState } from "react";
import PaymentSheet, { type SheetReport } from "@/app/(app)/_components/payment-sheet";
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
  const [open, setOpen] = useState(false);

  if (target.options.length === 0) return null;

  const classes = ["rm-btn", VARIANT_CLASS[variant], className].filter(Boolean).join(" ");

  return (
    <>
      <button type="button" className={classes} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && (
        <PaymentSheet
          target={target}
          today={today}
          initialDueDate={initialDueDate}
          report={report}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
