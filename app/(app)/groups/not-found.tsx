import Link from "next/link";

/**
 * A group id that is malformed, unknown, or another organization's. The three
 * are deliberately indistinguishable.
 */
export default function GroupNotFound() {
  return (
    <div className="max-w-3xl mx-auto grid justify-items-center gap-4 py-10 text-center">
      <h1 className="rm-h1">No encontramos este grupo</h1>
      <p className="rm-muted">
        Puede que el enlace esté incompleto o que el grupo ya no exista. Tus demás grupos siguen
        en su lugar.
      </p>
      <Link href="/groups" className="rm-btn rm-btn--primary">
        Ver mis grupos
      </Link>
    </div>
  );
}
