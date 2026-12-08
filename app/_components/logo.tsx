import Image from "next/image";

/**
 * The mark, in the ink that suits the ground it sits on.
 *
 *   /logo-light.png — navy ink, for the light palette (paper)
 *   /logo.png       — white line + blue, for the dark palette
 *
 * (The file names describe the THEME, not the artwork: "logo-light" is the
 * dark-coloured mark.)
 *
 * Both images are always rendered and CSS shows one — `.logo-on-light` /
 * `.logo-on-dark` in app/globals.css read the palette's `--logo-on-*` tokens.
 * So the choice needs no JavaScript, is right on the first paint, follows a
 * pinned-light subtree and print automatically, and React renders the same
 * markup in every theme (nothing to hydrate differently). The two files have
 * the same aspect ratio to within half a percent and take the same
 * `className`, so the box does not move when one replaces the other.
 *
 * Cost, stated: the light mark is preloaded (it is above the fold on every
 * page, and light is the default), so a dark-theme visitor downloads it
 * without seeing it. The dark mark is `loading="lazy"`, which browsers skip
 * entirely while it is `display: none` — light-theme visitors pay nothing —
 * and fetch at high priority the moment it is displayed.
 *
 * `alt` is on both, but only one is ever in the accessibility tree:
 * `display: none` removes the other.
 */
/**
 * The mark is never drawn taller than 48px (h-7 … h-12), which is ~46px wide.
 * Without `sizes`, next/image sizes its candidates for the intrinsic 462px
 * slot and a phone downloads a 640px-wide file to paint 46px. With it, the
 * browser picks the 48w candidate (96w/128w on dense screens). Raise this if
 * a call site ever renders the logo larger.
 */
const LOGO_SIZES = "48px";

export default function Logo({ className = "h-11 w-auto" }: { className?: string }) {
  return (
    <>
      <Image
        src="/logo-light.png"
        alt="RentMind"
        width={462}
        height={480}
        className={`logo-on-light ${className}`}
        sizes={LOGO_SIZES}
        preload
      />
      <Image
        src="/logo.png"
        alt="RentMind"
        width={467}
        height={482}
        className={`logo-on-dark ${className}`}
        sizes={LOGO_SIZES}
        loading="lazy"
        fetchPriority="high"
      />
    </>
  );
}
