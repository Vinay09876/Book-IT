import Link from "next/link";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link
      href={href}
      aria-label="Book It home"
      className="flex shrink-0 items-center gap-2 font-display text-2xl font-bold tracking-tight text-white"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static icon */}
      <img src="/icons/icon-192.png" alt="" width={28} height={28} className="size-7 rounded-md" />
      <span>
        Book<span className="text-accent">It</span>
      </span>
    </Link>
  );
}
