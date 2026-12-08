import Logo from "@/app/_components/logo";

/**
 * An unknown or revoked portal token. Says nothing about which of the two it
 * is, and offers no link into the app: the visitor has no account.
 */
export default function PortalNotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-muted px-4 py-10">
      <div className="w-full max-w-md bg-card border border-card-border rounded-2xl shadow-sm p-8 space-y-5 text-center">
        <div className="flex justify-center">
          <Logo className="h-12 w-auto" />
        </div>
        <div className="space-y-2">
          <h1 className="text-lg font-semibold text-foreground">
            Este enlace ya no está activo
          </h1>
          <p className="text-sm text-muted-foreground">
            Puede que esté incompleto o que lo hayan cambiado por uno nuevo.
            Pídele a quien te lo envió que te lo comparta otra vez. Los pagos
            que ya hiciste siguen registrados.
          </p>
        </div>
      </div>
    </div>
  );
}
