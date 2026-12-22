import Link from "next/link";
import { Logo } from "@/components/Logo";
import { SiteFooter } from "@/components/SiteFooter";

/** About, Contact and the policies: a simple header, the page, the footer. Fully static. */
export default function InfoLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-line bg-panel/90">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4 sm:px-6">
          <Logo />
          <Link href="/" className="flex min-h-11 items-center text-sm font-medium text-accent-soft hover:text-white">
            Book tickets
          </Link>
        </div>
      </header>
      <div className="flex flex-1 flex-col">{children}</div>
      <SiteFooter />
    </>
  );
}
