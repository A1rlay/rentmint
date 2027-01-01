import Link from "next/link";
import Logo from "@/app/_components/logo";

export const metadata = { title: "Página no encontrada · RentMind" };

/** Any URL the app does not handle, and `notFound()` outside a segment that has its own screen. */
export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-muted px-4 py-10">
      <div className="rm-panel rm-panel--pad grid w-full max-w-md gap-5 text-center">
        <div className="flex justify-center">
          <Logo className="h-12 w-auto" />
        </div>
        <div className="grid gap-2">
          <h1 className="rm-h2">No encontramos esta página</h1>
          <p className="rm-muted">
            Revisa que la dirección esté completa. Si te compartieron un enlace, pide que te lo
            envíen de nuevo.
          </p>
        </div>
        <Link href="/" className="rm-btn rm-btn--primary justify-self-center">
          Ir al inicio
        </Link>
      </div>
    </div>
  );
}
