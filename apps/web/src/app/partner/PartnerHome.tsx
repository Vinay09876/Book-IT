"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { PartnerTheatre } from "@bookit/shared";
import { RequireSignIn } from "@/components/RequireSignIn";
import { StatusBadge } from "@/components/StatusBadge";
import { api, errorMessage } from "@/lib/partner-api";

export function PartnerHome() {
  return (
    <RequireSignIn title="Sign in to the Partner Panel">
      {(user) => (
        <>
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-3xl font-semibold text-white">Partner Panel</h1>
            <p className="text-fg2">Manage your theatres, screens and shows on Book It.</p>
          </div>
          <TheatreList key={user.id} />
          {user.role === "admin" && (
            <Link href="/admin" className="text-sm font-semibold text-accent-soft hover:text-white">
              Admin: theatres and movies →
            </Link>
          )}
        </>
      )}
    </RequireSignIn>
  );
}

function TheatreList() {
  const [state, setState] = useState<{ theatres?: PartnerTheatre[]; error?: string }>({});
  useEffect(() => {
    api<{ theatres: PartnerTheatre[] }>("/partner/theatres")
      .then(({ theatres }) => setState({ theatres }))
      .catch((e) => setState({ error: errorMessage(e) }));
  }, []);

  if (state.error) return <p className="rounded-xl border border-red-400/30 bg-panel p-4 text-red-200">{state.error}</p>;
  if (!state.theatres) return <div className="h-40 animate-pulse rounded-2xl bg-panel" aria-busy="true" />;

  if (state.theatres.length === 0)
    return (
      <section className="flex flex-col items-start gap-4 rounded-2xl border border-edge bg-panel p-6 sm:p-8">
        <h2 className="font-display text-2xl font-semibold text-white">Sell your theatre’s tickets on Book It</h2>
        <ul className="flex flex-col gap-1.5 text-fg2 [&_li]:ml-5 [&_li]:list-disc">
          <li>Your screens and seat layouts, exactly as they are</li>
          <li>Schedule shows and set prices per seat type</li>
          <li>Customers book and pay online; you see every sale</li>
        </ul>
        <p className="text-sm text-muted">
          Tell us about your theatre. We review every application, usually within 2 working days.{" "}
          <Link href="/for-theatres" className="font-semibold text-accent-soft hover:text-white">
            How it works and what it costs (nothing) →
          </Link>
        </p>
        <Link href="/partner/apply" className="flex min-h-12 items-center rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft">
          Register your theatre
        </Link>
      </section>
    );

  return (
    <section className="flex flex-col gap-4" aria-labelledby="my-theatres">
      <div className="flex items-center justify-between gap-4">
        <h2 id="my-theatres" className="font-display text-xl font-semibold text-white">
          Your theatres
        </h2>
        <Link href="/partner/apply" className="text-sm font-semibold text-accent-soft hover:text-white">
          + Add another theatre
        </Link>
      </div>
      <ul className="flex flex-col gap-3">
        {state.theatres.map((t) => (
          <li key={t.id}>
            <Link
              href={`/partner/theatre?id=${t.id}`}
              className="flex flex-col gap-2 rounded-2xl border border-edge bg-panel p-5 hover:border-accent"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="font-semibold text-white">{t.name}</span>
                <StatusBadge status={t.status} />
              </div>
              <span className="text-sm text-muted">
                {t.address} · {t.city.name}
              </span>
              <span className="text-sm text-fg2">
                {t.screens.length === 0
                  ? "No screens yet: add your first screen"
                  : `${t.screens.length} ${t.screens.length === 1 ? "screen" : "screens"} · ${t.screens.reduce((n, s) => n + s.capacity, 0)} seats`}
              </span>
              {t.status === "pending" && (
                <span className="text-sm text-warn-fg">
                  We’re reviewing your application. Meanwhile, set up your screens so you’re ready to sell.
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
