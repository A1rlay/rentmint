/**
 * Shown inside the authenticated shell (header and tab bar stay put) while a
 * page's data is on its way. Every page in this group is rendered on demand,
 * and without a loading boundary a dynamic route is not prefetched and a tap
 * gives no feedback until the server answers
 * (node_modules/next/dist/docs/01-app/02-guides/prefetching.md).
 *
 * Deliberately shapeless enough to precede the list, a customer and the
 * reports alike: a title, a summary card, a few rows.
 */
export default function AppLoading() {
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <span className="sr-only">Cargando…</span>
      <div aria-hidden="true" className="space-y-6 motion-safe:animate-pulse">
        <div className="space-y-2">
          <div className="h-8 w-48 rounded-lg bg-muted" />
          <div className="h-4 w-32 rounded bg-muted" />
        </div>
        <div className="rm-panel rm-panel--pad space-y-3">
          <div className="h-4 w-40 rounded bg-muted" />
          <div className="h-2.5 rounded-full bg-muted" />
          <div className="h-4 w-56 rounded bg-muted" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="rm-panel rm-panel--pad space-y-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-full bg-muted flex-shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-2/3 rounded bg-muted" />
                  <div className="h-3 w-1/2 rounded bg-muted" />
                </div>
              </div>
              <div className="h-4 rounded bg-muted" />
              <div className="h-4 w-3/4 rounded bg-muted" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
