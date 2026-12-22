"use client";

import { useEffect, useMemo, useState } from "react";
import type { TheatreProfileInput } from "@bookit/shared";
import type { City } from "@/lib/api";
import { errorMessage, fieldErrors } from "@/lib/partner-api";
import { API_URL } from "@/lib/session";

const field =
  "min-h-12 w-full rounded-xl border border-edge bg-field px-4 text-fg placeholder:text-muted focus:border-accent aria-[invalid=true]:border-red-400";

/** Theatre details: used to apply, and to edit the profile later. */
export function TheatreForm({
  initial,
  submitLabel,
  cityLocked = false,
  onSubmit,
}: {
  initial?: Partial<TheatreProfileInput>;
  submitLabel: string;
  /** Approved theatres can't change city. */
  cityLocked?: boolean;
  onSubmit: (values: TheatreProfileInput) => Promise<void>;
}) {
  const [values, setValues] = useState<TheatreProfileInput>({
    name: initial?.name ?? "",
    cityId: initial?.cityId ?? "",
    address: initial?.address ?? "",
    pincode: initial?.pincode ?? "",
    phone: initial?.phone ?? "",
    gstin: initial?.gstin ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cities, setCities] = useState<City[]>([]);

  useEffect(() => {
    fetch(`${API_URL}/cities?v=3`)
      .then((r) => r.json() as Promise<City[]>)
      .then(setCities)
      .catch(() => setMessage("Couldn’t load the city list. Please refresh."));
  }, []);
  const byState = useMemo(() => {
    const m = new Map<string, City[]>();
    for (const c of [...cities].sort((a, b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name)))
      m.set(c.state, [...(m.get(c.state) ?? []), c]);
    return [...m.entries()];
  }, [cities]);

  const set = (k: keyof TheatreProfileInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setValues((v) => ({ ...v, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      await onSubmit(values);
    } catch (err) {
      setErrors(fieldErrors(err));
      setMessage(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const err = (k: string) =>
    errors[k] ? (
      <span id={`${k}-error`} className="text-sm text-red-300">
        {errors[k]}
      </span>
    ) : null;
  const a11y = (k: string) => ({ "aria-invalid": !!errors[k], "aria-describedby": errors[k] ? `${k}-error` : undefined });

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-fg2">Theatre name</span>
        <input className={field} value={values.name} onChange={set("name")} placeholder="e.g. Sri Lakshmi Cinemas" autoComplete="organization" {...a11y("name")} />
        {err("name")}
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-fg2">City</span>
        <select className={field} value={values.cityId} onChange={set("cityId")} disabled={cityLocked} {...a11y("cityId")}>
          <option value="">Choose your city</option>
          {byState.map(([state, list]) => (
            <optgroup key={state} label={state}>
              {list.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {cityLocked && <span className="text-xs text-muted">To move an approved theatre to another city, contact support.</span>}
        {err("cityId")}
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-fg2">Full address</span>
        <textarea
          className={`${field} min-h-24 py-3`}
          value={values.address}
          onChange={set("address")}
          placeholder="Building, street, area"
          autoComplete="street-address"
          {...a11y("address")}
        />
        {err("address")}
      </label>
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-fg2">PIN code</span>
          <input className={field} value={values.pincode} onChange={set("pincode")} inputMode="numeric" maxLength={6} autoComplete="postal-code" {...a11y("pincode")} />
          {err("pincode")}
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-fg2">Phone (for Book It to contact you)</span>
          <input className={field} value={values.phone} onChange={set("phone")} inputMode="tel" placeholder="10-digit mobile" autoComplete="tel" {...a11y("phone")} />
          {err("phone")}
        </label>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-fg2">
          GSTIN <span className="text-muted">(optional)</span>
        </span>
        <input
          className={`${field} uppercase`}
          value={values.gstin ?? ""}
          onChange={set("gstin")}
          maxLength={15}
          placeholder="15 characters, if registered"
          {...a11y("gstin")}
        />
        {err("gstin")}
      </label>
      {message && (
        <p role="alert" className="rounded-xl border border-red-400/30 bg-panel p-3 text-sm text-red-200">
          {message}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="flex min-h-12 items-center justify-center rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft disabled:opacity-60"
      >
        {busy ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}
