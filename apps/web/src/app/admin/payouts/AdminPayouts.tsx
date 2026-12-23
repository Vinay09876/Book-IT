"use client";

import { useEffect, useState } from "react";
import { formatPaise, type AdminPayoutRow } from "@bookit/shared";
import { api, errorMessage } from "@/lib/partner-api";
import { paidOn, payDay, weekLabel } from "../../payout-format";
import { AdminOnly } from "../AdminOnly";

export function AdminPayouts() {
  return <AdminOnly>{() => <Payouts />}</AdminOnly>;
}

function Payouts() {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ version: number; rows?: AdminPayoutRow[]; error?: string } | null>(null);
  useEffect(() => {
    api<{ rows: AdminPayoutRow[] }>("/admin/payouts")
      .then(({ rows }) => setResult({ version, rows }))
      .catch((e) => setResult({ version, error: errorMessage(e) }));
  }, [version]);
  const current = result?.version === version ? result : null;
  const rows = current?.rows ?? null;

  const weeks = [...new Set(rows?.map((r) => r.weekStart))];
  const due = rows?.filter((r) => r.complete && !r.paid && r.amountPaise > 0) ?? [];

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-semibold text-white">Payouts</h1>
        <p className="text-fg2">
          Each Monday, transfer every theatre its ticket money for the week before (from your bank or Razorpay balance), then record the
          bank reference here. The theatre gets an email.
        </p>
      </div>
      {current?.error && <p className="rounded-xl border border-red-400/30 bg-panel p-4 text-red-200">{current.error}</p>}
      {!current && <div className="h-64 animate-pulse rounded-2xl bg-panel" aria-busy="true" />}
      {rows && (
        <p className={`rounded-2xl border p-4 text-sm ${due.length ? "border-warn/40 bg-warn/10 text-fg" : "border-emerald-400/40 bg-emerald-400/10 text-fg"}`}>
          {due.length
            ? `${due.length} payout${due.length > 1 ? "s" : ""} to send: ${formatPaise(due.reduce((n, r) => n + r.amountPaise, 0))} in total.`
            : "Nothing to pay right now."}
        </p>
      )}
      {rows?.length === 0 && <p className="rounded-2xl border border-dashed border-edge p-6 text-fg2">No ticket sales in the last 8 weeks.</p>}
      {weeks.map((w) => (
        <section key={w} className="flex flex-col gap-3" aria-label={`Week of ${weekLabel(w)}`}>
          <h2 className="font-display text-xl font-semibold text-white">
            Shows of {weekLabel(w)}
            {rows!.find((r) => r.weekStart === w)!.complete ? (
              <span className="text-base font-normal text-muted"> · pay on {payDay(w)}</span>
            ) : (
              <span className="text-base font-normal text-muted"> · this week, still running</span>
            )}
          </h2>
          <ul className="flex flex-col gap-3">
            {rows!
              .filter((r) => r.weekStart === w)
              .map((r) => (
                <PayoutCard key={`${r.theatre.id}:${w}`} row={r} onPaid={() => setVersion((v) => v + 1)} />
              ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function PayoutCard({ row: r, onPaid }: { row: AdminPayoutRow; onPaid: () => void }) {
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt] = useState(() => Date.now());
  // A new bank account just before a payout is how payout fraud usually looks: double-check it.
  const bankChangedRecently = r.bank && loadedAt - new Date(r.bank.updatedAt).getTime() < 7 * 86_400_000;

  async function markPaid(e: React.FormEvent) {
    e.preventDefault();
    if (!confirm(`Mark ${formatPaise(r.amountPaise)} to ${r.theatre.name} as paid, with reference ${reference.trim()}?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api("/admin/payouts", { method: "POST", body: { theatreId: r.theatre.id, weekStart: r.weekStart, reference } });
      onPaid();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-edge bg-panel p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold text-white">{r.theatre.name}</span>
          <span className="text-sm break-words text-muted">
            {r.theatre.city}
            {r.owner ? ` · ${r.owner.name ? `${r.owner.name}, ` : ""}${r.owner.email}` : ""}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span className="font-display text-xl font-semibold text-white">{formatPaise(r.paid?.amountPaise ?? r.amountPaise)}</span>
          <span className="text-xs text-muted">
            {r.tickets} ticket{r.tickets === 1 ? "" : "s"}
          </span>
        </span>
      </div>

      {r.paid ? (
        <p className="text-sm text-emerald-300">
          Paid {paidOn(r.paid.paidAt)} to account ending {r.paid.accountLast4}
          {r.paid.reference ? ` · Ref ${r.paid.reference}` : ""}
        </p>
      ) : r.bank ? (
        <>
          <dl className="grid gap-x-6 gap-y-2 rounded-xl bg-raised p-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted">Name</dt>
              <dd className="text-fg select-all">{r.bank.accountName}</dd>
            </div>
            <div>
              <dt className="text-muted">Account number</dt>
              <dd className="font-mono text-fg select-all">{r.bank.accountNumber}</dd>
            </div>
            <div>
              <dt className="text-muted">IFSC</dt>
              <dd className="font-mono text-fg select-all">{r.bank.ifsc}</dd>
            </div>
          </dl>
          {bankChangedRecently && (
            <p className="text-sm text-warn-fg">
              Bank account changed on {paidOn(r.bank.updatedAt)}. Call the owner to confirm it before sending money.
            </p>
          )}
          {r.complete && (
            <form onSubmit={markPaid} className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Bank reference (UTR)"
                aria-label={`Bank reference for ${r.theatre.name}`}
                className="h-11 w-full min-w-0 rounded-xl border border-edge bg-field px-4 text-fg sm:flex-1"
              />
              <button
                type="submit"
                disabled={busy || reference.trim().length < 4}
                className="min-h-11 rounded-xl bg-accent px-5 font-semibold text-on-accent hover:bg-accent-soft disabled:opacity-60"
              >
                {busy ? "Saving…" : "Mark as paid"}
              </button>
            </form>
          )}
        </>
      ) : (
        <p className="text-sm text-warn-fg">No bank account yet: ask the owner to add it in Partner Panel → Payouts.</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
    </li>
  );
}
