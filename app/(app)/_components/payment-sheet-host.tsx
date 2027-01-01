"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import PaymentSheet, { type SheetReport } from "@/app/(app)/_components/payment-sheet";
import type { PayTarget } from "@/lib/pay-target";

export type PaymentRequest = {
  target: PayTarget;
  today: string;
  initialDueDate?: string;
  report?: SheetReport;
};

type OpenSheet = { request: PaymentRequest; key: number };

const OpenPaymentContext = createContext<((request: PaymentRequest) => void) | null>(null);

export function PaymentSheetHost({ children }: { children: ReactNode }) {
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const counter = useRef(0);

  const open = useCallback((request: PaymentRequest) => {
    counter.current += 1;
    setSheet({ request, key: counter.current });
  }, []);

  const close = useCallback(() => setSheet(null), []);

  return (
    <OpenPaymentContext.Provider value={open}>
      {children}
      {sheet !== null && (
        <PaymentSheet key={sheet.key} {...sheet.request} onClose={close} />
      )}
    </OpenPaymentContext.Provider>
  );
}

export function useOpenPayment(): (request: PaymentRequest) => void {
  const open = useContext(OpenPaymentContext);
  if (open === null) throw new Error("PaymentSheetHost is missing");
  return open;
}
