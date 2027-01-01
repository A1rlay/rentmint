"use client";

import { useTransition } from "react";
import { restoreTenantAction } from "../actions";
import { useToast } from "@/lib/toast";

export default function RestoreButton({ tenantId, name }: { tenantId: string; name: string }) {
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();

  function handleClick() {
    startTransition(async () => {
      const result = await restoreTenantAction(tenantId);
      if (result.ok) {
        toast(`${name} volvió a tu lista. Su enlace del portal funciona de nuevo si no lo habías revocado.`);
      } else {
        // Without this a refused restore looked exactly like a button that
        // does nothing.
        toast("No pudimos restaurarlo. Actualiza la página e inténtalo de nuevo.", "error");
      }
    });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      className="rm-btn rm-btn--quiet"
    >
      {pending ? "Restaurando…" : "Restaurar"}
    </button>
  );
}
