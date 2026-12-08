import type { ReactNode } from "react";

/**
 * The one "something failed" panel, shared by every error boundary
 * (`error.tsx`, `global-error.tsx`).
 *
 * It must never be mistaken for an empty state: an owner who sees "no
 * customers" after a failed query assumes their records are gone. So it is
 * announced (`role="alert"`), carries the danger tone, says in words that this
 * is a failure and not an absence of data, and always offers a retry.
 *
 * No directive: it has no hooks, so it renders wherever it is imported — in
 * practice only from Client Components, which is why `onRetry` may be a
 * function.
 */
export default function ErrorState({
  title = "No pudimos cargar esta página",
  children,
  onRetry,
  digest,
  secondary,
}: {
  title?: string;
  children?: ReactNode;
  onRetry: () => void;
  /** Server-side error id (`error.digest`), shown so it can be quoted to support. */
  digest?: string;
  secondary?: ReactNode;
}) {
  return (
    <div
      role="alert"
      data-tone="danger"
      className="tone-surface mx-auto w-full max-w-md rounded-2xl border p-6 space-y-4"
    >
      <div className="space-y-1.5">
        <h1 className="text-base font-semibold">{title}</h1>
        <p className="text-sm">
          {children ??
            "Tu información sigue guardada: lo que falló fue cargarla, no es que falten registros. Suele resolverse solo; vuelve a intentarlo en un momento."}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center justify-center rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold hover:opacity-90 transition-opacity focus:outline-none focus:ring-2 focus:ring-primary"
        >
          Reintentar
        </button>
        {secondary}
      </div>
      {digest && (
        <p className="text-xs tnum opacity-80">
          Si lo reportas, incluye este código: {digest}
        </p>
      )}
    </div>
  );
}
