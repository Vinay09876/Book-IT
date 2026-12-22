"use client";

import { useEffect, useState } from "react";
import type { TheatreStatus } from "@bookit/shared";
import { RequireSignIn } from "@/components/RequireSignIn";
import { StatusBadge } from "@/components/StatusBadge";
import { api, errorMessage } from "@/lib/partner-api";

interface AdminTheatre {
  id: string;
  name: string;
  status: TheatreStatus;
  address: string;
  pincode: string | null;
  phone: string | null;
  gstin: string | null;
  convenienceFeePaise: number;
  createdAt: string;
  city: { name: string; state: string };
  owner: { email: string | null; name: string | null } | null;
}

const TABS: { key: TheatreStatus; label: string }[] = [
  { key: "pending", label: "Waiting for approval" },
  { key: "active", label: "Live" },
  { key: "suspended", label: "Paused" },
];

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export function AdminTheatres() {
  return (
    <RequireSignIn title="Sign in as a Book It admin">
      {(user) =>
        user.role === "admin" ? (
          <Admin />
        ) : (
          <p className="rounded-xl border border-edge bg-panel p-4 text-fg2">This page is for Book It staff only.</p>
        )
      }
    </RequireSignIn>
  );
}

function Admin() {
  const [tab, setTab] = useState<TheatreStatus>("pending");
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ key: string; list?: AdminTheatre[]; error?: string } | null>(null);
  const key = `${tab}:${version}`;

  useEffect(() => {
    api<{ theatres: AdminTheatre[] }>(`/admin/theatres?status=${tab}`)
      .then(({ theatres }) => setResult({ key, list: theatres }))
      .catch((e) => setResult({ key, error: errorMessage(e) }));
  }, [tab, key]);
  // Results for an older tab/version are ignored, so switching shows the skeleton straight away.
  const current = result?.key === key ? result : null;
  const list = current?.list ?? null;
  const error = current?.error ?? null;
  const load = () => setVersion((v) => v + 1);

  return (
    <>
      <h1 className="font-display text-3xl font-semibold text-white">Theatres</h1>
      <div role="tablist" aria-label="Theatre status" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className="min-h-11 rounded-full border border-edge px-4 text-sm text-fg2 hover:border-accent aria-selected:border-accent aria-selected:bg-accent aria-selected:font-semibold aria-selected:text-on-accent"
          >
            {t.label}
          </button>
        ))}
      </div>
      {error && <p className="rounded-xl border border-red-400/30 bg-panel p-4 text-red-200">{error}</p>}
      {!list && !error && <div className="h-48 animate-pulse rounded-2xl bg-panel" aria-busy="true" />}
      {list?.length === 0 && <p className="rounded-2xl border border-dashed border-edge p-6 text-fg2">Nothing here.</p>}
      <ul className="flex flex-col gap-4">
        {list?.map((t) => (
          <li key={t.id}>
            <TheatreCard theatre={t} onChanged={load} />
          </li>
        ))}
      </ul>
    </>
  );
}

function TheatreCard({ theatre: t, onChanged }: { theatre: AdminTheatre; onChanged: () => void }) {
  const [fee, setFee] = useState(String(t.status === "pending" ? 20 : t.convenienceFeePaise / 100));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const feePaise = Math.round(Number(fee) * 100);
  const feeOk = fee.trim() !== "" && Number.isFinite(feePaise) && feePaise >= 0 && feePaise <= 10_000;

  async function setStatus(status: "active" | "suspended") {
    if (status === "suspended" && !confirm(`Pause ticket sales for ${t.name}?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/theatres/${t.id}/status`, {
        method: "POST",
        body: status === "active" ? { status, convenienceFeePaise: feePaise } : { status },
      });
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <article className="flex flex-col gap-4 rounded-2xl border border-edge bg-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-white">{t.name}</h2>
          <p className="text-sm text-fg2">
            {t.address}, {t.city.name}, {t.city.state} {t.pincode}
          </p>
        </div>
        <StatusBadge status={t.status} />
      </div>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <Row term="Owner">
          {t.owner?.name ? `${t.owner.name} · ` : ""}
          {t.owner?.email ?? "—"}
        </Row>
        <Row term="Phone">{t.phone ?? "—"}</Row>
        <Row term="GSTIN">{t.gstin ?? "Not given"}</Row>
        <Row term="Applied">{dateFmt.format(new Date(t.createdAt))}</Row>
      </dl>
      <div className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
        {t.status !== "active" && (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted">Convenience fee per ticket (₹)</span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="0.5"
                value={fee}
                onChange={(e) => setFee(e.target.value)}
                aria-invalid={!feeOk}
                className="h-11 w-28 rounded-xl border border-edge bg-field px-3 text-fg aria-[invalid=true]:border-red-400"
              />
            </label>
            <button
              type="button"
              disabled={busy || !feeOk}
              onClick={() => setStatus("active")}
              className="min-h-11 rounded-xl bg-accent px-5 font-semibold text-on-accent hover:bg-accent-soft disabled:opacity-60"
            >
              {t.status === "pending" ? "Approve" : "Make live again"}
            </button>
          </>
        )}
        {t.status !== "suspended" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setStatus("suspended")}
            className="min-h-11 rounded-xl border border-edge px-5 text-sm font-semibold text-fg hover:border-red-400 disabled:opacity-60"
          >
            {t.status === "pending" ? "Reject" : "Pause sales"}
          </button>
        )}
        {error && (
          <span role="alert" className="text-sm text-red-300">
            {error}
          </span>
        )}
      </div>
    </article>
  );
}

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="text-muted">{term}:</dt>
      <dd className="min-w-0 break-words text-fg">{children}</dd>
    </div>
  );
}
