import { z } from "zod";

/**
 * A screen's seat layout. Stored as JSON on `screens.layout`.
 *
 * rows[] are drawn top (farthest from the screen) to bottom, or the reverse; the UI decides.
 * Each row's `cells` is a left-to-right list where `null` is a gap (aisle / empty space).
 */
export const seatSchema = z.object({
  /** Unique within the screen, e.g. "A1". */
  id: z.string().regex(/^[A-Z]{1,2}\d{1,3}$/),
  /** Must match a key in `seatTypes`. */
  type: z.string().min(1),
});
export type Seat = z.infer<typeof seatSchema>;

export const seatRowSchema = z.object({
  label: z.string().regex(/^[A-Z]{1,2}$/),
  cells: z.array(seatSchema.nullable()).min(1).max(80),
});
export type SeatRow = z.infer<typeof seatRowSchema>;

export const seatTypeSchema = z.object({
  /** e.g. "recliner", "premium", "regular" */
  key: z.string().regex(/^[a-z0-9_-]+$/),
  label: z.string().min(1),
});

export const seatLayoutSchema = z
  .object({
    seatTypes: z.array(seatTypeSchema).min(1),
    rows: z.array(seatRowSchema).min(1).max(60),
  })
  .superRefine((layout, ctx) => {
    const types = new Set(layout.seatTypes.map((t) => t.key));
    const ids = new Set<string>();
    for (const row of layout.rows) {
      for (const seat of row.cells) {
        if (!seat) continue;
        if (ids.has(seat.id)) ctx.addIssue({ code: "custom", message: `Duplicate seat id ${seat.id}` });
        ids.add(seat.id);
        if (!types.has(seat.type))
          ctx.addIssue({ code: "custom", message: `Seat ${seat.id} has unknown type ${seat.type}` });
      }
    }
  });
export type SeatLayout = z.infer<typeof seatLayoutSchema>;

/** Flat list of every seat id in a layout. */
export function layoutSeatIds(layout: SeatLayout): string[] {
  return layout.rows.flatMap((r) => r.cells.filter((c): c is Seat => c !== null).map((c) => c.id));
}

/** Map seatId -> seat type key. */
export function layoutSeatTypes(layout: SeatLayout): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of layout.rows) for (const c of r.cells) if (c) m.set(c.id, c.type);
  return m;
}

/** Prices per seat type for a show, in paise. */
export const showPricesSchema = z.record(z.string(), z.number().int().nonnegative());
export type ShowPrices = z.infer<typeof showPricesSchema>;
