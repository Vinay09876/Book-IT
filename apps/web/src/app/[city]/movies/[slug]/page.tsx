import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { formatPaise } from "@bookit/shared";
import { AlreadyBooked } from "@/components/AlreadyBooked";
import { ExpandableText } from "@/components/ExpandableText";
import { Poster } from "@/components/Poster";
import { ScrollRow } from "@/components/ScrollRow";
import { getCity, getMovie, getShowtimes, type Movie } from "@/lib/api";
import { dateParts, formatDuration, formatTime, posterPalette } from "@/lib/format";
import { absolute } from "@/lib/seo";

type Props = PageProps<"/[city]/movies/[slug]">;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { city: c, slug } = await props.params;
  const [city, movie] = await Promise.all([getCity(c), getMovie(slug)]);
  if (!city || !movie) return {};
  const url = `/${city.slug}/movies/${movie.slug}`;
  const description = `Book tickets for ${movie.title} (${movie.languages.join(", ")}) at theatres in ${city.name}. Pick your seats and pay securely.`;
  return {
    title: `${movie.title} — tickets in ${city.name}`,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "video.movie",
      title: `${movie.title} — book tickets in ${city.name}`,
      description,
      url,
      ...(movie.posterUrl ? { images: [{ url: movie.posterUrl, alt: `${movie.title} poster` }] } : {}),
    },
  };
}

/** Structured data so search engines understand the page is about this film (schema.org Movie). */
function MovieJsonLd({ movie, url }: { movie: Movie; url: string }) {
  const data = {
    "@context": "https://schema.org",
    "@type": "Movie",
    name: movie.title,
    url: absolute(url),
    ...(movie.posterUrl ? { image: absolute(movie.posterUrl) } : {}),
    ...(movie.synopsis ? { description: movie.synopsis.slice(0, 300) } : {}),
    ...(movie.releaseDate ? { datePublished: movie.releaseDate } : {}),
    duration: `PT${Math.floor(movie.durationMin / 60)}H${movie.durationMin % 60}M`,
    ...(movie.genres.length ? { genre: movie.genres } : {}),
    inLanguage: movie.languages,
    ...(movie.certificate ? { contentRating: `CBFC ${movie.certificate}` } : {}),
    director: movie.cast.filter((c) => c.role === "Director").map((c) => ({ "@type": "Person", name: c.name })),
    actor: movie.cast.filter((c) => c.role !== "Director").slice(0, 8).map((c) => ({ "@type": "Person", name: c.name })),
    ...(movie.trailerUrl ? { trailer: { "@type": "VideoObject", name: `${movie.title} trailer`, embedUrl: movie.trailerUrl } } : {}),
  };
  // "<" is escaped so text from the database can't close the script tag.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

export default function MoviePage(props: Props) {
  return (
    <Suspense fallback={<MovieSkeleton />}>
      <MovieContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function MovieContent({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  await connection(); // render per visit (see lib/api.ts: no page pre-building on Workers)
  const { city: citySlug, slug } = await params;
  const [city, movie] = await Promise.all([getCity(citySlug), getMovie(slug)]);
  if (!city || !movie) notFound();

  return (
    <main className="flex w-full flex-col">
      <MovieJsonLd movie={movie} url={`/${city.slug}/movies/${movie.slug}`} />
      <MovieHero movie={movie} />
      <AlreadyBooked movieSlug={movie.slug} movieTitle={movie.title} />
      {movie.synopsis && <AboutMovie synopsis={movie.synopsis} source={movie.synopsisSource} />}
      <Suspense fallback={<ShowtimesSkeleton />}>
        <ShowtimesSection movie={movie} citySlug={city.slug} cityName={city.name} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function MovieHero({ movie }: { movie: Movie }) {
  const p = posterPalette(movie.slug);
  const release = movie.releaseDate ? dateParts(movie.releaseDate) : null;
  const directors = movie.cast.filter((c) => c.role === "Director").map((c) => c.name);
  const actors = movie.cast.filter((c) => c.role !== "Director").map((c) => c.name);

  return (
    <section className="relative overflow-hidden border-b border-line" style={{ background: p.bg }}>
      <span
        aria-hidden="true"
        className="absolute -top-40 -right-24 aspect-square w-[36rem] rounded-full"
        style={{ background: p.accent, opacity: 0.1 }}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-ink/80 to-transparent" aria-hidden="true" />
      <div className="relative mx-auto flex max-w-6xl gap-5 px-4 py-6 sm:gap-10 sm:px-6 sm:py-10">
        <Poster
          title={movie.title}
          slug={movie.slug}
          posterUrl={movie.posterUrl}
          certificate={movie.certificate}
          className="w-28 shrink-0 shadow-2xl shadow-black/50 sm:w-56"
          size="lg"
        />
        <div className="flex min-w-0 flex-col gap-4">
          <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-white sm:text-5xl">{movie.title}</h1>

          <div className="flex flex-wrap gap-2">
            {movie.certificate && <Chip strong>{movie.certificate}</Chip>}
            <Chip>{formatDuration(movie.durationMin)}</Chip>
            {release && (
              <Chip>
                {movie.status === "coming_soon" ? "Releases" : "Released"} {release.day} {release.month}
              </Chip>
            )}
          </div>

          <dl className="grid max-w-xl grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted">Languages</dt>
            <dd className="text-fg">{movie.languages.join(", ")}</dd>
            {movie.genres.length > 0 && (
              <>
                <dt className="text-muted">Genre</dt>
                <dd className="text-fg">{movie.genres.join(", ")}</dd>
              </>
            )}
            {directors.length > 0 && (
              <>
                <dt className="text-muted">Director</dt>
                <dd className="text-fg">{directors.join(", ")}</dd>
              </>
            )}
            {actors.length > 0 && (
              <>
                <dt className="text-muted">Cast</dt>
                <dd className="text-fg">{actors.slice(0, 5).join(", ")}</dd>
              </>
            )}
          </dl>

          <div className="mt-1 flex flex-wrap gap-3">
            <a
              href="#showtimes"
              className="flex min-h-12 items-center rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft"
            >
              Book tickets
            </a>
            {movie.trailerUrl && (
              <a
                href={movie.trailerUrl}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-12 items-center gap-2 rounded-xl border border-white/20 px-5 font-medium text-white hover:border-white/40"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M8 5v14l11-7z" />
                </svg>
                Trailer
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function Chip({ children, strong = false }: { children: React.ReactNode; strong?: boolean }) {
  return (
    <span
      className={`rounded-full border px-3 py-1 text-xs ${
        strong ? "border-white/30 font-semibold text-white" : "border-white/15 text-fg2"
      }`}
    >
      {children}
    </span>
  );
}

/** "About the movie": the synopsis, credited when it comes from Wikipedia (CC BY-SA 4.0). */
function AboutMovie({ synopsis, source }: { synopsis: string; source: string | null }) {
  const fromWikipedia = source?.includes("wikipedia.org");
  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 pt-6 sm:px-6" aria-labelledby="about-title">
      <h2 id="about-title" className="font-display text-xl font-semibold text-white">
        About the movie
      </h2>
      <div className="max-w-3xl">
        <ExpandableText text={synopsis} className="leading-relaxed text-fg2" />
      </div>
      {source && (
        <p className="text-xs text-muted">
          {fromWikipedia ? (
            <>
              From{" "}
              <a href={source} target="_blank" rel="noreferrer" className="underline hover:text-fg2">
                Wikipedia
              </a>
              , under{" "}
              <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer" className="underline hover:text-fg2">
                CC BY-SA 4.0
              </a>
            </>
          ) : (
            <a href={source} target="_blank" rel="noreferrer" className="underline hover:text-fg2">
              Source
            </a>
          )}
        </p>
      )}
    </section>
  );
}

async function ShowtimesSection({
  movie,
  citySlug,
  cityName,
  searchParams,
}: {
  movie: Movie;
  citySlug: string;
  cityName: string;
  searchParams: Props["searchParams"];
}) {
  const sp = await searchParams;
  const requested = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : undefined;
  const data = await getShowtimes(movie.slug, citySlug, requested);

  if (!data || data.dates.length === 0) {
    return (
      <section id="showtimes" className="mx-auto w-full max-w-6xl scroll-mt-20 px-4 py-8 sm:px-6">
        <div className="rounded-2xl border border-edge bg-panel p-6">
          <h2 className="font-display text-lg font-semibold text-white">
            {movie.status === "coming_soon" ? "Bookings open soon" : `No shows in ${cityName} right now`}
          </h2>
          <p className="mt-1 text-sm text-fg2">
            {movie.status === "coming_soon"
              ? `Tickets go on sale as soon as theatres in ${cityName} add shows.`
              : "Check back later, or pick another movie."}
          </p>
        </div>
      </section>
    );
  }

  const selected = data.date ?? data.dates[0]!;
  return (
    <section id="showtimes" className="mx-auto flex w-full max-w-6xl scroll-mt-20 flex-col gap-4 px-4 py-6 sm:px-6" aria-labelledby="showtimes-title">
      <h2 id="showtimes-title" className="font-display text-xl font-semibold text-white">
        Showtimes in {cityName}
      </h2>

      <ScrollRow as="nav" label="Choose date">
        {data.dates.map((d) => {
          const p = dateParts(d);
          const on = d === selected;
          return (
            <Link
              key={d}
              href={`/${citySlug}/movies/${movie.slug}?date=${d}#showtimes`}
              scroll={false}
              aria-current={on ? "date" : undefined}
              className={`flex min-h-[4.5rem] w-16 shrink-0 flex-col items-center justify-center rounded-xl border transition-colors ${
                on ? "border-accent bg-accent text-on-accent" : "border-edge bg-panel text-fg2 hover:border-accent"
              }`}
            >
              <span className="text-[11px] font-medium uppercase">{p.dow}</span>
              <span className="text-xl leading-tight font-bold">{p.day}</span>
              <span className="text-[10px]">{p.month}</span>
            </Link>
          );
        })}
      </ScrollRow>

      {data.theatres.length === 0 ? (
        <p className="rounded-xl border border-edge bg-panel p-5 text-fg2">No shows on this date. Pick another date above.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {data.theatres.map((t) => (
            <li key={t.id} className="flex flex-col gap-4 rounded-2xl border border-line bg-panel p-4 sm:p-5 md:flex-row md:items-start md:gap-8">
              <div className="flex items-start gap-3 md:w-72 md:shrink-0">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-raised text-accent-soft" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="5" width="18" height="12" rx="2" />
                    <path d="M8 21h8M12 17v4" />
                  </svg>
                </span>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-semibold text-white">{t.name}</span>
                  <span className="text-xs text-muted">{t.address}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {t.shows.map((s) => (
                  <Link
                    key={s.id}
                    href={`/shows/${s.id}`}
                    className="flex min-h-12 min-w-28 flex-col items-center justify-center rounded-xl border border-[#3B5BA8] px-3 py-1.5 text-white transition-colors hover:border-accent hover:bg-raised"
                  >
                    <span className="text-sm font-semibold">{formatTime(s.startsAt)}</span>
                    <span className="text-[10px] text-muted">
                      {s.language} {s.format} · from {formatPaise(s.minPricePaise)}
                    </span>
                  </Link>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ShowtimesSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-6 sm:px-6" aria-busy="true">
      <div className="h-7 w-52 animate-pulse rounded bg-panel" />
      <div className="flex gap-2">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="h-[4.5rem] w-16 animate-pulse rounded-xl bg-panel" />
        ))}
      </div>
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="h-28 animate-pulse rounded-2xl bg-panel" />
      ))}
    </div>
  );
}

function MovieSkeleton() {
  return (
    <main className="flex w-full flex-col" aria-busy="true">
      <div className="border-b border-line bg-panel">
        <div className="mx-auto flex max-w-6xl gap-5 px-4 py-6 sm:gap-10 sm:px-6 sm:py-10">
          <div className="aspect-[2/3] w-28 shrink-0 animate-pulse rounded-xl bg-raised sm:w-56" />
          <div className="flex flex-1 flex-col gap-4">
            <div className="h-10 w-3/4 animate-pulse rounded bg-raised" />
            <div className="h-6 w-1/2 animate-pulse rounded bg-raised" />
            <div className="h-20 w-full max-w-xl animate-pulse rounded bg-raised" />
          </div>
        </div>
      </div>
      <ShowtimesSkeleton />
    </main>
  );
}
