"use client";

import { RequireSignIn } from "@/components/RequireSignIn";

/** Shows the page only to Book It admins. */
export function AdminOnly({ children }: { children: () => React.ReactNode }) {
  return (
    <RequireSignIn title="Sign in as a Book It admin">
      {(user) =>
        user.role === "admin" ? (
          children()
        ) : (
          <p className="rounded-xl border border-edge bg-panel p-4 text-fg2">This page is for Book It staff only.</p>
        )
      }
    </RequireSignIn>
  );
}
