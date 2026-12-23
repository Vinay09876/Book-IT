"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { PartnerTheatre } from "@bookit/shared";
import { RequireSignIn } from "@/components/RequireSignIn";
import { StatusBadge } from "@/components/StatusBadge";
import { TheatreForm } from "@/components/TheatreForm";
import { api, errorMessage } from "@/lib/partner-api";

export function TheatreView() {
  const id = useSearchParams().get("id") ?? "";
  return <RequireSignIn title="Sign in to manage your theatre">{() => <Theatre key={id} id={id} />}</RequireSignIn>;
}

function Theatre({ id }: { id: string }) {
  const [theatre, setTheatre] = useState<PartnerTheatre | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => {
    api<PartnerTheatre>(`/partner/theatres/${encodeURIComponent(id)}`)
      .then(setTheatre)
      .catch((e) => setError(errorMessage(e)));
  }, [id]);
  useEffect(load, [load]);

  if (error)
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="rounded-xl border border-red-400/30 bg-panel p-4 text-red-200">{error}</p>
        <Link href="/partner" className="font-semibold text-accent-soft hover:text-white">
          ← Back to Partner Panel
        </Link>
      </div>
    );
  if (!theatre) return <div className="h-96 animate-pulse rounded-2xl bg-panel" aria-busy="true" />;

  const owner = theatre.role === "owner";
  const seats = theatre.screens.reduce((n, s) => n + s.capacity, 0);

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link href="/partner" className="text-sm font-semibold text-accent-soft hover:text-white">
          ← All theatres
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-3xl font-semibold text-white">{theatre.name}</h1>
          <StatusBadge status={theatre.status} />
        </div>
        <p className="text-fg2">
          {theatre.address}, {theatre.city.name}
          {theatre.pincode ? ` ${theatre.pincode}` : ""}
        </p>
      </div>

      {theatre.status === "pending" && (
        <p className="rounded-2xl border border-warn/40 bg-panel p-4 text-warn-fg">
          Book It is reviewing your application, usually within 2 working days. We’ll email you when it’s approved. Meanwhile,
          add your screens below so you’re ready to sell tickets.
        </p>
      )}
      {theatre.status === "suspended" && (
        <p className="rounded-2xl border border-red-400/30 bg-panel p-4 text-red-200">
          Ticket sales for this theatre are paused. Please contact Book It support.
        </p>
      )}

      {theatre.screens.length > 0 && (
        <nav aria-label="Manage" className="grid gap-3 sm:grid-cols-2">
          <Tile
            href={`/partner/shows?theatre=${theatre.id}`}
            title="Shows"
            text={owner ? "Schedule shows and set prices" : "Today’s and upcoming shows"}
          />
          <Tile href={`/partner/counter?theatre=${theatre.id}`} title="Sell tickets" text="Box office: sell to walk-in customers" />
          <Tile href={`/partner/scan?theatre=${theatre.id}`} title="Scan tickets" text="Check customers in at the gate" />
          {owner && <Tile href={`/partner/sales?theatre=${theatre.id}`} title="Sales" text="Tickets sold and money collected" />}
          {owner && <Tile href={`/partner/staff?theatre=${theatre.id}`} title="Staff" text="Let your staff sell and scan tickets" />}
          {owner && <Tile href={`/partner/payouts?theatre=${theatre.id}`} title="Payouts" text="Your bank account and weekly payments" />}
        </nav>
      )}

      <section className="flex flex-col gap-4" aria-labelledby="screens">
        <div className="flex items-center justify-between gap-4">
          <h2 id="screens" className="font-display text-xl font-semibold text-white">
            Screens{" "}
            {theatre.screens.length > 0 && (
              <span className="text-base font-normal text-muted">
                · {seats} seats
              </span>
            )}
          </h2>
          {owner && theatre.screens.length > 0 && (
            <Link href={`/partner/screen?theatre=${theatre.id}`} className="text-sm font-semibold text-accent-soft hover:text-white">
              + Add screen
            </Link>
          )}
        </div>
        {theatre.screens.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-edge p-6">
            <p className="text-fg2">Add each screen with its seats exactly as they are in your hall, so customers pick real seats.</p>
            {owner && (
              <Link
                href={`/partner/screen?theatre=${theatre.id}`}
                className="flex min-h-12 items-center rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft"
              >
                Add your first screen
              </Link>
            )}
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {theatre.screens.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/partner/screen?id=${s.id}`}
                  className="flex min-h-20 items-center justify-between gap-3 rounded-2xl border border-edge bg-panel p-5 hover:border-accent"
                >
                  <span className="flex flex-col">
                    <span className="font-semibold text-white">{s.name}</span>
                    <span className="text-sm text-muted">{s.capacity} seats</span>
                  </span>
                  <span className="text-sm font-semibold text-accent-soft">{owner ? "Edit seats" : "View"} →</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-edge bg-panel p-5 sm:p-6" aria-labelledby="details">
        <div className="flex items-center justify-between gap-4">
          <h2 id="details" className="font-display text-xl font-semibold text-white">
            Theatre details
          </h2>
          {owner && !editing && (
            <button type="button" onClick={() => setEditing(true)} className="min-h-11 px-2 text-sm font-semibold text-accent-soft hover:text-white">
              Edit
            </button>
          )}
        </div>
        {editing ? (
          <>
            <TheatreForm
              initial={{ name: theatre.name, cityId: theatre.city.id, address: theatre.address, pincode: theatre.pincode ?? "", phone: theatre.phone ?? "", gstin: theatre.gstin ?? "" }}
              cityLocked={theatre.status !== "pending"}
              submitLabel="Save changes"
              onSubmit={async (values) => {
                setTheatre(await api<PartnerTheatre>(`/partner/theatres/${theatre.id}`, { method: "PATCH", body: values }));
                setEditing(false);
              }}
            />
            <button type="button" onClick={() => setEditing(false)} className="min-h-11 text-sm font-semibold text-muted hover:text-white">
              Cancel
            </button>
          </>
        ) : (
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Detail term="Phone">{theatre.phone ?? "—"}</Detail>
            <Detail term="GSTIN">{theatre.gstin ?? "Not given"}</Detail>
            <Detail term="Convenience fee per ticket">
              {theatre.status === "pending" ? "Set when approved" : `₹${(theatre.convenienceFeePaise / 100).toFixed(2).replace(/\.00$/, "")}`}
            </Detail>
            <Detail term="Your role">{owner ? "Owner" : "Staff"}</Detail>
          </dl>
        )}
      </section>
    </>
  );
}

function Tile({ href, title, text }: { href: string; title: string; text: string }) {
  return (
    <Link href={href} className="flex min-h-24 flex-col justify-center gap-1 rounded-2xl border border-accent/50 bg-panel p-5 hover:border-accent">
      <span className="flex items-center justify-between font-display text-xl font-semibold text-white">
        {title} <span className="text-base text-accent-soft">→</span>
      </span>
      <span className="text-sm text-fg2">{text}</span>
    </Link>
  );
}

function Detail({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted">{term}</dt>
      <dd className="text-fg">{children}</dd>
    </div>
  );
}
