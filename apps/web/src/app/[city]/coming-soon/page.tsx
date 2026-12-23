import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { MovieBrowser, MovieGridSkeleton } from "@/components/MovieBrowser";
import { getCity, getMovies } from "@/lib/api";
import { localLanguage } from "@/lib/cities";
import { dateParts } from "@/lib/format";

type Props = PageProps<"/[city]/coming-soon">;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const city = await getCity((await props.params).city);
  return city
    ? {
        title: `Upcoming movies in ${city.name}`,
        description: `New movies coming to theatres in ${city.name}. See release dates and book tickets as soon as shows open.`,
        alternates: { canonical: `/${city.slug}/coming-soon` },
      }
    : {};
}

export default function ComingSoonPage(props: Props) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-semibold text-white">Coming soon</h1>
        <p className="text-sm text-muted">Bookings open as soon as theatres add shows.</p>
      </div>
      <Suspense fallback={<MovieGridSkeleton count={5} />}>
        <ComingSoonList params={props.params} />
      </Suspense>
    </main>
  );
}

async function ComingSoonList({ params }: { params: Props["params"] }) {
  await connection(); // render per visit (see lib/api.ts: no page pre-building on Workers)
  const { city: slug } = await params;
  const [{ comingSoon }, city] = await Promise.all([getMovies(slug), getCity(slug)]);
  if (comingSoon.length === 0) {
    return <p className="rounded-xl border border-edge bg-panel p-5 text-fg2">No upcoming releases announced yet.</p>;
  }
  return (
    <MovieBrowser
      movies={comingSoon}
      citySlug={slug}
      localLanguage={city ? localLanguage(city.state) : undefined}
      captions={Object.fromEntries(
        comingSoon.map((m) => {
          const d = m.releaseDate ? dateParts(m.releaseDate) : null;
          return [m.id, [d ? `Releases ${d.day} ${d.month}` : null, m.languages[0]].filter(Boolean).join(" · ")];
        }),
      )}
    />
  );
}
