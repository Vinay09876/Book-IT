import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { AppHeader } from "@/components/AppHeader";
import { RememberCity } from "@/components/CityMemory";
import { Poster } from "@/components/Poster";
import { getCity, getMovies, type MovieCard } from "@/lib/api";
import { dateParts } from "@/lib/format";

export async function generateMetadata(props: PageProps<"/[city]">): Promise<Metadata> {
  const city = await getCity((await props.params).city);
  return city
    ? { title: `Movies in ${city.name}`, description: `Book movie tickets in ${city.name}. See what's showing and pick your seats.` }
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
  const { city: slug } = await params;
  const city = await getCity(slug);
  if (!city) notFound();
  const { nowShowing, comingSoon } = await getMovies(city.slug);

  return (
    <>
      <AppHeader city={city} />
      <RememberCity slug={city.slug} />
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-6 sm:px-6">
        <section className="flex flex-col gap-4" aria-labelledby="now-showing">
          <h1 id="now-showing" className="font-display text-xl font-semibold text-white sm:text-2xl">
            Now showing in {city.name}
          </h1>
          {nowShowing.length === 0 ? (
            <p className="rounded-xl border border-edge bg-panel p-4 text-fg2">
              No shows scheduled in {city.name} yet. Check back soon.
            </p>
          ) : (
            <MovieGrid movies={nowShowing} citySlug={city.slug} />
          )}
        </section>

        {comingSoon.length > 0 && (
          <section className="flex flex-col gap-4" aria-labelledby="coming-soon">
            <h2 id="coming-soon" className="font-display text-xl font-semibold text-white">
              Coming soon
            </h2>
            <MovieGrid movies={comingSoon} citySlug={city.slug} comingSoon />
          </section>
        )}
      </main>
    </>
  );
}

function MovieGrid({ movies, citySlug, comingSoon = false }: { movies: MovieCard[]; citySlug: string; comingSoon?: boolean }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {movies.map((m) => {
        const release = m.releaseDate ? dateParts(m.releaseDate) : null;
        return (
          <li key={m.id}>
            <Link href={`/${citySlug}/movies/${m.slug}`} className="group flex flex-col gap-2">
              <Poster
                title={m.title}
                slug={m.slug}
                posterUrl={m.posterUrl}
                certificate={m.certificate}
                className="transition-transform group-hover:-translate-y-0.5"
              />
              <span className="text-sm font-semibold text-white">{m.title}</span>
              <span className="text-xs text-muted">
                {comingSoon && release
                  ? `Releases ${release.day} ${release.month}`
                  : [m.languages[0], m.genres[0]].filter(Boolean).join(" · ")}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function HomeSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6" aria-busy="true" aria-label="Loading movies">
      <div className="mb-6 h-16" />
      <div className="mb-4 h-7 w-56 rounded bg-panel" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-panel" />
        ))}
      </div>
    </div>
  );
}
