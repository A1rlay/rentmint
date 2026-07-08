"use client";

import { useTransition, useState } from "react";
import { generateInviteLink } from "@/app/(app)/tenants/actions";
import { useToast } from "@/lib/toast";

type Props = {
  tenantId: string;
  currentToken: string | null;
  expiresAt: Date | null;
};

export default function InviteLink({ tenantId, currentToken, expiresAt }: Props) {
  const [pending, startTransition] = useTransition();
  const [token, setToken] = useState(currentToken);
  const [expires, setExpires] = useState(expiresAt);
  const { toast } = useToast();

  const isExpired = expires ? expires < new Date() : true;
  const hasValidLink = token && !isExpired;

  const portalUrl = token
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/portal/${token}`
    : null;

  function handleGenerate() {
    startTransition(async () => {
      const result = await generateInviteLink(tenantId);
      if (result.token) {
        setToken(result.token);
        const exp = new Date();
        exp.setDate(exp.getDate() + 30);
        setExpires(exp);
        toast("Enlace generado. Compártelo con tu inquilino.");
      } else if (result.error) {
        toast(result.error, "error");
      }
    });
  }

  function handleCopy() {
    if (!portalUrl) return;
    navigator.clipboard.writeText(portalUrl).then(() => toast("Enlace copiado"));
  }

  return (
    <div className="bg-card border border-card-border rounded-xl p-5 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold text-foreground">Enlace para inquilino</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            El inquilino puede ver su información sin crear cuenta · válido 30 días
          </p>
        </div>
        <button
          type="button"
          onClick={handleGenerate}
          disabled={pending}
          className="text-xs border border-card-border rounded-lg px-3 py-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50 flex-shrink-0"
        >
          {pending ? "Generando…" : hasValidLink ? "Regenerar" : "Generar enlace"}
        </button>
      </div>

      {hasValidLink && portalUrl && (
        <div className="flex items-center gap-2">
          <input
            readOnly
            value={portalUrl}
            className="flex-1 rounded-lg border border-card-border bg-muted px-3 py-2 text-xs text-muted-foreground min-w-0 truncate"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="flex-shrink-0 text-xs font-semibold px-3 py-2 rounded-lg bg-primary text-white hover:opacity-90 transition-opacity"
          >
            Copiar
          </button>
        </div>
      )}

      {token && isExpired && (
        <p className="text-xs text-yellow-700 bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-2">
          El enlace expiró. Haz clic en "Regenerar" para crear uno nuevo.
        </p>
      )}

      {hasValidLink && expires && (
        <p className="text-xs text-muted-foreground">
          Expira el{" "}
          {expires.toLocaleDateString("es-MX", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </p>
      )}
    </div>
  );
}
