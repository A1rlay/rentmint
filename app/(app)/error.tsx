"use client"; // Error boundaries must be Client Components.

import { useEffect } from "react";
import Link from "next/link";
import ErrorState from "@/app/_components/error-state";

/**
 * Catches anything thrown while rendering a page of the authenticated app.
 * It sits inside the group's layout, so the header and tab bar survive and
 * the owner can still navigate away.
 *
 * `unstable_retry` (Next 16.2) re-fetches and re-renders the segment — the
 * right recovery for a failed database read. `reset` would only re-render
 * the same failed payload.
 */
export default function AppError({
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
        onRetry={() => unstable_retry()}
        digest={error.digest}
        secondary={
          <Link
            href="/dashboard"
            className="text-sm font-medium underline underline-offset-2"
          >
            Ir al inicio
          </Link>
        }
      />
    </div>
  );
}
