import Link from "next/link";
import { AccountButton } from "./AccountButton";
import { Logo } from "./Logo";
import { NavTabs } from "./NavTabs";

/** Top bar for city pages: logo, section tabs, city switcher. */
export function AppHeader({ city }: { city: { name: string; slug: string } }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-panel/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:gap-6 sm:px-6">
        <Logo href={`/${city.slug}`} />
        <NavTabs citySlug={city.slug} className="hidden sm:flex" />
        <Link
          href="/?change=1"
          className="ml-auto flex min-h-11 min-w-0 items-center gap-1.5 rounded-full border border-edge bg-raised px-4 text-sm font-medium text-fg hover:border-accent"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#7FA6FF" strokeWidth="2" aria-hidden="true">
            <path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" />
            <circle cx="12" cy="10" r="2.5" />
          </svg>
          {city.name}
          <span className="sr-only">(change city)</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#9AA8C4" strokeWidth="2" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </Link>
        <AccountButton />
      </div>
      <NavTabs citySlug={city.slug} className="mx-auto max-w-6xl px-3 pb-2 sm:hidden" />
    </header>
  );
}

/** Same size as AppHeader, shown instantly while the city loads. */
export function AppHeaderSkeleton() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-panel/90">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Logo />
        <div className="ml-auto h-11 w-28 animate-pulse rounded-full bg-raised" />
      </div>
      <div className="h-12 sm:hidden" />
    </header>
  );
}
