import type { Metadata } from "next";
import Link from "next/link";
import { AccountButton } from "@/components/AccountButton";
import { Logo } from "@/components/Logo";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = { title: { default: "Partner Panel", template: "%s · Book It Partner" }, robots: { index: false } };

/** Theatre owners' area. Pages are static; data loads in the browser (see lib/partner-api.ts). */
export default function PartnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-panel/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Logo href="/partner" />
          <Link href="/partner" className="rounded-full bg-raised px-3 py-1 text-xs font-semibold tracking-wide text-accent-soft uppercase">
            Partner
          </Link>
          <div className="ml-auto">
            <AccountButton />
          </div>
        </div>
      </header>
      <div className="flex flex-1 flex-col">{children}</div>
      <SiteFooter />
    </>
  );
}
