import Link from "next/link";

/**
 * `notFound()` from any page in the authenticated app: an id that does not
 * exist in this organization (or belongs to another one — the two are
 * indistinguishable on purpose). Rendered inside the group's layout.
 */
export default function AppNotFound() {
  return (
    <div className="py-16 text-center space-y-2">
      <h1 className="app-title text-2xl text-foreground">No encontramos esta página</h1>
      <p className="text-sm text-muted-foreground">
        Puede que el enlace esté incompleto o que el registro ya no exista. El resto de tu
        información sigue en su lugar.
      </p>
      <Link
        href="/dashboard"
        className="mt-4 inline-flex items-center justify-center rounded-lg bg-primary text-primary-foreground px-5 py-2.5 text-sm font-semibold hover:opacity-90 transition-opacity"
      >
        Volver al inicio
      </Link>
    </div>
  );
}
