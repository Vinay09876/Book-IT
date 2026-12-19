"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** "Movies | Coming soon" tabs for a city. Highlights the current section. */
export function NavTabs({ citySlug, className = "" }: { citySlug: string; className?: string }) {
  const path = usePathname();
  const base = `/${citySlug}`;
  const tabs = [
    { href: base, label: "Movies", active: path === base || path.startsWith(`${base}/movies`) },
    { href: `${base}/coming-soon`, label: "Coming soon", active: path.startsWith(`${base}/coming-soon`) },
  ];
  return (
    <nav aria-label="Sections" className={`flex gap-1 ${className}`}>
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className={`flex min-h-10 items-center rounded-full px-4 text-sm font-medium transition-colors ${
            t.active ? "bg-accent/15 text-white" : "text-muted hover:text-white"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
