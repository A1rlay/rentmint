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
      if (result.ok) toast(`${name} restaurado al panel principal`);
    });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      className="text-sm border border-card-border rounded-lg px-3 py-1.5 text-foreground hover:bg-muted transition-colors disabled:opacity-50"
    >
      {pending ? "Restaurando…" : "Restaurar"}
    </button>
  );
}
