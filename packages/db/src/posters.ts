/**
 * Attach poster images to movies (development).
 *
 *   1. Save images in posters-inbox/ at the repo root, named after the movie,
 *      e.g. "Idupu Kayitham.jpg" or "the-maze.png".
 *   2. npm run posters
 *
 * Each match is copied to apps/web/public/posters/<slug>.<ext> and the movie's
 * poster_url is set. Re-running is safe. `npm run db:seed -- --reset` keeps them.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { extname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { createDb } from "./index";
import { POSTER_DIR, POSTER_EXTS } from "./poster-files";
import * as s from "./schema";

try {
  process.loadEnvFile(".env");
} catch {}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL missing. See SETUP_ACCOUNTS.md step 2.");

const INBOX = fileURLToPath(new URL("../../../posters-inbox/", import.meta.url));
const key = (t: string) =>
  t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function main() {
  mkdirSync(INBOX, { recursive: true });
  mkdirSync(POSTER_DIR, { recursive: true });
  const db = createDb(process.env.DATABASE_URL!);
  const movies = await db
    .select({ id: s.movies.id, title: s.movies.title, slug: s.movies.slug, posterUrl: s.movies.posterUrl })
    .from(s.movies);

  const files = readdirSync(INBOX).filter((f) =>
    (POSTER_EXTS as readonly string[]).includes(extname(f).slice(1).toLowerCase()),
  );
  const done = new Set<string>();
  for (const file of files) {
    const ext = extname(file).slice(1).toLowerCase();
    const k = key(basename(file, extname(file)));
    const movie = movies.find((m) => key(m.title) === k || m.slug === k);
    if (!movie) {
      console.log(`  ? ${file}: no movie with this title`);
      continue;
    }
    for (const e of POSTER_EXTS) {
      const old = `${POSTER_DIR}${movie.slug}.${e}`;
      if (e !== ext && existsSync(old)) rmSync(old);
    }
    copyFileSync(`${INBOX}${file}`, `${POSTER_DIR}${movie.slug}.${ext}`);
    const url = `/posters/${movie.slug}.${ext}`;
    await db.update(s.movies).set({ posterUrl: url, updatedAt: new Date() }).where(eq(s.movies.id, movie.id));
    movie.posterUrl = url;
    done.add(movie.id);
    console.log(`  ✓ ${movie.title}`);
  }

  const missing = movies.filter((m) => !m.posterUrl);
  console.log(`\n${done.size} poster(s) attached. ${missing.length} movie(s) still without a poster:`);
  for (const m of missing) console.log(`  - ${m.title}`);
  if (done.size) console.log("\nRestart `npm run dev` (or preview) to clear cached movie data.");
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
