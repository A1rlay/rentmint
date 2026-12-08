import localFont from "next/font/local";

/**
 * The public face's typeface pairing.
 *
 * Both are loaded with next/font/local from the woff2 files in ./font-files
 * (see node_modules/next/dist/docs/01-app/03-api-reference/02-components/font.md).
 * They used to come from next/font/google, which downloads the faces from
 * Google DURING THE BUILD: a production deploy of unchanged code failed on
 * exactly that fetch ("next/font/google queries have exactly one entry" on
 * every Fraunces face). With the files in the repo the build needs no
 * network, no request ever leaves for Google, and the generated @font-face
 * still carries a size-adjusted fallback so the swap causes no layout shift.
 *
 * Both files are the variable `latin` subset (SIL Open Font License), which
 * covers every Spanish letter and mark: á é í ó ú ñ ü ¿ ¡ and their capitals.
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
export const inter = localFont({
  src: "./font-files/inter-latin.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  variable: "--font-inter",
  adjustFontFallback: "Arial",
});

export const fraunces = localFont({
  src: "./font-files/fraunces-latin.woff2",
  weight: "500 700",
  style: "normal",
  display: "swap",
  variable: "--font-fraunces",
  adjustFontFallback: "Times New Roman",
});

/** Put this on the outermost element of any public-face page. */
export const marketingFontVars = `${inter.variable} ${fraunces.variable}`;
