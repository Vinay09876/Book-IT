"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { PartnerTheatre, TheatreMember } from "@bookit/shared";
import { RequireSignIn } from "@/components/RequireSignIn";
import { api, errorMessage, fieldErrors } from "@/lib/partner-api";

export function StaffView() {
  const id = useSearchParams().get("theatre") ?? "";
  return <RequireSignIn title="Sign in to manage your staff">{() => <Staff key={id} theatreId={id} />}</RequireSignIn>;
}

function Staff({ theatreId }: { theatreId: string }) {
  const [theatre, setTheatre] = useState<PartnerTheatre | null>(null);
  const [members, setMembers] = useState<TheatreMember[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = encodeURIComponent(theatreId);
    Promise.all([api<PartnerTheatre>(`/partner/theatres/${t}`), api<{ members: TheatreMember[] }>(`/partner/theatres/${t}/members`)])
      .then(([th, m]) => {
        setTheatre(th);
        setMembers(m.members);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [theatreId]);

  if (error) return <p className="rounded-xl border border-red-400/30 bg-panel p-4 text-red-200">{error}</p>;
  if (!theatre || !members) return <div className="h-96 animate-pulse rounded-2xl bg-panel" aria-busy="true" />;

  const staff = members.filter((m) => m.role === "staff");

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link href={`/partner/theatre?id=${theatre.id}`} className="text-sm font-semibold text-accent-soft hover:text-white">
          ← {theatre.name}
        </Link>
        <h1 className="font-display text-3xl font-semibold text-white">Staff</h1>
        <p className="text-fg2">
          Staff sign in with their own email and can <b className="text-fg">see your shows and scan tickets</b> at the gate. They can’t see
          sales, change prices, schedule or cancel shows, or edit your theatre.
        </p>
      </div>

      <AddStaff theatreId={theatre.id} onAdded={setMembers} />

      <section className="flex flex-col gap-3" aria-labelledby="people">
        <h2 id="people" className="font-display text-xl font-semibold text-white">
          People with access
        </h2>
        <ul className="flex flex-col gap-2">
          {members.map((m) => (
            <MemberRow key={m.userId} theatreId={theatre.id} member={m} onRemoved={setMembers} />
          ))}
        </ul>
        {staff.length === 0 && <p className="text-sm text-muted">No staff yet. Add the people who check tickets at your gate.</p>}
      </section>
    </>
  );
}

function AddStaff({ theatreId, onAdded }: { theatreId: string; onAdded: (m: TheatreMember[]) => void }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const r = await api<{ members: TheatreMember[] }>(`/partner/theatres/${theatreId}/members`, { method: "POST", body: { email } });
      onAdded(r.members);
      setDone(`Added ${email.trim().toLowerCase()}. We’ve emailed them how to sign in.`);
      setEmail("");
    } catch (err) {
      setError(fieldErrors(err).email ?? errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl border border-edge bg-panel p-5" noValidate>
      <label htmlFor="staff-email" className="font-semibold text-white">
        Add a staff member
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          id="staff-email"
          type="email"
          inputMode="email"
          autoComplete="off"
          placeholder="their.email@gmail.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={!!error}
          aria-describedby="staff-hint"
          className="h-12 w-full min-w-0 rounded-xl border border-edge bg-field px-4 text-fg aria-[invalid=true]:border-red-400 sm:flex-1"
        />
        <button
          type="submit"
          disabled={busy || !email.trim()}
          className="min-h-12 rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft disabled:opacity-60"
        >
          {busy ? "Adding…" : "Add"}
        </button>
      </div>
      <p id="staff-hint" className="text-sm text-muted">
        Use the email they sign in with (Google or email code). They don’t need an account yet.
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="text-sm text-emerald-300">
          {done}
        </p>
      )}
    </form>
  );
}

function MemberRow({ theatreId, member: m, onRemoved }: { theatreId: string; member: TheatreMember; onRemoved: (m: TheatreMember[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!confirm(`Remove ${m.email}? They won’t be able to scan tickets for this theatre any more.`)) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ members: TheatreMember[] }>(`/partner/theatres/${theatreId}/members/${m.userId}`, { method: "DELETE" });
      onRemoved(r.members);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-edge bg-panel p-4">
      <div className="flex min-w-0 flex-col">
        <span className="truncate font-semibold text-white">{m.name ?? m.email}</span>
        {m.name && <span className="truncate text-sm text-muted">{m.email}</span>}
        <span className="text-xs text-fg2">
          {m.role === "owner" ? "Owner" : "Staff"}
          {!m.signedIn && " · hasn’t signed in yet"}
        </span>
      </div>
      {m.role === "staff" && (
        <button
          type="button"
          onClick={remove}
          disabled={busy}
          className="min-h-11 rounded-xl border border-edge px-4 text-sm font-semibold text-fg hover:border-red-400 disabled:opacity-60"
        >
          {busy ? "Removing…" : "Remove"}
        </button>
      )}
      {error && (
        <p role="alert" className="basis-full text-sm text-red-300">
          {error}
        </p>
      )}
    </li>
  );
}
