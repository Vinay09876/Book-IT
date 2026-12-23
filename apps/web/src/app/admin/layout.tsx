import type { Metadata } from "next";
import Link from "next/link";
import { AccountButton } from "@/components/AccountButton";
import { Logo } from "@/components/Logo";
import { SiteFooter } from "@/components/SiteFooter";
import { AdminNav } from "./AdminNav";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Book It Admin" }, robots: { index: false } };

/** Book It staff area: approve theatres, add and edit movies. Static pages; data loads in the browser. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-panel/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Logo href="/admin" />
          <Link href="/admin" className="rounded-full bg-raised px-3 py-1 text-xs font-semibold tracking-wide text-accent-soft uppercase">
            Admin
          </Link>
          <div className="ml-auto">
            <AccountButton />
          </div>
        </div>
      </header>
      <AdminNav />
      <div className="flex flex-1 flex-col">{children}</div>
      <SiteFooter />
    </>
  );
}
