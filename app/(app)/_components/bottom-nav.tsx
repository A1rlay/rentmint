"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useScrollVisibility } from "@/lib/use-scroll-visibility";
import { IconHome, IconPlus, IconChart, IconUser, IconUsers } from "@/app/_components/icons";

type NavItem = {
  href: string;
  label: string;
  Icon: typeof IconHome;
  exact: boolean;
  /**
   * The one item that is an action rather than a destination. On a phone this
   * is THE primary action of the whole product, so it is drawn as a filled
   * control instead of a fifth equal-weight tab — and the dashboard header's
   * duplicate of it is hidden below `sm` so only one of them is ever on screen.
   */
  primary?: boolean;
};

/**
 * Five items, with the primary action in the middle where a thumb rests.
 * Each <li> is `flex-1`, so on the narrowest phone still in use (320px) a
 * target is 64×56px — above the 44px floor. Five is the ceiling: a sixth
 * destination has to go somewhere else, not here.
 */
const NAV_ITEMS: readonly NavItem[] = [
  { href: "/dashboard",   label: "Inicio",   Icon: IconHome,  exact: true },
  { href: "/groups",      label: "Grupos",   Icon: IconUsers, exact: false },
  { href: "/tenants/new", label: "Agregar",  Icon: IconPlus,  exact: true, primary: true },
  { href: "/reports",     label: "Reportes", Icon: IconChart, exact: false },
  { href: "/settings",    label: "Cuenta",   Icon: IconUser,  exact: false },
];

export default function BottomNav() {
  const pathname = usePathname();
  const visible = useScrollVisibility();

  return (
    <nav
      aria-label="Navegación principal"
      className={`app-bottom-nav sm:hidden fixed bottom-0 inset-x-0 bg-card border-t border-card-border z-30 transition-transform duration-200 ${
        visible ? "translate-y-0" : "translate-y-full"
      }`}
    >
      <ul className="flex items-stretch">
        {NAV_ITEMS.map(({ href, label, Icon, exact, primary }) => {
          const active = exact ? pathname === href : pathname.startsWith(href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-1 transition-colors ${
                  active ? "text-primary" : "text-muted-foreground"
                }`}
              >
                <span
                  className={
                    primary
                      ? "flex h-8 w-12 items-center justify-center rounded-lg bg-primary text-primary-foreground"
                      : `flex h-8 w-12 items-center justify-center rounded-lg transition-colors ${
                          active ? "bg-brand-tint" : ""
                        }`
                  }
                >
                  <Icon className="h-[22px] w-[22px]" />
                </span>
                <span
                  className={`text-2xs leading-none ${
                    active || primary ? "font-semibold" : "font-medium"
                  }`}
                >
                  {label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
