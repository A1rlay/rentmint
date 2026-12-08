"use client";

import { useTransition } from "react";
import { verifyPaymentAcknowledgment, rejectPaymentAcknowledgment } from "@/app/(app)/tenants/actions";
import { useToast } from "@/lib/toast";
import { useConfirm } from "@/lib/confirm";

export default function AcknowledgmentReview({
  tenantId,
  year,
  month,
}: {
  tenantId: string;
  year: number;
  month: number;
}) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const { confirm } = useConfirm();

  function handleVerify() {
    startTransition(async () => {
      const result = await verifyPaymentAcknowledgment(tenantId, year, month);
      toast(result.error ?? "Confirmación verificada", result.error ? "error" : "success");
    });
  }

  async function handleReject() {
    const ok = await confirm({
      title: "¿Rechazar esta confirmación?",
      message:
        "Se descarta el aviso de que ya pagó; el pago que tú registraste no cambia. Podrá enviar otra confirmación desde su portal.",
      confirmLabel: "Rechazar confirmación",
      destructive: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await rejectPaymentAcknowledgment(tenantId, year, month);
      toast(result.error ?? "Confirmación rechazada", result.error ? "error" : "info");
    });
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={handleVerify}
        disabled={pending}
        className="text-xs rounded-lg bg-primary text-white px-3 py-1.5 font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
      >
        Verificar
      </button>
      <button
        type="button"
        onClick={handleReject}
        disabled={pending}
        className="text-xs rounded-lg border border-card-border px-3 py-1.5 text-destructive hover:bg-muted transition-colors disabled:opacity-50"
      >
        Rechazar
      </button>
    </div>
  );
}
