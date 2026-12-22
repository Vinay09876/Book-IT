import { z } from "zod";
import { seatLayoutSchema, layoutSeatIds } from "./seat-layout";

/** Indian GSTIN: 2-digit state code, PAN, entity number, Z, check character. */
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** A theatre owner's application (POST /partner/theatres) and profile edits. */
export const theatreProfileSchema = z.object({
  name: z.string().trim().min(2, { error: "Enter the theatre's name" }).max(80),
  cityId: z.uuid({ error: "Choose a city" }),
  address: z.string().trim().min(8, { error: "Enter the full address" }).max(240),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, { error: "Enter a 6-digit PIN code" }),
  phone: z
    .string()
    .trim()
    .transform((p) => p.replace(/[\s-]/g, "").replace(/^(\+91|0)/, ""))
    .pipe(z.string().regex(/^[6-9]\d{9}$/, { error: "Enter a 10-digit mobile number" })),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine((g) => g === "" || GSTIN.test(g), { error: "That GSTIN doesn't look right (15 characters)" })
    .optional()
    .transform((g) => g || null),
});
export type TheatreProfileInput = z.input<typeof theatreProfileSchema>;

/** Max seats in one screen (a big multiplex hall is ~600). */
export const MAX_SCREEN_SEATS = 1000;

/** Create or edit a screen (name + seat layout). */
export const screenSchema = z
  .object({
    name: z.string().trim().min(1, { error: "Name the screen, e.g. Screen 1" }).max(40),
    layout: seatLayoutSchema,
  })
  .refine((s) => layoutSeatIds(s.layout).length > 0, { error: "Add at least one seat" })
  .refine((s) => layoutSeatIds(s.layout).length <= MAX_SCREEN_SEATS, { error: `At most ${MAX_SCREEN_SEATS} seats per screen` });
export type ScreenInput = z.infer<typeof screenSchema>;

export type TheatreStatus = "pending" | "active" | "suspended";

/** A theatre as its members see it in the partner panel. */
export interface PartnerTheatre {
  id: string;
  name: string;
  slug: string;
  status: TheatreStatus;
  role: "owner" | "staff";
  address: string;
  pincode: string | null;
  phone: string | null;
  gstin: string | null;
  convenienceFeePaise: number;
  city: { id: string; name: string; slug: string };
  screens: { id: string; name: string; capacity: number; isActive: boolean }[];
  createdAt: string;
}

/** Seat-layout builder: the seat types a theatre can use. */
export const SEAT_TYPE_OPTIONS = [
  { key: "classic", label: "Classic" },
  { key: "premium", label: "Premium" },
  { key: "recliner", label: "Recliner" },
  { key: "sofa", label: "Sofa" },
] as const;
