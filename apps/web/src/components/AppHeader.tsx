import Link from "next/link";
import { Logo } from "./Logo";

/** Top bar used on city pages. `city` is null on pages that don't belong to a city. */
export function AppHeader({ city }: { city: { name: string; slug: string } | null }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-panel/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Logo href={city ? `/${city.slug}` : "/"} />
        {city && (
          <Link
            href="/?change=1"
            className="flex min-h-11 items-center gap-1.5 rounded-full border border-edge bg-raised px-4 text-sm font-medium text-fg hover:border-accent"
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
        )}
      </div>
    </header>
  );
}
