"use client";

import { useState } from "react";
import { openReminder } from "@/app/(app)/cobranza/actions";
import { RmIcon } from "@/app/_components/icons";
import { useToast } from "@/lib/toast";

const NO_PHONE = "Falta su teléfono. Agrégalo en Editar datos.";
const FAILED = "No pudimos preparar el recordatorio. Vuelve a intentarlo en un momento.";

const VARIANT_CLASS = {
  line: "rm-btn--line",
  quiet: "rm-btn--quiet",
} as const;

export default function RemindButton({
  tenantId,
  hasPhone,
  variant = "line",
}: {
  tenantId: string;
  hasPhone: boolean;
  variant?: "line" | "quiet";
}) {
  const [pending, setPending] = useState(false);
  const { toast } = useToast();

  function handleClick() {
    if (!hasPhone) {
      toast(NO_PHONE, "error");
      return;
    }
    const win = window.open("", "_blank");
    setPending(true);
    openReminder(tenantId)
      .then((result) => {
        if (result.ok && win !== null) {
          win.opener = null;
          win.location.href = result.url;
          return;
        }
        win?.close();
        toast(result.ok ? FAILED : result.error, "error");
      })
      .catch(() => {
        win?.close();
        toast(FAILED, "error");
      })
      .finally(() => setPending(false));
  }

  return (
    <button
      type="button"
      className={`rm-btn ${VARIANT_CLASS[variant]}`}
      aria-disabled={hasPhone ? undefined : true}
      data-tip={hasPhone ? undefined : NO_PHONE}
      disabled={pending}
      onClick={handleClick}
    >
      <RmIcon name="chat" />
      {pending ? "Abriendo…" : "Recordar"}
    </button>
  );
}
