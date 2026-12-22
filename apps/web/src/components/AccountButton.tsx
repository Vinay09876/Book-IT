"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { loginHref, signOut, useSession } from "@/lib/session";

/** Header button: "Sign in", or the user's avatar with a small menu. */
export function AccountButton() {
  const { status, user } = useSession();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (status === "loading") return <div className="size-11 shrink-0 animate-pulse rounded-full bg-raised" aria-hidden="true" />;

  if (!user)
    return (
      <Link
        href={loginHref(pathname)}
        className="flex min-h-11 shrink-0 items-center rounded-full bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-soft"
      >
        Sign in
      </Link>
    );

  const label = user.name ?? user.email;
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex size-11 items-center justify-center overflow-hidden rounded-full border border-edge bg-raised font-semibold text-white hover:border-accent"
      >
        {user.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Google profile photo
          <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />
        ) : (
          label.charAt(0).toUpperCase()
        )}
        <span className="sr-only">Account menu</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 mt-2 w-64 rounded-xl border border-edge bg-panel p-2 shadow-xl">
          <div className="border-b border-line px-3 pt-1 pb-3">
            {user.name && <p className="truncate font-semibold text-white">{user.name}</p>}
            <p className="truncate text-sm text-muted">{user.email}</p>
          </div>
          <Link
            href="/bookings"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="mt-1 flex min-h-11 w-full items-center rounded-lg px-3 text-sm text-fg hover:bg-raised"
          >
            My bookings
          </Link>
          {(user.role === "partner" || user.role === "admin") && (
            <Link href="/partner" role="menuitem" onClick={() => setOpen(false)} className="flex min-h-11 w-full items-center rounded-lg px-3 text-sm text-fg hover:bg-raised">
              Partner Panel
            </Link>
          )}
          {user.role === "admin" && (
            <Link href="/admin" role="menuitem" onClick={() => setOpen(false)} className="flex min-h-11 w-full items-center rounded-lg px-3 text-sm text-fg hover:bg-raised">
              Admin
            </Link>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              void signOut();
            }}
            className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm text-fg hover:bg-raised"
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
