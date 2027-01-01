"use client"; // Error boundaries must be Client Components.

import { useEffect } from "react";
import "./globals.css";
import { marketingFontVars } from "@/app/_components/marketing/fonts";
import { THEME_STORAGE_KEY } from "@/app/_components/theme";
import ErrorState from "@/app/_components/error-state";

/**
 * Last resort: an error in the root layout, or one no nested `error.tsx`
 * caught (the sign-in pages, /pendiente, the landing page). It REPLACES the
 * root layout, so it brings its own <html>, <body>, stylesheet and fonts
 * (node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md,
 * "Global Error"). `metadata` is not available here; React's <title> is.
 */
export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  // The root layout's pre-paint script set `data-theme` on the <html> this
  // component has just replaced. Put the stored choice back on the new one;
  // with nothing stored the palette follows the system, which is the default.
  useEffect(() => {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === "light" || stored === "dark") {
        document.documentElement.setAttribute("data-theme", stored);
      }
    } catch {
      // Storage blocked: the system palette applies.
    }
  }, []);

  return (
    <html
      lang="es"
      className={`${marketingFontVars} h-full`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <title>Problema al cargar · RentMind</title>
        <div className="min-h-screen flex items-center justify-center bg-muted px-4 py-10">
          <ErrorState
            title="RentMind no pudo abrir esta página"
            onRetry={() => unstable_retry()}
            digest={error.digest}
          >
            Fue un problema de nuestro lado y tu información sigue guardada.
            Vuelve a intentarlo en un momento; si no se resuelve, cierra esta
            pestaña y entra de nuevo.
          </ErrorState>
        </div>
      </body>
    </html>
  );
}
