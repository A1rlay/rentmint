import { requireSession } from "@/lib/session";
import { signOut } from "@/app/(auth)/actions";
import Link from "next/link";
import ClientProviders from "./client-providers";
import ThemeToggle from "./_components/theme-toggle";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = await requireSession();

  return (
    <ClientProviders>
      <div className="min-h-screen flex flex-col">
        <header className="bg-card border-b border-card-border px-4 sm:px-6 py-3 flex items-center justify-between sticky top-0 z-30">
          <Link href="/dashboard" className="text-lg font-bold text-foreground">
            RentMind
          </Link>
          <div className="flex items-center gap-3 sm:gap-4">
            <ThemeToggle />
            <span className="text-sm text-muted-foreground hidden sm:block">
              {user.name}
            </span>
            <form action={signOut}>
              <button
                type="submit"
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                Salir
              </button>
            </form>
          </div>
        </header>

        <main className="flex-1 container mx-auto max-w-6xl px-4 py-6 pb-24 sm:pb-8">
          {children}
        </main>

        {/* Mobile bottom nav */}
        <nav className="sm:hidden fixed bottom-0 inset-x-0 bg-card border-t border-card-border z-30 flex">
          <Link
            href="/dashboard"
            className="flex-1 flex flex-col items-center justify-center py-2.5 gap-0.5 text-muted-foreground hover:text-foreground transition-colors"
          >
            <span className="text-xl">🏠</span>
            <span className="text-xs font-medium">Inicio</span>
          </Link>
          <Link
            href="/tenants/new"
            className="flex-1 flex flex-col items-center justify-center py-2.5 gap-0.5 text-muted-foreground hover:text-foreground transition-colors"
          >
            <span className="text-xl">➕</span>
            <span className="text-xs font-medium">Agregar</span>
          </Link>
          <Link
            href="/reports"
            className="flex-1 flex flex-col items-center justify-center py-2.5 gap-0.5 text-muted-foreground hover:text-foreground transition-colors"
          >
            <span className="text-xl">📊</span>
            <span className="text-xs font-medium">Reportes</span>
          </Link>
          <Link
            href="/tenants/archived"
            className="flex-1 flex flex-col items-center justify-center py-2.5 gap-0.5 text-muted-foreground hover:text-foreground transition-colors"
          >
            <span className="text-xl">📁</span>
            <span className="text-xs font-medium">Archivados</span>
          </Link>
        </nav>
      </div>
    </ClientProviders>
  );
}
