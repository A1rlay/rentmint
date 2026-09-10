import { requireApprovedSession } from "@/lib/session";
import ClientProviders from "./client-providers";
import BottomNav from "./_components/bottom-nav";
import SiteHeader from "./_components/site-header";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireApprovedSession();
  const { user } = session;

  return (
    <ClientProviders>
      <div className="min-h-screen flex flex-col">
        <SiteHeader userName={user.name} isOperator={session.isOperator} />

        <main className="app-shell-main flex-1 container mx-auto max-w-6xl px-4 py-6">
          {children}
        </main>

        <BottomNav />
      </div>
    </ClientProviders>
  );
}
