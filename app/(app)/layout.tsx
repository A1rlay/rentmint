import { requireSession } from "@/lib/session";
import ClientProviders from "./client-providers";
import BottomNav from "./_components/bottom-nav";
import SiteHeader from "./_components/site-header";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = await requireSession();

  return (
    <ClientProviders>
      <div className="min-h-screen flex flex-col">
        <SiteHeader userName={user.name} />

        <main className="flex-1 container mx-auto max-w-6xl px-4 py-6 pb-24 sm:pb-8">
          {children}
        </main>

        <BottomNav />
      </div>
    </ClientProviders>
  );
}
