"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Logo from "@/app/_components/logo";
import { ThemeToggle } from "@/app/_components/theme-toggle";
import { useScrollVisibility } from "@/lib/use-scroll-visibility";

export default function SiteHeader({
  userName,
  isOperator = false,
}: {
  userName: string;
  isOperator?: boolean;
}) {
  const visible = useScrollVisibility();
  const pathname = usePathname();
  const inGroups = pathname === "/groups" || pathname.startsWith("/groups/");

  return (
    <header
      className={`bg-card border-b border-card-border px-4 sm:px-6 py-3 flex items-center justify-between sticky top-0 z-30 transition-transform duration-200 sm:translate-y-0 ${
        visible ? "translate-y-0" : "-translate-y-full"
      }`}
    >
      <Link href="/dashboard" className="flex items-center">
        <Logo className="h-11 w-auto" />
      </Link>
      <div className="flex items-center gap-1">
        {/* Desktop only: below `sm` the bottom bar already carries "Grupos",
            and the same destination twice on one phone screen is noise. */}
        <Link
          href="/groups"
          aria-current={inGroups ? "page" : undefined}
          className={`hidden sm:inline-flex items-center rounded-lg px-3 min-h-11 text-sm font-medium hover:text-foreground hover:bg-muted transition-colors ${
            inGroups ? "text-foreground" : "text-muted-foreground"
          }`}
        >
          Grupos
        </Link>
        {isOperator && (
          <Link
            href="/admin/cuentas"
            className="inline-flex items-center rounded-lg px-3 min-h-11 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            Cuentas
          </Link>
        )}
        <ThemeToggle />
        {/* The tap target is the 44px square; the navy disc inside it is only
            the visual. Sizing the <a> itself to the disc gave a 32px-wide
            target on the one control every screen shows. */}
        <Link
          href="/settings"
          aria-label={`Cuenta de ${userName}`}
          className="w-11 h-11 flex items-center justify-center rounded-full hover:bg-muted transition-colors"
        >
          <span
            aria-hidden="true"
            className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold select-none"
          >
            {userName.charAt(0).toUpperCase()}
          </span>
        </Link>
      </div>
    </header>
  );
}
