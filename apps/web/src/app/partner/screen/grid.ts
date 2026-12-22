/**
 * The seat-layout builder's grid: rows of on/off cells with one seat type per row.
 * Converts to and from the stored SeatLayout (row A nearest the screen, seats numbered
 * left to right skipping gaps, rows with no seats left out).
 */
import { SEAT_TYPE_OPTIONS, type SeatLayout } from "@bookit/shared";

export interface GridRow {
  type: string;
  on: boolean[];
}
export interface Grid {
  cols: number;
  rows: GridRow[];
}

export const MAX_ROWS = 60; // layout limit
export const MAX_COLS = 60;

/** A, B … Z, AA, AB … (the layout allows up to two letters). */
export function rowLabel(i: number): string {
  const L = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  return i < 26 ? L[i]! : L[Math.floor(i / 26) - 1]! + L[i % 26]!;
}

/** Labels for the grid's rows: empty rows get none (they're dropped on save). */
export function gridLabels(grid: Grid): (string | null)[] {
  let n = 0;
  return grid.rows.map((r) => (r.on.some(Boolean) ? rowLabel(n++) : null));
}

export function presetGrid(rows: number, cols: number, aisles: number[], types: string[]): Grid {
  return {
    cols,
    rows: Array.from({ length: rows }, (_, i) => ({
      type: types[Math.min(types.length - 1, Math.floor((i / rows) * types.length))]!,
      on: Array.from({ length: cols }, (_, c) => !aisles.includes(c)),
    })),
  };
}

export const PRESETS = [
  { label: "Small hall · about 90 seats", make: () => presetGrid(8, 13, [6], ["classic", "classic", "classic", "premium"]) },
  { label: "Medium hall · about 200 seats", make: () => presetGrid(12, 20, [4, 15], ["classic", "classic", "premium"]) },
  { label: "Large hall · about 400 seats", make: () => presetGrid(18, 26, [5, 20], ["classic", "classic", "premium", "recliner"]) },
] as const;

export function toLayout(grid: Grid): SeatLayout {
  const labels = gridLabels(grid);
  const rows: SeatLayout["rows"] = [];
  grid.rows.forEach((r, i) => {
    const label = labels[i];
    if (!label) return;
    let n = 0;
    const cells = r.on.slice(0, grid.cols).map((on) => (on ? { id: `${label}${++n}`, type: r.type } : null));
    // Gaps at the row's ends only shift it sideways; keep them so the hall's shape shows.
    rows.push({ label, cells });
  });
  const used = new Set(rows.flatMap((r) => r.cells.map((c) => c?.type)));
  const known: SeatLayout["seatTypes"] = SEAT_TYPE_OPTIONS.filter((t) => used.has(t.key)).map((t) => ({ key: t.key, label: t.label }));
  // Older screens may use a type outside the builder's list: keep it rather than fail.
  for (const k of used) if (k && !known.some((t) => t.key === k)) known.push({ key: k, label: k });
  return { seatTypes: known, rows };
}

export function fromLayout(layout: SeatLayout): Grid {
  const cols = Math.max(1, ...layout.rows.map((r) => r.cells.length));
  return {
    cols,
    rows: layout.rows.map((r) => ({
      type: r.cells.find((c) => c)?.type ?? "classic",
      on: Array.from({ length: cols }, (_, i) => !!r.cells[i]),
    })),
  };
}

export function seatCounts(grid: Grid) {
  const counts = new Map<string, number>();
  for (const r of grid.rows) {
    const n = r.on.slice(0, grid.cols).filter(Boolean).length;
    if (n) counts.set(r.type, (counts.get(r.type) ?? 0) + n);
  }
  return counts;
}
