import Link from "next/link";
import Image from "next/image";
import { requireSession } from "@/lib/session";
import ClientProviders from "./client-providers";
import ThemeToggle from "./_components/theme-toggle";
import BottomNav from "./_components/bottom-nav";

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
          <Link href="/dashboard" className="flex items-center">
            <Image
              src="/logo.png"
              alt="RentMind"
              width={467}
              height={482}
              className="logo-dark h-11 w-auto"
              priority
            />
            <Image
              src="/logo-light.png"
              alt="RentMind"
              width={467}
              height={482}
              className="logo-light h-11 w-auto"
              priority
            />
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              href="/settings"
              title={user.name}
              className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold hover:opacity-90 transition-opacity select-none"
            >
              {user.name.charAt(0).toUpperCase()}
            </Link>
          </div>
        </header>

        <main className="flex-1 container mx-auto max-w-6xl px-4 py-6 pb-24 sm:pb-8">
          {children}
        </main>

        <BottomNav />
      </div>
    </ClientProviders>
  );
}
