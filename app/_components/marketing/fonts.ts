import { Fraunces, Inter } from "next/font/google";

/**
 * The public face's typeface pairing.
 *
 * Both are self-hosted at build time by next/font (see
 * node_modules/next/dist/docs/01-app/03-api-reference/02-components/font.md):
 * the CSS and the font files are emitted as static assets, no request ever
 * leaves for Google, and the generated @font-face carries a size-adjusted
 * local fallback so swapping in the real face causes no layout shift.
 *
 * `variable` (not `className`) because two families share this subtree: we
 * expose them as custom properties and let app/landing.css decide which
 * element gets which. `--font-inter` is deliberately the same name
 * app/globals.css already expects for `--font-sans`.
 *
 * Fraunces — a contemporary Scotch-roman. It carries the headlines because a
 * serif is what a contract, a receipt and a ledger are set in; it reads as
 * institutional rather than as a startup.
 *
 * Inter — everything else, and every peso amount. Its tabular figures are why
 * columns of money line up.
 */
export const inter = Inter({
  subsets: ["latin", "latin-ext"],
  display: "swap",
  variable: "--font-inter",
});

export const fraunces = Fraunces({
  subsets: ["latin", "latin-ext"],
  display: "swap",
  variable: "--font-fraunces",
  weight: ["500", "600", "700"],
});

/** Put this on the outermost element of any public-face page. */
export const marketingFontVars = `${inter.variable} ${fraunces.variable}`;
