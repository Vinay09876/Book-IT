import Link from "next/link";
import { Logo } from "@/components/Logo";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-start justify-center gap-4 px-6 py-16">
      <Logo />
      <h1 className="font-display text-3xl font-semibold text-white">Page not found</h1>
      <p className="text-fg2">This movie, show or city doesn’t exist, or it’s no longer available.</p>
      <Link href="/" className="rounded-xl bg-accent px-5 py-3 font-semibold text-on-accent">
        Back to Book It
      </Link>
    </main>
  );
}
