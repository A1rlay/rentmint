import Link from "next/link";
import Logo from "@/app/_components/logo";

export const metadata = { title: "Página no encontrada · RentMind" };

/** Any URL the app does not handle, and `notFound()` outside a segment that has its own screen. */
export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-muted px-4 py-10">
      <div className="w-full max-w-md bg-card border border-card-border rounded-2xl shadow-sm p-8 space-y-5 text-center">
        <div className="flex justify-center">
          <Logo className="h-12 w-auto" />
        </div>
        <div className="space-y-2">
          <h1 className="text-lg font-semibold text-foreground">
            No encontramos esta página
          </h1>
          <p className="text-sm text-muted-foreground">
            Revisa que la dirección esté completa. Si te compartieron un
            enlace, pide que te lo envíen de nuevo.
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex items-center justify-center rounded-lg bg-primary text-primary-foreground px-5 py-2.5 text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          Ir al inicio
        </Link>
      </div>
    </div>
  );
}
