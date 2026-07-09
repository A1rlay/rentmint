"use client";

import Link from "next/link";
import Logo from "@/app/_components/logo";
import ThemeToggle from "./theme-toggle";
import { useScrollVisibility } from "@/lib/use-scroll-visibility";

export default function SiteHeader({ userName }: { userName: string }) {
  const visible = useScrollVisibility();

  return (
    <header
      className={`bg-card border-b border-card-border px-4 sm:px-6 py-3 flex items-center justify-between sticky top-0 z-30 transition-transform duration-200 sm:translate-y-0 ${
        visible ? "translate-y-0" : "-translate-y-full"
      }`}
    >
      <Link href="/dashboard" className="flex items-center">
        <Logo className="h-11 w-auto" />
      </Link>
      <div className="flex items-center gap-2">
        <ThemeToggle />
        <Link
          href="/settings"
          title={userName}
          className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold hover:opacity-90 transition-opacity select-none"
        >
          {userName.charAt(0).toUpperCase()}
        </Link>
      </div>
    </header>
  );
}
