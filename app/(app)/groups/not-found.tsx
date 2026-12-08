import Link from "next/link";

/**
 * A group id that is malformed, unknown, or another organization's. The three
 * are deliberately indistinguishable.
 */
export default function GroupNotFound() {
  return (
    <div className="max-w-3xl mx-auto app-card p-6 sm:p-8 text-center space-y-4">
      <h1 className="app-title text-2xl text-foreground">No encontramos este grupo</h1>
      <p className="text-sm text-muted-foreground">
        Puede que el enlace esté incompleto o que el grupo ya no exista. Tus demás grupos siguen
        en su lugar.
      </p>
      <Link
        href="/groups"
        className="inline-flex items-center justify-center min-h-11 rounded-lg bg-primary text-primary-foreground px-5 text-sm font-semibold hover:opacity-90 transition-opacity"
      >
        Ver mis grupos
      </Link>
    </div>
  );
}
