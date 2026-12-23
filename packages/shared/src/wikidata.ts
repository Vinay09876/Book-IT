/**
 * Movie metadata from Wikidata (data is CC0: free, commercial use allowed).
 * Works in Node and in Cloudflare Workers (uses fetch only).
 *
 * Wikidata has no posters (studio copyright) and runtime/certificate are often
 * missing: admins fill those in.
 */

const SPARQL_URL = "https://query.wikidata.org/sparql";
/** Wikimedia asks automated clients to send a descriptive User-Agent. */
const USER_AGENT = "bookit-catalogue/0.1 (https://bookit.vinaycode.com)";

export interface WikidataFilm {
  wikidataId: string; // e.g. "Q123456"
  title: string;
  releaseDate: string | null; // YYYY-MM-DD
  durationMin: number | null;
  languages: string[];
  genres: string[];
  cast: string[];
  director: string | null;
}

/** Wikidata language labels -> the names we show. */
const LANGUAGE_NAMES: Record<string, string> = { Bangla: "Bengali", Oriya: "Odia" };

/** "action film" -> "Action", "romantic comedy film" -> "Romantic comedy" */
function cleanGenre(g: string): string {
  const s = g.replace(/\s+film$/i, "").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const split = (v?: { value: string }) => (v?.value ? v.value.split("|").filter(Boolean) : []);

type Cell = { value: string } | undefined;

/** Runs a film query. `where` picks the films; the details below are fetched for each. */
async function queryFilms(where: string, extraSelect = "", extraWhere = "") {
  const query = `
SELECT ?film ?filmLabel (MIN(?date) AS ?released) (SAMPLE(?dur) AS ?duration)
  (GROUP_CONCAT(DISTINCT ?langLabel; separator="|") AS ?langs)
  (GROUP_CONCAT(DISTINCT ?genreLabel; separator="|") AS ?genres)
  (GROUP_CONCAT(DISTINCT ?castLabel; separator="|") AS ?cast)
  (SAMPLE(?dirLabel) AS ?director)${extraSelect}
WHERE {
  ${where}
  OPTIONAL { ?film wdt:P2047 ?dur }
  OPTIONAL { ?film wdt:P364 ?l. ?l rdfs:label ?langLabel FILTER(LANG(?langLabel)="en") }
  OPTIONAL { ?film wdt:P136 ?g. ?g rdfs:label ?genreLabel FILTER(LANG(?genreLabel)="en") }
  OPTIONAL { ?film wdt:P161 ?c. ?c rdfs:label ?castLabel FILTER(LANG(?castLabel)="en") }
  OPTIONAL { ?film wdt:P57 ?d. ?d rdfs:label ?dirLabel FILTER(LANG(?dirLabel)="en") }
  ${extraWhere}
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
} GROUP BY ?film ?filmLabel ORDER BY ?released`;

  const res = await fetch(`${SPARQL_URL}?format=json&query=${encodeURIComponent(query)}`, {
    headers: { "User-Agent": USER_AGENT, accept: "application/sparql-results+json" },
  });
  if (!res.ok) throw new Error(`Wikidata query failed: HTTP ${res.status}`);
  const json = (await res.json()) as { results: { bindings: Record<string, Cell>[] } };
  return json.results.bindings;
}

function toFilm(b: Record<string, Cell>): WikidataFilm {
  const duration = b.duration ? Math.round(Number(b.duration.value)) : NaN;
  return {
    wikidataId: b.film!.value.split("/").pop()!,
    title: b.filmLabel!.value,
    releaseDate: b.released?.value.slice(0, 10) ?? null,
    durationMin: Number.isFinite(duration) && duration > 0 ? duration : null,
    languages: split(b.langs).map((l) => LANGUAGE_NAMES[l] ?? l),
    genres: split(b.genres).map(cleanGenre).slice(0, 3),
    cast: split(b.cast).slice(0, 8),
    director: b.director?.value ?? null,
  };
}

/**
 * Indian films (country of origin India) first released between two dates.
 * Dates are YYYY-MM-DD.
 */
export async function fetchIndianFilms(from: string, to: string): Promise<WikidataFilm[]> {
  const rows = await queryFilms(`?film wdt:P31 wd:Q11424; wdt:P495 wd:Q668; wdt:P577 ?date.
  FILTER(?date >= "${from}T00:00:00Z"^^xsd:dateTime && ?date <= "${to}T23:59:59Z"^^xsd:dateTime)`);
  return rows.map(toFilm);
}

/** One film by its Wikidata id, with its English Wikipedia page (if any). Null if it isn't a film. */
export async function fetchFilm(wikidataId: string): Promise<(WikidataFilm & { wikipediaUrl: string | null }) | null> {
  if (!/^Q\d{1,12}$/.test(wikidataId)) return null;
  const rows = await queryFilms(
    `VALUES ?film { wd:${wikidataId} } ?film wdt:P31/wdt:P279* wd:Q11424. OPTIONAL { ?film wdt:P577 ?date }`,
    ` (SAMPLE(?article) AS ?wiki)`,
    `OPTIONAL { ?article schema:about ?film; schema:isPartOf <https://en.wikipedia.org/> }`,
  );
  const b = rows[0];
  return b ? { ...toFilm(b), wikipediaUrl: b.wiki?.value ?? null } : null;
}

/** Films whose title matches the search (Wikidata's own search; films only). */
export async function searchFilms(q: string): Promise<{ wikidataId: string; title: string; description: string | null }[]> {
  const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&uselang=en&type=item&limit=20&search=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`Wikidata search failed: HTTP ${res.status}`);
  const json = (await res.json()) as { search?: { id: string; label?: string; description?: string }[] };
  const hits = (json.search ?? []).filter((r) => /^Q\d+$/.test(r.id));
  if (!hits.length) return [];
  // Descriptions are free text ("2024 film", "Indian Movie"…): ask Wikidata which hits really are films.
  let films: Set<string>;
  try {
    const query = `SELECT DISTINCT ?item WHERE { VALUES ?item { ${hits.map((h) => `wd:${h.id}`).join(" ")} } ?item wdt:P31/wdt:P279* wd:Q11424. }`;
    const r = await fetch(`${SPARQL_URL}?format=json&query=${encodeURIComponent(query)}`, {
      headers: { "User-Agent": USER_AGENT, accept: "application/sparql-results+json" },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = (await r.json()) as { results: { bindings: { item: { value: string } }[] } };
    films = new Set(j.results.bindings.map((b) => b.item.value.split("/").pop()!));
  } catch {
    films = new Set(hits.filter((h) => /\b(film|movie)\b/i.test(h.description ?? "")).map((h) => h.id));
  }
  return hits
    .filter((h) => films.has(h.id))
    .slice(0, 10)
    .map((r) => ({ wikidataId: r.id, title: r.label ?? r.id, description: r.description ?? null }));
}

/** The opening paragraph of a Wikipedia page (CC BY-SA 4.0: show it with a link to the page). */
export async function wikipediaIntro(pageUrl: string): Promise<{ text: string; url: string } | null> {
  const m = pageUrl.match(/^https:\/\/en\.wikipedia\.org\/wiki\/(.+)$/);
  if (!m) return null;
  const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${m[1]}`, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) return null;
  const sum = (await res.json()) as { type?: string; extract?: string; content_urls?: { desktop?: { page?: string } } };
  const text = sum.extract?.trim() ?? "";
  const first = text.split(/\.\s/)[0] ?? "";
  // Only a real article about a film (not a disambiguation page or a soundtrack).
  if (sum.type !== "standard" || text.length < 80 || !/\bfilm\b/i.test(first)) return null;
  return { text, url: sum.content_urls?.desktop?.page ?? pageUrl };
}
