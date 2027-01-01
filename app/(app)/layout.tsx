import Link from "next/link";
import Logo from "@/app/_components/logo";
import { requireApprovedSession } from "@/lib/session";
import { copyFor } from "@/lib/verticals";
import ClientProviders from "./client-providers";
import MainNav from "./_components/main-nav";
import { PaymentSheetHost } from "./_components/payment-sheet-host";

function initials(name: string): string {
  const words = name.split(/\s+/).filter((word) => word.length > 0);
  if (words.length === 0) return "";
  const first = words[0].charAt(0);
  const last = words[words.length - 1].charAt(0);
  return (first + last).toUpperCase();
}

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireApprovedSession();
  const { user } = session;
  const plural = copyFor(session.org.businessType).customerPlural;
  const customers = plural.charAt(0).toUpperCase() + plural.slice(1);

  return (
    <ClientProviders>
      <PaymentSheetHost>
        <div className="rm-app">
          <a className="rm-skip" href="#contenido">
            Saltar al contenido
          </a>
          <aside className="rm-side">
            <Link href="/dashboard" aria-label="RentMind, ir a Cobranza">
              <Logo />
            </Link>
            <MainNav variant="side" customers={customers} isOperator={session.isOperator} />
            <Link className="rm-side__foot" href="/settings">
              <span className="rm-avatar" aria-hidden="true">
                {initials(user.name)}
              </span>
              <span className="min-w-0">
                <strong className="block truncate">{user.name}</strong>
                <span className="rm-small rm-muted block truncate">{user.email}</span>
              </span>
            </Link>
          </aside>
          <div>
            <header className="rm-topbar">
              <Link href="/dashboard" aria-label="RentMind, ir a Cobranza">
                <Logo />
              </Link>
              {session.isOperator && (
                <Link className="rm-link" href="/admin/cuentas">
                  Cuentas
                </Link>
              )}
            </header>
            <main className="rm-main" id="contenido" tabIndex={-1}>
              {children}
            </main>
            <MainNav variant="bottom" customers={customers} isOperator={session.isOperator} />
          </div>
        </div>
      </PaymentSheetHost>
    </ClientProviders>
  );
}
