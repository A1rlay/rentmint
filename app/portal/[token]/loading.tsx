import Logo from "@/app/_components/logo";

/** The portal's own shell with placeholder cards, while the page's data loads. */
export default function PortalLoading() {
  return (
    <div className="min-h-screen bg-muted">
      <div className="bg-card border-b border-card-border px-6 py-4 flex items-center">
        <Logo className="h-9 w-auto" />
      </div>
      <div
        role="status"
        aria-live="polite"
        className="max-w-2xl mx-auto px-4 py-8"
      >
        <span className="sr-only">Cargando tu información…</span>
        <div aria-hidden="true" className="space-y-6 motion-safe:animate-pulse">
          <div className="rm-panel rm-panel--pad flex items-center gap-4">
            <div className="h-16 w-16 rounded-full bg-muted flex-shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-5 w-1/2 rounded bg-muted" />
              <div className="h-4 w-2/3 rounded bg-muted" />
            </div>
          </div>
          <div className="rm-panel rm-panel--pad space-y-3">
            <div className="h-4 w-1/3 rounded bg-muted" />
            <div className="h-7 w-1/2 rounded bg-muted" />
          </div>
          <div className="rm-panel rm-panel--pad space-y-3">
            <div className="h-4 rounded bg-muted" />
            <div className="h-4 rounded bg-muted" />
            <div className="h-4 w-3/4 rounded bg-muted" />
          </div>
        </div>
      </div>
    </div>
  );
}
