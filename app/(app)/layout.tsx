import { requireSession } from "@/lib/session";
import { signOut } from "@/app/(auth)/actions";
import Link from "next/link";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = await requireSession();

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-card border-b border-card-border px-6 py-3 flex items-center justify-between">
        <Link href="/dashboard" className="text-lg font-bold text-foreground">
          RentMind
        </Link>
        <div className="flex items-center gap-4">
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
      <main className="flex-1 container mx-auto max-w-6xl px-4 py-8">
        {children}
      </main>
    </div>
  );
}
