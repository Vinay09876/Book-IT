/**
 * Fill in missing movie descriptions from Wikipedia's opening paragraph (CC BY-SA 4.0: the
 * page link is saved in `synopsis_source` and the site shows the credit). Never overwrites a
 * description that's already there, so text written by an admin always wins.
 *
 *   npm run db:synopses            # fill missing ones
 *   npm run db:synopses -- --dry   # only show what would be saved
 */
import { and, eq, inArray, isNull } from "drizzle-orm";
import { createDb } from "./index";
import * as s from "./schema";

try {
  process.loadEnvFile(".env");
} catch {}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL missing. See SETUP_ACCOUNTS.md step 2.");
const db = createDb(process.env.DATABASE_URL);
const dry = process.argv.includes("--dry");

/** Wikimedia asks automated clients for a descriptive User-Agent and a gentle request rate. */
const HEADERS = { "User-Agent": "bookit-catalogue/0.1 (movie listings)" };
const PAUSE_MS = 1500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson<T>(url: string): Promise<T | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    await sleep(PAUSE_MS * (attempt + 1));
    const res = await fetch(url, { headers: HEADERS });
    if (res.status === 429) continue;
    if (!res.ok) return null;
    return (await res.json()) as T;
  }
  return null;
}

/** English Wikipedia page title linked from a Wikidata item. */
async function titleFromWikidata(qid: string) {
  const d = await getJson<{ entities?: Record<string, { sitelinks?: { enwiki?: { title: string } } }> }>(
    `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=sitelinks&sitefilter=enwiki&format=json`,
  );
  return d?.entities?.[qid]?.sitelinks?.enwiki?.title ?? null;
}

/** Best search hit for a film without a Wikidata link (checked strictly afterwards). */
async function titleFromSearch(title: string, year: string | null, language: string | undefined) {
  const q = `"${title}" ${year ?? ""} ${language ?? ""} film`;
  const d = await getJson<{ query?: { search?: { title: string }[] } }>(
    `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=3&format=json`,
  );
  return d?.query?.search?.map((r) => r.title) ?? [];
}

interface Summary {
  type: string;
  title: string;
  extract?: string;
  content_urls?: { desktop?: { page?: string } };
}

const normalise = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Accept a page only if it is clearly about this film: the page is named after it, its first
 * sentence says it "is a … film" (not a soundtrack or a list), the year matches, and when we
 * know the director, the director is named.
 */
function matches(sum: Summary, movie: { title: string; year: string | null; director: string | null }) {
  const text = sum.extract ?? "";
  if (sum.type !== "standard" || /^list of/i.test(sum.title) || text.length < 80) return false;
  if (!normalise(sum.title).startsWith(normalise(movie.title))) return false;
  const first = text.split(/\.\s/)[0] ?? "";
  if (!/\b(is|was) an? [^.]*\bfilm\b/i.test(first) || /soundtrack|album/i.test(first)) return false;
  if (movie.year && !text.includes(movie.year) && !sum.title.includes(movie.year)) return false;
  if (movie.director) {
    const surname = movie.director.trim().split(/\s+/).at(-1)!.toLowerCase();
    if (!text.toLowerCase().includes(surname)) return false;
  }
  return true;
}

try {
  const movies = await db
    .select({
      id: s.movies.id,
      title: s.movies.title,
      wikidataId: s.movies.wikidataId,
      releaseDate: s.movies.releaseDate,
      languages: s.movies.languages,
      cast: s.movies.cast,
    })
    .from(s.movies)
    .where(and(isNull(s.movies.synopsis), inArray(s.movies.status, ["now_showing", "coming_soon"])));

  let saved = 0;
  for (const m of movies) {
    const year = m.releaseDate ? String(m.releaseDate).slice(0, 4) : null;
    const director = m.cast.find((c) => c.role === "Director")?.name ?? null;
    // Usual page names first ("Bhogi (2026 film)", "Bhogi (film)", "Bhogi"), then a search.
    const candidates = m.wikidataId
      ? [await titleFromWikidata(m.wikidataId)].filter((t): t is string => !!t)
      : [
          ...(year ? [`${m.title} (${year} film)`] : []),
          `${m.title} (film)`,
          m.title,
          ...(await titleFromSearch(m.title, year, m.languages[0])),
        ];

    let found: Summary | null = null;
    for (const c of new Set(candidates)) {
      const sum = await getJson<Summary>(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(c.replaceAll(" ", "_"))}`);
      if (sum && matches(sum, { title: m.title, year, director })) {
        found = sum;
        break;
      }
    }
    if (!found) {
      console.log(`  ${m.title}: no Wikipedia article yet`);
      continue;
    }
    const source = found.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(found.title)}`;
    console.log(`✓ ${m.title}: ${found.extract!.slice(0, 110)}…`);
    if (!dry) {
      await db.update(s.movies).set({ synopsis: found.extract!, synopsisSource: source }).where(and(eq(s.movies.id, m.id), isNull(s.movies.synopsis)));
    }
    saved++;
  }
  console.log(`${dry ? "Would save" : "Saved"} ${saved} of ${movies.length} missing descriptions.`);
} finally {
  await db.$client.end();
}
