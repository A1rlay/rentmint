"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useScrollVisibility } from "@/lib/use-scroll-visibility";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Inicio",    icon: "🏠", exact: true  },
  { href: "/tenants/new", label: "Agregar", icon: "➕", exact: true  },
  { href: "/reports",    label: "Reportes", icon: "📊", exact: false },
  { href: "/settings",  label: "Cuenta",   icon: "⚙️", exact: false },
] as const;

export default function BottomNav() {
  const pathname = usePathname();
  const visible = useScrollVisibility();

  return (
    <nav
      className={`sm:hidden fixed bottom-0 inset-x-0 bg-card border-t border-card-border z-30 flex transition-transform duration-200 ${
        visible ? "translate-y-0" : "translate-y-full"
      }`}
    >
      {NAV_ITEMS.map(({ href, label, icon, exact }) => {
        const active = exact ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={`flex-1 relative flex flex-col items-center justify-center py-2 gap-0.5 transition-colors ${
              active ? "text-primary" : "text-muted-foreground"
            }`}
          >
            {active && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-10 h-0.5 bg-primary rounded-b-full" />
            )}
            <span className="text-[20px] leading-none">{icon}</span>
            <span className="text-[10px] font-medium leading-tight">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
