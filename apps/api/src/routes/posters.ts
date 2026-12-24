/**
 * Movie posters, stored in the R2 bucket "bookit-posters" (binding POSTERS).
 *
 *   GET /posters/movies/<slug>-<random>.<ext>   public, cached for a year
 *
 * Admins upload and remove posters through /admin/movies/:id/poster (routes/admin.ts).
 * Every upload gets a new file name, so a file never changes and browsers and Cloudflare
 * may keep it forever; the old file is deleted when it is replaced.
 */
import { Hono } from "hono";
import type { Context } from "hono";
import type { AppEnv } from "../types";

/** Public address of this API, used in poster URLs ("https://api.bookit.vinaycode.com"). */
export const apiOrigin = (c: Context<AppEnv>) => (c.env.API_ORIGIN ?? new URL(c.req.url).origin).replace(/\/$/, "");

export const posters = new Hono<AppEnv>();

/** The browser shrinks posters to about 600x900 before upload; this is a safety limit. */
export const MAX_POSTER_BYTES = 2 * 1024 * 1024;

const KEY = /^movies\/[a-z0-9-]+\.(webp|jpg|png)$/;
const TYPES = { webp: "image/webp", jpg: "image/jpeg", png: "image/png" } as const;
export type PosterExt = keyof typeof TYPES;

/** The real file type from its first bytes (the Content-Type header can't be trusted). */
export function sniffImage(b: Uint8Array): PosterExt | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

export async function savePoster(bucket: R2Bucket, slug: string, bytes: Uint8Array, ext: PosterExt) {
  const random = crypto.randomUUID().slice(0, 8);
  const key = `movies/${slug.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 80)}-${random}.${ext}`;
  await bucket.put(key, bytes, {
    httpMetadata: { contentType: TYPES[ext], cacheControl: "public, max-age=31536000, immutable" },
  });
  return key;
}

/** The R2 key inside one of our poster URLs, or null for anything else (e.g. old /posters/x.jpg paths). */
export function posterKey(url: string | null, apiOrigin: string) {
  const prefix = `${apiOrigin}/posters/`;
  if (!url?.startsWith(prefix)) return null;
  const key = url.slice(prefix.length);
  return KEY.test(key) ? key : null;
}

posters.get("/posters/*", async (c) => {
  const key = c.req.path.slice("/posters/".length);
  if (!KEY.test(key)) return c.json({ error: "not_found" }, 404);

  // Cloudflare's cache at the nearest data centre first: R2 is read once per place, not per visitor.
  const cache = (caches as unknown as { default: Cache }).default;
  const cacheKey = new Request(new URL(c.req.path, c.req.url).toString());
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  const obj = await c.env.POSTERS.get(key);
  if (!obj) return c.json({ error: "not_found" }, 404);
  const res = new Response(obj.body, {
    headers: {
      "Content-Type": obj.httpMetadata?.contentType ?? "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
      ETag: obj.httpEtag,
      "X-Content-Type-Options": "nosniff",
    },
  });
  c.executionCtx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
});
