/**
 * Development posters: image files in apps/web/public/posters/<movie-slug>.<ext>,
 * served by the web app at /posters/<movie-slug>.<ext>. The folder is gitignored:
 * real posters come from distributors and will live in R2 before launch.
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const POSTER_DIR = fileURLToPath(new URL("../../../apps/web/public/posters/", import.meta.url));
export const POSTER_EXTS = ["jpg", "jpeg", "png", "webp", "avif"] as const;

/** The public URL of a saved poster for this slug, or null if none is saved. */
export function posterUrlFor(slug: string): string | null {
  const ext = POSTER_EXTS.find((e) => existsSync(`${POSTER_DIR}${slug}.${e}`));
  return ext ? `/posters/${slug}.${ext}` : null;
}
