import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { AppHeader } from "@/components/AppHeader";
import { Poster } from "@/components/Poster";
import { getCity, getMovie, getShowtimes, type Movie } from "@/lib/api";
import { dateParts, formatDuration, formatTime } from "@/lib/format";
import { formatPaise } from "@bookit/shared";

type Props = PageProps<"/[city]/movies/[slug]">;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { city: c, slug } = await props.params;
  const [city, movie] = await Promise.all([getCity(c), getMovie(slug)]);
  if (!city || !movie) return {};
  return {
    title: `${movie.title} — tickets in ${city.name}`,
    description: `Book tickets for ${movie.title} (${movie.languages.join(", ")}) at theatres in ${city.name}.`,
  };
}

export default function MoviePage(props: Props) {
  return (
    <Suspense fallback={<div className="h-dvh" aria-busy="true" />}>
      <MovieContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function MovieContent({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { city: citySlug, slug } = await params;
  const [city, movie] = await Promise.all([getCity(citySlug), getMovie(slug)]);
  if (!city || !movie) notFound();

  return (
    <>
      <AppHeader city={city} />
      <main className="flex w-full flex-col">
        <MovieHero movie={movie} />
        <Suspense fallback={<div className="mx-auto h-60 w-full max-w-6xl" aria-busy="true" />}>
          <ShowtimesSection slug={movie.slug} citySlug={city.slug} cityName={city.name} searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

function MovieHero({ movie }: { movie: Movie }) {
  const meta = [
    movie.durationMin ? formatDuration(movie.durationMin) : null,
    movie.genres.slice(0, 3).join(", ") || null,
    movie.languages.join(", "),
  ].filter(Boolean);

  return (
    <section className="border-b border-line bg-panel">
      <div className="mx-auto flex max-w-6xl gap-5 px-4 py-6 sm:gap-8 sm:px-6 sm:py-8">
        <Poster
          title={movie.title}
          slug={movie.slug}
          posterUrl={movie.posterUrl}
          showTitle={false}
          className="w-28 shrink-0 sm:w-48"
        />
        <div className="flex min-w-0 flex-col gap-3">
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-4xl">{movie.title}</h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            {movie.certificate && (
              <span className="rounded-md border border-edge px-1.5 py-0.5 text-xs font-semibold text-fg2">
                {movie.certificate}
              </span>
            )}
            {meta.map((m, i) => (
              <span key={i} className="flex items-center gap-2">
                {i > 0 && <span aria-hidden="true">·</span>}
                {m}
              </span>
            ))}
          </div>
          {movie.releaseDate && (
            <p className="text-sm text-muted">
              Release: {(() => {
                const d = dateParts(movie.releaseDate);
                return `${d.day} ${d.month}`;
              })()}
            </p>
          )}
          {movie.synopsis && <p className="max-w-2xl text-sm leading-relaxed text-fg2">{movie.synopsis}</p>}
          {movie.cast.length > 0 && (
            <p className="max-w-2xl text-sm text-muted">
              <span className="text-fg2">Cast:</span> {movie.cast.slice(0, 6).map((c) => c.name).join(", ")}
            </p>
          )}
          {movie.trailerUrl && (
            <a href={movie.trailerUrl} target="_blank" rel="noreferrer" className="text-sm font-medium text-accent-soft">
              Watch trailer ↗
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

async function ShowtimesSection({
  slug,
  citySlug,
  cityName,
  searchParams,
}: {
  slug: string;
  citySlug: string;
  cityName: string;
  searchParams: Props["searchParams"];
}) {
  const sp = await searchParams;
  const requested = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : undefined;
  const data = await getShowtimes(slug, citySlug, requested);

  if (!data || data.dates.length === 0) {
    return (
      <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <p className="rounded-xl border border-edge bg-panel p-4 text-fg2">
          No shows for this movie in {cityName} yet. Bookings open as soon as theatres add shows.
        </p>
      </section>
    );
  }

  const selected = data.date ?? data.dates[0]!;
  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col px-4 sm:px-6" aria-labelledby="showtimes">
      <h2 id="showtimes" className="sr-only">
        Showtimes
      </h2>
      <nav aria-label="Choose date" className="flex gap-2 overflow-x-auto border-b border-line py-4">
        {data.dates.map((d) => {
          const p = dateParts(d);
          const on = d === selected;
          return (
            <Link
              key={d}
              href={`/${citySlug}/movies/${slug}?date=${d}`}
              scroll={false}
              aria-current={on ? "date" : undefined}
              className={`flex min-h-16 w-14 shrink-0 flex-col items-center justify-center rounded-xl border ${
                on ? "border-accent bg-accent text-on-accent" : "border-edge text-fg2 hover:border-accent"
              }`}
            >
              <span className="text-[11px] font-medium">{p.dow}</span>
              <span className="text-lg font-bold">{p.day}</span>
            </Link>
          );
        })}
      </nav>

      {data.theatres.length === 0 ? (
        <p className="py-6 text-fg2">No shows on this date. Pick another date above.</p>
      ) : (
        <ul className="flex flex-col">
          {data.theatres.map((t) => (
            <li key={t.id} className="flex flex-col gap-3 border-b border-line py-5 md:flex-row md:items-start md:gap-8">
              <div className="flex flex-col gap-0.5 md:w-64 md:shrink-0">
                <span className="font-semibold text-white">{t.name}</span>
                <span className="text-xs text-muted">{t.address}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {t.shows.map((s) => (
                  <Link
                    key={s.id}
                    href={`/shows/${s.id}`}
                    className="flex min-h-11 min-w-24 flex-col items-center justify-center rounded-lg border border-[#3B5BA8] px-3 py-1 text-white hover:border-accent hover:bg-raised"
                  >
                    <span className="text-sm font-semibold">{formatTime(s.startsAt)}</span>
                    <span className="text-[10px] text-muted">
                      {s.format} · from {formatPaise(s.minPricePaise)}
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
