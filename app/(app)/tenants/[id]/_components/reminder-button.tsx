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
        toast(
          result.error ?? "No pudimos preparar el recordatorio. Vuelve a intentarlo en un momento.",
          "error"
        );
      }
    });
  }

  if (!hasPhone) {
    return (
      <button
        type="button"
        disabled
        title="Falta su teléfono. Agrégalo en Editar para poder enviarle recordatorios por WhatsApp."
        className="inline-flex items-center gap-1.5 text-sm border border-card-border rounded-lg px-3 py-2 text-muted-foreground opacity-50 cursor-not-allowed"
      >
        <IconSend className="h-4 w-4" />
        Recordatorio
        <span className="sr-only">
          {" "}
          (no disponible: falta su teléfono; agrégalo en Editar)
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      title="Abre WhatsApp con un recordatorio de pago ya escrito; tú decides si lo envías"
      className="inline-flex items-center gap-1.5 text-sm border border-card-border rounded-lg px-3 py-2 text-foreground hover:bg-muted transition-colors disabled:opacity-50"
    >
      <IconSend className="h-4 w-4" />
      {pending ? "Abriendo…" : "Recordatorio"}
    </button>
  );
}
