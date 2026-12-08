"use client"; // Error boundaries must be Client Components.

import { useEffect } from "react";
import Link from "next/link";
import ErrorState from "@/app/_components/error-state";

/**
 * A failed read on /groups or /groups/[id] lands here. It must never look like
 * an empty list: it says the load failed, that nothing was lost, and offers
 * the retry. `unstable_retry` (Next 16.2) re-fetches the segment, which is
 * what a transient database error needs; `reset` would only re-render.
 *
 * Same panel as every other error boundary (`ErrorState`), so a failure looks
 * and reads the same wherever it happens.
 */
export default function GroupsError({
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
    <div className="py-10">
      <ErrorState
        title="No pudimos cargar tus grupos"
        onRetry={() => unstable_retry()}
        digest={error.digest}
        secondary={
          <Link href="/dashboard" className="text-sm font-medium underline underline-offset-2">
            Ir al inicio
          </Link>
        }
      >
        Tus grupos y avisos siguen guardados, y lo que ya publicaste se sigue viendo en los
        portales: lo que falló fue cargar esta pantalla. Suele resolverse solo; vuelve a
        intentarlo en un momento.
      </ErrorState>
    </div>
  );
}
