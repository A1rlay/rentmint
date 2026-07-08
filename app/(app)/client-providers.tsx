"use client";

import { ToastProvider } from "@/lib/toast";
import { ConfirmProvider } from "@/lib/confirm";

export default function ClientProviders({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ToastProvider>
      <ConfirmProvider>{children}</ConfirmProvider>
    </ToastProvider>
  );
}
