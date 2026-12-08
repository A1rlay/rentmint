import type { Metadata } from "next";
import "./globals.css";
import { marketingFontVars } from "@/app/_components/marketing/fonts";
import { themeScript } from "@/app/_components/theme";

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
    // suppressHydrationWarning: two inline scripts legitimately change <html>
    // before React hydrates — the theme script below sets `data-theme`, and
    // <PublicScripts /> stamps `.mk-js` — so the client element carries
    // attributes the server HTML does not. Without this the dev overlay
    // reports a hydration mismatch on every public page load, which trains the
    // team to ignore the overlay — and it is not deep, so a real mismatch
    // anywhere inside still surfaces. The server never renders `data-theme`
    // (it cannot know the device's preference), and no React component ever
    // sets it on <html>, so React has no opinion to reconcile against. See
    // node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md
    // ("Fixing it with an inline script", step 3, and "Themes").
    <html lang="es" className="h-full" suppressHydrationWarning>
      <head>
        {/* Must stay in <head> and stay synchronous: it has to run before the
            first paint. Do not move it to next/script or a client component. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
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
