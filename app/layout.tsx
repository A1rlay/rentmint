import type { Metadata } from "next";
import "./globals.css";
import { marketingFontVars } from "@/app/_components/marketing/fonts";

export const metadata: Metadata = {
  title: "RentMind",
  description: "Gestión de arrendamientos",
};


export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning: <PublicScripts /> stamps `.mk-js` on <html>
    // synchronously, before React hydrates, so the client element legitimately
    // carries a class the server HTML does not. Without this the dev overlay
    // reports a hydration mismatch on every public page load, which trains the
    // team to ignore the overlay — and it is not deep, so a real mismatch
    // anywhere inside still surfaces. See
    // node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md
    // ("Fixing it with an inline script", step 3).
    <html lang="es" className="h-full" suppressHydrationWarning>
      {/* The typeface pairing is loaded at the root, not per-page: globals.css
          already resolves --font-sans from --font-inter, so without this the
          authenticated app silently fell back to system-ui while only the
          landing page had real type. */}
      <body
        className={`${marketingFontVars} min-h-full flex flex-col bg-background text-foreground`}
      >
        {children}
      </body>
    </html>
  );
}
