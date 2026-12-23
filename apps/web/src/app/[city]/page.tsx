import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import type { Metadata } from "next";
import { MovieBrowser, MovieGridSkeleton } from "@/components/MovieBrowser";
import { Poster } from "@/components/Poster";
import { getCities, getCity, getMovies, type City, type MovieCard } from "@/lib/api";
import { localLanguage, nearestOpenCities } from "@/lib/cities";
import { formatDuration, posterPalette } from "@/lib/format";

export async function generateMetadata(props: PageProps<"/[city]">): Promise<Metadata> {
  const city = await getCity((await props.params).city);
  return city
    ? {
        title: `Movies in ${city.name}`,
        description: `Book movie tickets in ${city.name}. See what's showing and pick your seats.`,
        alternates: { canonical: `/${city.slug}` },
        openGraph: { title: `Movies in ${city.name} | Book It`, url: `/${city.slug}` },
      }
    : {};
}

export default function CityHome(props: PageProps<"/[city]">) {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <CityHomeContent params={props.params} />
    </Suspense>
  );
}

async function CityHomeContent({ params }: { params: PageProps<"/[city]">["params"] }) {
  await connection(); // render per visit (see lib/api.ts: no page pre-building on Workers)
  const { city: slug } = await params;
  const [city, { nowShowing }, cities] = await Promise.all([getCity(slug), getMovies(slug), getCities()]);
  if (!city) return null; // the layout shows "not found"
  if (city.theatres === 0) return <NotHereYet city={city} cities={cities} />;
  const [spotlight] = nowShowing;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-6 sm:px-6 sm:py-8">
      {spotlight && <Spotlight movie={spotlight} citySlug={city.slug} />}

      <section className="flex flex-col gap-4" aria-labelledby="now-showing">
        <div className="flex items-end justify-between gap-4">
          <h1 id="now-showing" className="font-display text-2xl font-semibold text-white">
            Now showing in {city.name}
          </h1>
          <span className="shrink-0 pb-1 text-sm whitespace-nowrap text-muted">{nowShowing.length} movies</span>
        </div>
        {nowShowing.length === 0 ? (
          <p className="rounded-xl border border-edge bg-panel p-5 text-fg2">
            No shows scheduled in {city.name} yet.{" "}
            <Link href={`/${city.slug}/coming-soon`} className="text-accent-soft">
              See what’s coming soon
            </Link>
            .
          </p>
        ) : (
          <MovieBrowser movies={nowShowing} citySlug={city.slug} localLanguage={localLanguage(city.state)} />
        )}
      </section>
    </main>
  );
}

/** A city in our list where no theatre has joined yet. */
function NotHereYet({ city, cities }: { city: City; cities: City[] }) {
  const nearby = nearestOpenCities(city, cities);
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-10 sm:px-6 sm:py-14">
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-3xl font-semibold text-white">Book It is coming to {city.name}</h1>
        <p className="text-fg2">
          No theatres in {city.name} sell tickets on Book It yet. We’re adding cities as theatres join.
        </p>
      </div>
      {nearby.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="nearby">
          <h2 id="nearby" className="text-sm font-semibold tracking-wide text-muted uppercase">
            Nearest cities with shows
          </h2>
          <ul className="flex flex-col gap-3">
            {nearby.map(({ city: c, km }) => (
              <li key={c.id}>
                <Link
                  href={`/${c.slug}`}
                  className="flex min-h-16 items-center justify-between gap-4 rounded-xl border border-edge bg-panel px-4 py-3 hover:border-accent"
                >
                  <span className="flex flex-col">
                    <span className="font-semibold text-white">{c.name}</span>
                    <span className="text-xs text-muted">
                      {c.theatres} {c.theatres === 1 ? "theatre" : "theatres"}
                    </span>
                  </span>
                  {km != null && <span className="text-sm text-fg2">{formatKm(km)} away</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="flex flex-wrap gap-3">
        <Link
          href={`/${city.slug}/coming-soon`}
          className="flex min-h-12 items-center rounded-xl border border-edge bg-raised px-5 font-medium text-fg hover:border-accent"
        >
          See upcoming movies
        </Link>
        <Link
          href="/?change=1"
          className="flex min-h-12 items-center rounded-xl border border-edge bg-raised px-5 font-medium text-fg hover:border-accent"
        >
          Choose another city
        </Link>
      </div>
    </main>
  );
}

const formatKm = (km: number) => `${km < 10 ? km.toFixed(1) : Math.round(km).toLocaleString("en-IN")} km`;

/** Big banner for the newest release. */
function Spotlight({ movie, citySlug }: { movie: MovieCard; citySlug: string }) {
  const p = posterPalette(movie.slug);
  const href = `/${citySlug}/movies/${movie.slug}`;
  return (
    <section
      aria-label="Spotlight"
      className="relative overflow-hidden rounded-2xl border border-white/5"
      style={{ background: p.bg }}
    >
      <span
        aria-hidden="true"
        className="absolute -top-24 -right-16 aspect-square w-[28rem] rounded-full"
        style={{ background: p.accent, opacity: 0.12 }}
      />
      <span
        aria-hidden="true"
        className="absolute -bottom-32 left-1/3 aspect-square w-72 rounded-full"
        style={{ background: p.accent, opacity: 0.08 }}
      />
      <div className="relative flex items-center gap-6 p-5 sm:gap-10 sm:p-10">
        <Poster
          title={movie.title}
          slug={movie.slug}
          posterUrl={movie.posterUrl}
          certificate={movie.certificate}
          size="lg"
          className="hidden w-44 shrink-0 shadow-2xl shadow-black/50 sm:block"
        />
        <div className="flex min-w-0 flex-col gap-3">
          <span className="text-xs font-semibold tracking-[0.2em] uppercase" style={{ color: p.accent }}>
            New this week
          </span>
          <h2 className="font-display text-3xl leading-tight font-bold text-white sm:text-5xl">{movie.title}</h2>
          <p className="text-sm text-fg2">
            {[movie.certificate, formatDuration(movie.durationMin), movie.languages.join(", "), movie.genres.slice(0, 2).join(", ")]
              .filter(Boolean)
              .join("  ·  ")}
          </p>
          <div className="mt-2 flex flex-wrap gap-3">
            <Link
              href={href}
              className="flex min-h-12 items-center rounded-xl bg-accent px-6 font-semibold text-on-accent hover:bg-accent-soft"
            >
              Book tickets
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-6 sm:px-6 sm:py-8" aria-busy="true">
      <div className="h-56 animate-pulse rounded-2xl bg-panel sm:h-80" />
      <div className="flex flex-col gap-4">
        <div className="h-8 w-64 animate-pulse rounded bg-panel" />
        <MovieGridSkeleton />
      </div>
    </div>
  );
}
