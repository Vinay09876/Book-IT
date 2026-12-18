import Link from "next/link";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} aria-label="Book It home" className="font-display text-2xl font-bold tracking-tight text-white">
      Book<span className="text-accent">It</span>
    </Link>
  );
}
