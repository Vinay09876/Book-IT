import { z } from "zod";

/** Ticket price limits per seat, in paise (₹10 to ₹5,000). */
export const MIN_PRICE_PAISE = 1_000;
export const MAX_PRICE_PAISE = 500_000;

// ---------- demand pricing ----------
/**
 * A theatre can let prices rise on their own as a show fills up: "when 50% of seats are sold, add
 * ₹20 to every seat". Each step names the TOTAL amount added from then on, so steps only go up.
 * A cap keeps prices under a limit (some states cap ticket prices by law).
 *
 * Fairness rules:
 * - A customer pays the price shown when they held their seats, even if the show fills up while
 *   they pay. The booking that crosses a threshold still pays the old price.
 * - Prices only go up with sales; they come down again only if seats are freed by refunds.
 */
export const MAX_DEMAND_STEPS = 3;
export const DEMAND_MIN_ADD_PAISE = 500; // ₹5
export const DEMAND_MAX_ADD_PAISE = 50_000; // ₹500

export const demandPricingSchema = z
  .object({
    steps: z
      .array(
        z.object({
          soldPct: z
            .number({ error: "Enter a percentage" })
            .int({ error: "Use a whole number" })
            .min(10, { error: "At least 10%" })
            .max(95, { error: "At most 95%" }),
          addPaise: z
            .number({ error: "Enter an amount" })
            .int()
            .min(DEMAND_MIN_ADD_PAISE, { error: "At least ₹5" })
            .max(DEMAND_MAX_ADD_PAISE, { error: "At most ₹500" }),
        }),
      )
      .min(1, { error: "Add at least one step" })
      .max(MAX_DEMAND_STEPS, { error: `At most ${MAX_DEMAND_STEPS} steps` }),
    /** No seat goes above this price through demand pricing. */
    maxPaise: z
      .number({ error: "Enter the highest price" })
      .int()
      .min(MIN_PRICE_PAISE, { error: "At least ₹10" })
      .max(MAX_PRICE_PAISE, { error: "At most ₹5,000" }),
  })
  .superRefine((v, ctx) => {
    for (let i = 1; i < v.steps.length; i++) {
      if (v.steps[i]!.soldPct <= v.steps[i - 1]!.soldPct)
        ctx.addIssue({ code: "custom", path: ["steps", i, "soldPct"], message: "Must be higher than the step before" });
      if (v.steps[i]!.addPaise <= v.steps[i - 1]!.addPaise)
        ctx.addIssue({ code: "custom", path: ["steps", i, "addPaise"], message: "Must be more than the step before" });
    }
  });
export type DemandPricing = z.infer<typeof demandPricingSchema>;

/** Seats that must be sold before a step starts. */
export function stepSeats(soldPct: number, capacity: number): number {
  return Math.max(1, Math.ceil((soldPct * capacity) / 100));
}

/** Amount added to every seat once `sold` seats are sold (0 before the first step). */
export function demandAddPaise(rule: DemandPricing | null | undefined, sold: number, capacity: number): number {
  if (!rule || capacity <= 0) return 0;
  let add = 0;
  for (const s of rule.steps) if (sold >= stepSeats(s.soldPct, capacity)) add = s.addPaise;
  return add;
}

/** One seat type's price after demand pricing. A base price already at or above the cap stays as it is. */
export function demandPrice(base: number, add: number, maxPaise: number): number {
  if (add <= 0 || base >= maxPaise) return base;
  return Math.min(maxPaise, base + add);
}

/** The prices customers pay right now, per seat type. */
export function effectivePrices(
  base: Record<string, number>,
  rule: DemandPricing | null | undefined,
  sold: number,
  capacity: number,
): Record<string, number> {
  const add = demandAddPaise(rule, sold, capacity);
  if (!rule || add === 0) return base;
  return Object.fromEntries(Object.entries(base).map(([k, v]) => [k, demandPrice(v, add, rule.maxPaise)]));
}

/**
 * The next price rise, for the "prices go up after N more seats" note. Null when there is none,
 * or when the cap means nobody's price would actually change.
 */
export function nextDemandStep(
  base: Record<string, number>,
  rule: DemandPricing | null | undefined,
  sold: number,
  capacity: number,
): { seatsLeft: number; risePaise: number } | null {
  if (!rule || capacity <= 0) return null;
  const now = demandAddPaise(rule, sold, capacity);
  for (const s of rule.steps) {
    const at = stepSeats(s.soldPct, capacity);
    if (sold >= at || at > capacity) continue;
    // The biggest rise any seat type would see (the cap can make it smaller than the step).
    let rise = 0;
    for (const b of Object.values(base)) rise = Math.max(rise, demandPrice(b, s.addPaise, rule.maxPaise) - demandPrice(b, now, rule.maxPaise));
    if (rise <= 0) continue;
    return { seatsLeft: at - sold, risePaise: rise };
  }
  return null;
}
