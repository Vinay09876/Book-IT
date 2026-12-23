"use client";

import { demandPrice, MAX_DEMAND_STEPS, stepSeats, type DemandPricing } from "@bookit/shared";
import { ApiError } from "@/lib/partner-api";
import { rupees } from "./dates";

/** The form's own state: text boxes hold rupees and percentages as typed. */
export interface DemandForm {
  on: boolean;
  steps: { pct: string; add: string }[];
  max: string;
}

const DEFAULT_STEPS = [
  { pct: "50", add: "20" },
  { pct: "80", add: "40" },
];

/** Form state for an existing rule (or a sensible starting point when there is none). */
export function demandForm(rule: DemandPricing | null | undefined, basePaise: number[] = []): DemandForm {
  if (rule)
    return {
      on: true,
      steps: rule.steps.map((s) => ({ pct: String(s.soldPct), add: String(s.addPaise / 100) })),
      max: String(rule.maxPaise / 100),
    };
  const top = Math.max(0, ...basePaise) / 100;
  return { on: false, steps: DEFAULT_STEPS, max: top ? String(top + 50) : "" };
}

/** What the API expects: null when switched off. */
export function demandRule(f: DemandForm): DemandPricing | null {
  if (!f.on) return null;
  return {
    steps: f.steps.map((s) => ({ soldPct: Math.round(Number(s.pct)) || 0, addPaise: Math.round(Number(s.add) * 100) || 0 })),
    maxPaise: Math.round(Number(f.max) * 100) || 0,
  };
}

/** The API's first complaint about the demand-pricing part, said in plain words. */
export function demandError(e: unknown): string | null {
  if (!(e instanceof ApiError)) return null;
  for (const d of e.details ?? []) {
    const p = d.path ?? [];
    if (p[0] !== "demandPricing") continue;
    if (p[1] === "steps" && typeof p[2] === "number") return `Price rise ${p[2] + 1}: ${d.message}`;
    if (p[1] === "maxPaise") return `Highest price: ${d.message}`;
    return d.message;
  }
  return null;
}

const box =
  "h-11 w-20 rounded-xl border border-edge bg-field px-3 text-fg focus:border-accent aria-[invalid=true]:border-red-400";

/**
 * "Raise prices automatically as seats sell". `prices` are the base prices in paise (per seat type)
 * and `capacity` the screen's seats, for the example line.
 */
export function DemandPricingFields({
  value,
  onChange,
  prices,
  capacity,
  error,
}: {
  value: DemandForm;
  onChange: (v: DemandForm) => void;
  prices: Record<string, number>;
  capacity?: number;
  error?: string | null;
}) {
  const set = (patch: Partial<DemandForm>) => onChange({ ...value, ...patch });
  const setStep = (i: number, patch: Partial<DemandForm["steps"][number]>) =>
    set({ steps: value.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) });

  // Example for the cheapest seat type, so the owner sees what customers will pay.
  const rule = demandRule(value);
  const example = (() => {
    if (!rule) return null;
    const [key, base] = Object.entries(prices).sort((a, b) => a[1] - b[1])[0] ?? [];
    if (!key || !base) return null;
    const parts = [`${key[0]!.toUpperCase()}${key.slice(1)} ${rupees(base)}`];
    for (const s of rule.steps) {
      if (!s.soldPct || !s.addPaise) return null;
      const seats = capacity ? ` (${stepSeats(s.soldPct, capacity)} seats)` : "";
      parts.push(`${rupees(demandPrice(base, s.addPaise, rule.maxPaise || Infinity))} from ${s.soldPct}% sold${seats}`);
    }
    return parts.join(" → ");
  })();

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-3">
      <label className="flex min-h-11 items-center gap-3 text-fg">
        <input type="checkbox" checked={value.on} onChange={(e) => set({ on: e.target.checked })} className="size-5 shrink-0 accent-accent" />
        <span>
          <span className="font-semibold text-white">Raise prices automatically as seats sell</span>
          <span className="block text-sm text-muted">Optional. Busy shows earn more without you changing prices by hand.</span>
        </span>
      </label>

      {value.on && (
        <>
          <ul className="flex flex-col gap-2">
            {value.steps.map((s, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg2">
                <span>When</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={10}
                  max={95}
                  value={s.pct}
                  onChange={(e) => setStep(i, { pct: e.target.value })}
                  aria-label={`Price rise ${i + 1}: percent of seats sold`}
                  className={box}
                />
                <span>% of seats are sold, add ₹</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={500}
                  value={s.add}
                  onChange={(e) => setStep(i, { add: e.target.value })}
                  aria-label={`Price rise ${i + 1}: rupees added to every seat`}
                  className={box}
                />
                <span>to every seat</span>
                {value.steps.length > 1 && (
                  <button
                    type="button"
                    onClick={() => set({ steps: value.steps.filter((_, j) => j !== i) })}
                    className="min-h-11 px-2 font-semibold text-muted hover:text-white"
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
          {value.steps.length < MAX_DEMAND_STEPS && (
            <button
              type="button"
              onClick={() => {
                const last = value.steps.at(-1);
                const pct = Math.min(95, (Number(last?.pct) || 40) + 20);
                const add = (Number(last?.add) || 10) + 20;
                set({ steps: [...value.steps, { pct: String(pct), add: String(add) }] });
              }}
              className="min-h-11 self-start text-sm font-semibold text-accent-soft hover:text-white"
            >
              + Add another price rise
            </button>
          )}
          <label className="flex flex-wrap items-center gap-2 text-sm text-fg2">
            <span>No seat goes above ₹</span>
            <input
              type="number"
              inputMode="numeric"
              min={10}
              max={5000}
              value={value.max}
              onChange={(e) => set({ max: e.target.value })}
              aria-label="Highest price for any seat"
              className={`${box} w-24`}
            />
          </label>
          {example && <p className="text-sm text-fg">{example}</p>}
          <p className="text-xs text-muted">
            Each amount is the total added from that point (not on top of the step before). Customers see the current
            price before they pay, and it stays fixed while they pay. Some states cap ticket prices: keep the highest
            price within your state’s limit.
          </p>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
