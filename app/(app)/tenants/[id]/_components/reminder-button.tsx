"use client";

import { useTransition } from "react";
import { getWhatsAppReminderUrl } from "@/app/(app)/tenants/actions";
import { useToast } from "@/lib/toast";
import { IconSend } from "@/app/_components/icons";

export default function ReminderButton({
  tenantId,
  hasPhone,
}: {
  tenantId: string;
  hasPhone: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();

  function handleClick() {
    startTransition(async () => {
      const result = await getWhatsAppReminderUrl(tenantId);
      if (result.url) {
        window.open(result.url, "_blank", "noopener,noreferrer");
      } else {
        toast(result.error ?? "Error al generar el recordatorio", "error");
      }
    });
  }

  if (!hasPhone) {
    return (
      <button
        type="button"
        disabled
        title="Agrega un número de teléfono al inquilino para enviar recordatorios"
        className="inline-flex items-center gap-1.5 text-sm border border-card-border rounded-lg px-3 py-2 text-muted-foreground opacity-50 cursor-not-allowed"
      >
        <IconSend className="h-4 w-4" />
        Recordatorio
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      title="Enviar recordatorio de pago por WhatsApp"
      className="inline-flex items-center gap-1.5 text-sm border border-card-border rounded-lg px-3 py-2 text-foreground hover:bg-muted transition-colors disabled:opacity-50"
    >
      <IconSend className="h-4 w-4" />
      {pending ? "Abriendo…" : "Recordatorio"}
    </button>
  );
}
