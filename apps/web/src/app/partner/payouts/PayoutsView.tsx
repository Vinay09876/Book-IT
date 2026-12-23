"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { formatPaise, type PartnerPayouts, type PartnerTheatre } from "@bookit/shared";
import { RequireSignIn } from "@/components/RequireSignIn";
import { api, errorMessage, fieldErrors } from "@/lib/partner-api";
import { paidOn, payDay, weekLabel } from "../../payout-format";

export function PayoutsView() {
  const id = useSearchParams().get("theatre") ?? "";
  return <RequireSignIn title="Sign in to see your payouts">{() => <Payouts key={id} theatreId={id} />}</RequireSignIn>;
}

function Payouts({ theatreId }: { theatreId: string }) {
  const [theatre, setTheatre] = useState<PartnerTheatre | null>(null);
  const [data, setData] = useState<PartnerPayouts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => {
    const t = encodeURIComponent(theatreId);
    Promise.all([api<PartnerTheatre>(`/partner/theatres/${t}`), api<PartnerPayouts>(`/partner/theatres/${t}/payouts`)])
      .then(([th, p]) => {
        setTheatre(th);
        setData(p);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [theatreId]);
  useEffect(load, [load]);

  if (error) return <p className="rounded-xl border border-red-400/30 bg-panel p-4 text-red-200">{error}</p>;
  if (!theatre || !data) return <div className="h-96 animate-pulse rounded-2xl bg-panel" aria-busy="true" />;

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link href={`/partner/theatre?id=${theatre.id}`} className="text-sm font-semibold text-accent-soft hover:text-white">
          ← {theatre.name}
        </Link>
        <h1 className="font-display text-3xl font-semibold text-white">Payouts</h1>
        <ul className="flex flex-col gap-1.5 rounded-2xl border border-edge bg-panel p-5 text-sm text-fg2 [&_li]:ml-5 [&_li]:list-disc">
          <li>
            You get <b className="text-fg">100% of the ticket price</b>. Book It keeps only the convenience fee customers pay on top, and pays
            the payment charges from it.
          </li>
          <li>
            We pay <b className="text-fg">every Monday</b> for the shows of the week before (Monday to Sunday), by bank transfer. You get an
            email with the bank reference.
          </li>
          <li>Refunded tickets aren’t counted. Tickets sold at your counter aren’t either: you already have that money.</li>
        </ul>
      </div>

      <section className="flex flex-col gap-4 rounded-2xl border border-edge bg-panel p-5 sm:p-6" aria-labelledby="bank">
        <div className="flex items-center justify-between gap-3">
          <h2 id="bank" className="font-display text-xl font-semibold text-white">
            Bank account
          </h2>
          {data.bank && !editing && (
            <button type="button" onClick={() => setEditing(true)} className="min-h-11 px-2 text-sm font-semibold text-accent-soft hover:text-white">
              Change
            </button>
          )}
        </div>
        {data.bank && !editing ? (
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
            <Item term="Name on account">{data.bank.accountName}</Item>
            <Item term="Account number">•••• {data.bank.accountLast4}</Item>
            <Item term="IFSC">{data.bank.ifsc}</Item>
          </dl>
        ) : (
          <BankForm
            theatreId={theatre.id}
            onCancel={data.bank ? () => setEditing(false) : undefined}
            onSaved={() => {
              setEditing(false);
              load();
            }}
          />
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="weeks">
        <h2 id="weeks" className="font-display text-xl font-semibold text-white">
          Weekly payouts
        </h2>
        {data.weeks.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-edge p-6 text-fg2">No ticket sales in the last 12 weeks yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {data.weeks.map((w) => (
              <li key={w.weekStart} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-edge bg-panel p-4">
                <span className="flex flex-col">
                  <span className="font-semibold text-white">Shows of {weekLabel(w.weekStart)}</span>
                  <span className="text-sm text-muted">
                    {w.tickets} ticket{w.tickets === 1 ? "" : "s"}
                  </span>
                </span>
                <span className="flex flex-col items-end text-right">
                  <span className="font-display text-lg font-semibold text-white">{formatPaise(w.paid?.amountPaise ?? w.amountPaise)}</span>
                  {w.paid ? (
                    <span className="text-xs text-emerald-300">
                      Paid {paidOn(w.paid.paidAt)}
                      {w.paid.reference ? ` · Ref ${w.paid.reference}` : ""}
                    </span>
                  ) : w.complete ? (
                    <span className="text-xs text-warn-fg">Due {payDay(w.weekStart)}</span>
                  ) : (
                    <span className="text-xs text-muted">This week, so far</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function BankForm({ theatreId, onCancel, onSaved }: { theatreId: string; onCancel?: () => void; onSaved: () => void }) {
  const [v, setV] = useState({ accountName: "", accountNumber: "", confirm: "", ifsc: "" });
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    setError(null);
    if (v.accountNumber.replace(/[\s-]/g, "") !== v.confirm.replace(/[\s-]/g, "")) {
      setErrors({ confirm: "The account numbers don’t match" });
      return;
    }
    setBusy(true);
    try {
      await api(`/partner/theatres/${theatreId}/bank`, { method: "PUT", body: { accountName: v.accountName, accountNumber: v.accountNumber, ifsc: v.ifsc } });
      onSaved();
    } catch (err) {
      const f = fieldErrors(err);
      setErrors(f);
      if (!Object.keys(f).length) setError(errorMessage(err));
      setBusy(false);
    }
  }

  const input = "h-12 w-full rounded-xl border border-edge bg-field px-4 text-fg aria-[invalid=true]:border-red-400";
  const field = (k: keyof typeof v, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-white">{label}</span>
      <input value={v[k]} onChange={set(k)} aria-invalid={!!errors[k]} className={input} autoComplete="off" {...props} />
      {errors[k] && <span className="text-sm text-red-300">{errors[k]}</span>}
    </label>
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p className="text-sm text-fg2">Add the account your theatre’s money should go to. Only you and Book It can see it.</p>
      {field("accountName", "Name on the bank account")}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("accountNumber", "Account number", { inputMode: "numeric" })}
        {field("confirm", "Account number again", { inputMode: "numeric", onPaste: (e) => e.preventDefault() })}
      </div>
      {field("ifsc", "IFSC code", { placeholder: "e.g. SBIN0001234", style: { textTransform: "uppercase" } })}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="min-h-12 rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft disabled:opacity-60">
          {busy ? "Saving…" : "Save bank account"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="min-h-11 px-3 text-sm font-semibold text-muted hover:text-white">
            Cancel
          </button>
        )}
        {error && (
          <span role="alert" className="text-sm text-red-300">
            {error}
          </span>
        )}
      </div>
    </form>
  );
}

function Item({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted">{term}</dt>
      <dd className="text-fg">{children}</dd>
    </div>
  );
}
