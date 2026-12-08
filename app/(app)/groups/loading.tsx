/**
 * Shown while /groups or /groups/[id] is fetching. One skeleton for both: a
 * title, a form-sized block and a few rows is what either page settles into,
 * so nothing jumps when the content arrives.
 */
export default function GroupsLoading() {
  return (
    <div role="status" aria-live="polite" className="space-y-6 max-w-3xl mx-auto">
      <span className="sr-only">Cargando tus grupos…</span>
      <div aria-hidden="true" className="space-y-6">
        <div className="skeleton h-5 w-20" />
        <div className="space-y-2">
          <div className="skeleton h-9 w-56" />
          <div className="skeleton h-4 w-72 max-w-full" />
        </div>
        <div className="skeleton h-28 w-full" />
        <div className="space-y-3">
          <div className="skeleton h-[76px] w-full" />
          <div className="skeleton h-[76px] w-full" />
          <div className="skeleton h-[76px] w-full" />
        </div>
      </div>
    </div>
  );
}
