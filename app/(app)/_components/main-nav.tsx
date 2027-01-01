"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { RmIcon } from "@/app/_components/icons";
import type { RmIconName } from "@/app/_components/icons";

type NavItem = {
  label: string;
  href: string;
  icon: RmIconName;
  active: boolean;
};

export default function MainNav({
  variant,
  customers,
  isOperator,
}: {
  variant: "side" | "bottom";
  customers: string;
  isOperator: boolean;
}) {
  const pathname = usePathname();

  const items: NavItem[] = [
    { label: "Cobranza", href: "/dashboard", icon: "cobranza", active: pathname === "/dashboard" },
    {
      label: customers,
      href: "/tenants",
      icon: "gente",
      active: pathname === "/tenants" || pathname.startsWith("/tenants/"),
    },
    {
      label: "Grupos",
      href: "/groups",
      icon: "grupos",
      active: pathname === "/groups" || pathname.startsWith("/groups/"),
    },
    { label: "Reportes", href: "/reports", icon: "reportes", active: pathname === "/reports" },
    { label: "Cuenta", href: "/settings", icon: "cuenta", active: pathname === "/settings" },
  ];

  if (variant === "side" && isOperator) {
    items.push({
      label: "Cuentas",
      href: "/admin/cuentas",
      icon: "archivar",
      active: pathname.startsWith("/admin"),
    });
  }

  return (
    <nav className={variant === "side" ? "rm-nav" : "rm-bottom"} aria-label="Principal">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
        >
          <RmIcon name={item.icon} />
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
