/**
 * Sample theatres (fictional names) so each launch city has something to book until real
 * theatres join through the partner panel. Used by the seed and by `npm run db:demo-theatres`.
 */
import { layoutSeatIds, seatLayoutSchema, type SeatLayout } from "@bookit/shared";

/** Rows of seats with aisles; type chosen by row. */
export function buildLayout(rows: { labels: string; type: string }[], perRow: number, aisles: number[]): SeatLayout {
  const layout: SeatLayout = {
    seatTypes: [
      { key: "classic", label: "Classic" },
      { key: "premium", label: "Premium" },
      { key: "recliner", label: "Recliner" },
    ].filter((t) => rows.some((r) => r.type === t.key)),
    rows: rows.flatMap((g) =>
      [...g.labels].map((label) => {
        const cells: SeatLayout["rows"][number]["cells"] = [];
        for (let n = 1; n <= perRow; n++) {
          cells.push({ id: `${label}${n}`, type: g.type });
          if (aisles.includes(n)) cells.push(null);
        }
        return { label, cells };
      }),
    ),
  };
  return seatLayoutSchema.parse(layout);
}

export const BIG_SCREEN = buildLayout(
  [{ labels: "ABCD", type: "classic" }, { labels: "EFGH", type: "premium" }, { labels: "IJ", type: "recliner" }],
  14,
  [4, 10],
);
export const SMALL_SCREEN = buildLayout([{ labels: "ABCDEF", type: "classic" }, { labels: "GH", type: "premium" }], 12, [6]);

export interface DemoTheatre {
  citySlug: string;
  name: string;
  slug: string;
  address: string;
  convenienceFeePaise: number;
  /** Number of screens: the first is big, the rest small. */
  screens: number;
}

export const DEMO_THEATRES: DemoTheatre[] = [
  // Mumbai
  { citySlug: "mumbai", name: "Shree Talkies", slug: "shree-talkies-andheri-west", address: "Andheri West, Mumbai", convenienceFeePaise: 2000, screens: 2 },
  { citySlug: "mumbai", name: "Ratna Cinema", slug: "ratna-cinema-dadar", address: "Dadar, Mumbai", convenienceFeePaise: 2000, screens: 2 },
  { citySlug: "mumbai", name: "Anand Picture Palace", slug: "anand-picture-palace-borivali", address: "Borivali West, Mumbai", convenienceFeePaise: 1500, screens: 1 },
  // Hyderabad
  { citySlug: "hyderabad", name: "Golconda Picture House", slug: "golconda-picture-house-kukatpally", address: "KPHB Colony, Kukatpally, Hyderabad", convenienceFeePaise: 2000, screens: 2 },
  { citySlug: "hyderabad", name: "Deccan Screens", slug: "deccan-screens-ameerpet", address: "Ameerpet, Hyderabad", convenienceFeePaise: 2000, screens: 2 },
  { citySlug: "hyderabad", name: "Lakeview Cinemas", slug: "lakeview-cinemas-gachibowli", address: "Gachibowli, Hyderabad", convenienceFeePaise: 2500, screens: 1 },
  // Vijayawada
  { citySlug: "vijayawada", name: "Krishna Riverside Cinemas", slug: "krishna-riverside-cinemas-benz-circle", address: "Benz Circle, Vijayawada", convenienceFeePaise: 1500, screens: 2 },
  { citySlug: "vijayawada", name: "Kanaka Talkies", slug: "kanaka-talkies-governorpet", address: "Governorpet, Vijayawada", convenienceFeePaise: 1500, screens: 1 },
];

/** Screens for one theatre, ready to insert. */
export const demoScreens = (theatreId: string, count: number) =>
  Array.from({ length: count }, (_, i) => {
    const layout = i === 0 ? BIG_SCREEN : SMALL_SCREEN;
    return { theatreId, name: `Screen ${i + 1}`, layout, capacity: layoutSeatIds(layout).length };
  });
