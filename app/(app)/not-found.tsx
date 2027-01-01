import Link from "next/link";

/**
 * `notFound()` from any page in the authenticated app: an id that does not
 * exist in this organization (or belongs to another one — the two are
 * indistinguishable on purpose). Rendered inside the group's layout.
 */
export default function AppNotFound() {
  return (
    <div className="grid justify-items-center gap-4 py-16 text-center">
      <h1 className="rm-h1">No encontramos esta página</h1>
      <p className="rm-muted">
        Puede que el enlace esté incompleto o que el registro ya no exista. El resto de tu
        información sigue en su lugar.
      </p>
      <Link href="/dashboard" className="rm-btn rm-btn--primary">
        Ir a Cobranza
      </Link>
    </div>
  );
}
