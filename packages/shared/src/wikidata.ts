/**
 * Movie metadata from Wikidata (data is CC0: free, commercial use allowed).
 * Works in Node and in Cloudflare Workers (uses fetch only).
 *
 * Wikidata has no posters (studio copyright) and runtime/certificate are often
 * missing: admins fill those in.
 */

const SPARQL_URL = "https://query.wikidata.org/sparql";
/** Wikimedia asks automated clients to send a descriptive User-Agent. */
const USER_AGENT = "bookit-catalogue/0.1";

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

/**
 * Indian films (country of origin India) first released between two dates.
 * Dates are YYYY-MM-DD.
 */
export async function fetchIndianFilms(from: string, to: string): Promise<WikidataFilm[]> {
  const query = `
SELECT ?film ?filmLabel (MIN(?date) AS ?released) (SAMPLE(?dur) AS ?duration)
  (GROUP_CONCAT(DISTINCT ?langLabel; separator="|") AS ?langs)
  (GROUP_CONCAT(DISTINCT ?genreLabel; separator="|") AS ?genres)
  (GROUP_CONCAT(DISTINCT ?castLabel; separator="|") AS ?cast)
  (SAMPLE(?dirLabel) AS ?director)
WHERE {
  ?film wdt:P31 wd:Q11424; wdt:P495 wd:Q668; wdt:P577 ?date.
  FILTER(?date >= "${from}T00:00:00Z"^^xsd:dateTime && ?date <= "${to}T23:59:59Z"^^xsd:dateTime)
  OPTIONAL { ?film wdt:P2047 ?dur }
  OPTIONAL { ?film wdt:P364 ?l. ?l rdfs:label ?langLabel FILTER(LANG(?langLabel)="en") }
  OPTIONAL { ?film wdt:P136 ?g. ?g rdfs:label ?genreLabel FILTER(LANG(?genreLabel)="en") }
  OPTIONAL { ?film wdt:P161 ?c. ?c rdfs:label ?castLabel FILTER(LANG(?castLabel)="en") }
  OPTIONAL { ?film wdt:P57 ?d. ?d rdfs:label ?dirLabel FILTER(LANG(?dirLabel)="en") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
} GROUP BY ?film ?filmLabel ORDER BY ?released`;

  const res = await fetch(`${SPARQL_URL}?format=json&query=${encodeURIComponent(query)}`, {
    headers: { "User-Agent": USER_AGENT, accept: "application/sparql-results+json" },
  });
  if (!res.ok) throw new Error(`Wikidata query failed: HTTP ${res.status}`);

  type Cell = { value: string } | undefined;
  const json = (await res.json()) as { results: { bindings: Record<string, Cell>[] } };

  return json.results.bindings.map((b) => {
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
  });
}
