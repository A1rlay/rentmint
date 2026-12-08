"use client"; // Error boundaries must be Client Components.

import { useEffect } from "react";
import Logo from "@/app/_components/logo";
import ErrorState from "@/app/_components/error-state";

/**
 * The customer-facing failure screen. Without it a database hiccup showed
 * Next's default English error page to someone who was sent this link over
 * WhatsApp. It must not read as "you have no payments".
 */
export default function PortalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="min-h-screen bg-muted">
      <div className="bg-card border-b border-card-border px-6 py-4 flex items-center">
        <Logo className="h-9 w-auto" />
      </div>
      <div className="px-4 py-10">
        <ErrorState
          title="No pudimos cargar tu información"
          onRetry={() => unstable_retry()}
          digest={error.digest}
        >
          Ocurrió un error de nuestro lado al consultar tus pagos. No significa
          que no tengas registros. Intenta de nuevo en un momento; si el
          problema continúa, avisa a quien te compartió este enlace.
        </ErrorState>
      </div>
    </div>
  );
}
