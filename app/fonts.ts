import localFont from "next/font/local";

/**
 * Reddit Sans: the face of every screen. app/globals.css maps `--font-sans`
 * to `--font-reddit`, so the app's type and headings resolve to it.
 *
 * Loaded with next/font/local from the woff2 file in ./font-files
 * (see node_modules/next/dist/docs/01-app/03-api-reference/02-components/font.md).
 * The file is the variable `latin` subset (SIL Open Font License), which covers
 * every Spanish letter and mark, so the build needs no network.
 */
export const reddit = localFont({
  src: "./font-files/reddit-sans-latin.woff2",
  weight: "200 900",
  style: "normal",
  display: "swap",
  variable: "--font-reddit",
  adjustFontFallback: "Arial",
  declarations: [
    { prop: "ascent-override", value: "96%" },
    { prop: "descent-override", value: "22%" },
    { prop: "line-gap-override", value: "0%" },
  ],
});
