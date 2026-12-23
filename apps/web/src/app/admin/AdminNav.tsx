"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Theatres | Movies | Payouts tabs at the top of every admin page. */
export function AdminNav() {
  const path = usePathname();
  const tabs = [
    { href: "/admin", label: "Theatres", active: path === "/admin" },
    { href: "/admin/movies", label: "Movies", active: path.startsWith("/admin/movies") },
    { href: "/admin/payouts", label: "Payouts", active: path.startsWith("/admin/payouts") },
  ];
  return (
    <nav aria-label="Admin sections" className="mx-auto flex w-full max-w-4xl gap-1 px-4 pt-6 sm:px-6">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className={`flex min-h-11 items-center rounded-full px-5 text-sm font-semibold transition-colors ${
            t.active ? "bg-accent/15 text-white" : "text-muted hover:text-white"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
