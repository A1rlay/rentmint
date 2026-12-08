"use client"; // Error boundaries must be Client Components.

import Link from "next/link";

/**
 * A failed read on /groups or /groups/[id] lands here. It must never look like
 * an empty list: it says the load failed, that nothing was lost, and offers
 * the retry. `unstable_retry` (Next 16.2) re-fetches the segment, which is
 * what a transient database error needs; `reset` would only re-render.
 */
export default function GroupsError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  return (
    <div role="alert" className="max-w-3xl mx-auto app-card p-6 sm:p-8 text-center space-y-4">
      <h1 className="app-title text-2xl text-foreground">No pudimos cargar tus grupos</h1>
      <p className="text-sm text-muted-foreground">
        Fue un problema nuestro al consultar la información; tus grupos y avisos siguen guardados.
        Vuelve a intentarlo en un momento.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={() => unstable_retry()}
          className="inline-flex items-center justify-center min-h-11 rounded-lg bg-primary text-primary-foreground px-5 text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          Reintentar
        </button>
        <Link
          href="/dashboard"
          className="inline-flex items-center justify-center min-h-11 rounded-lg border border-card-border px-4 text-sm font-medium text-foreground hover:bg-muted transition-colors"
        >
          Ir al inicio
        </Link>
      </div>
      {error.digest && (
        <p className="text-xs text-muted-foreground">Referencia para soporte: {error.digest}</p>
      )}
    </div>
  );
}
