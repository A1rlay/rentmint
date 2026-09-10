import Link from "next/link";
import Logo from "@/app/_components/logo";

/**
 * The public header. A server component: its one piece of behaviour — the
 * condensed state once the page has scrolled — is driven by an
 * IntersectionObserver in <PublicScripts />, watching the sentinel below,
 * so no React state and no hydration bundle is needed for it.
 */
export function MarketingHeader() {
  return (
    <>
      <div id="mk-scroll-sentinel" aria-hidden="true" className="absolute top-0 h-px w-px" />
      {/* suppressHydrationWarning: the scroll observer in public-scripts.tsx
          may set data-stuck before React hydrates. */}
      <header
        id="mk-header"
        className="mk-header"
        data-stuck="false"
        suppressHydrationWarning
      >
        <div className="mk-container mk-header__inner">
          {/* The mark is only 31px wide at h-8, so the link needs its own
              padding to reach a 44px target — the logo cannot supply it. */}
          <Link
            href="/"
            className="flex items-center rounded-md -ml-2 px-2"
            aria-label="RentMind, inicio"
          >
            <Logo className="h-8 w-auto sm:h-9" />
          </Link>

          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Principal">
            <a href="#verticales" className="mk-navlink mk-navlink--wide">
              Para quién
            </a>
            <a href="#como-funciona" className="mk-navlink mk-navlink--wide">
              Cómo funciona
            </a>
            <Link href="/login" className="mk-navlink">
              Iniciar sesión
            </Link>
            <Link href="/signup" className="mk-btn mk-btn--primary ml-1">
              Crear cuenta
            </Link>
          </nav>
        </div>
      </header>
    </>
  );
}

export function MarketingFooter({ year }: { year: number }) {
  return (
    <footer className="border-t border-line">
      <div className="mk-container py-10 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Logo className="h-7 w-auto" />
          <p className="mk-fine">© {year} RentMind · Hecho para México</p>
        </div>
        <nav className="flex flex-wrap items-center gap-x-5 gap-y-2" aria-label="Pie de página">
          <a href="#verticales" className="mk-fine mk-link">Para quién</a>
          <a href="#como-funciona" className="mk-fine mk-link">Cómo funciona</a>
          <Link href="/login" className="mk-fine mk-link">Iniciar sesión</Link>
          <Link href="/signup" className="mk-fine mk-link">Crear cuenta</Link>
        </nav>
      </div>
    </footer>
  );
}
