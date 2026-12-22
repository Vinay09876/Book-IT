"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { loginHref, useSession } from "@/lib/session";
import type { SessionUser } from "@bookit/shared";

/** Renders children with the signed-in user; otherwise a sign-in prompt. */
export function RequireSignIn({ children, title = "Sign in to continue" }: { children: (user: SessionUser) => React.ReactNode; title?: string }) {
  const { status, user } = useSession();
  const path = usePathname();
  const qs = useSearchParams().toString();
  if (status === "loading") return <div className="h-48 animate-pulse rounded-2xl bg-panel" aria-busy="true" />;
  if (!user)
    return (
      <div className="flex flex-col items-start gap-4 rounded-2xl border border-edge bg-panel p-6">
        <h2 className="font-display text-xl font-semibold text-white">{title}</h2>
        <p className="text-fg2">Use the same Google account or email you want to manage your theatre with.</p>
        <Link
          href={loginHref(qs ? `${path}?${qs}` : path)}
          className="flex min-h-12 items-center rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft"
        >
          Sign in
        </Link>
      </div>
    );
  return <>{children(user)}</>;
}
