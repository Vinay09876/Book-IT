import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AppHeader, AppHeaderSkeleton } from "@/components/AppHeader";
import { RememberCity } from "@/components/CityMemory";
import { SiteFooter } from "@/components/SiteFooter";
import { connection } from "next/server";
import { getCity, getMovies } from "@/lib/api";

/** Shared by all city pages: the header stays in place while you move between them. */
export default function CityLayout({ params, children }: LayoutProps<"/[city]">) {
  return (
    <>
      <Suspense fallback={<AppHeaderSkeleton />}>
        <CityHeader params={params} />
      </Suspense>
      <div className="flex flex-1 flex-col">{children}</div>
      <SiteFooter />
    </>
  );
}

async function CityHeader({ params }: { params: LayoutProps<"/[city]">["params"] }) {
  await connection(); // render per visit (see lib/api.ts: no page pre-building on Workers)
  const slug = (await params).city;
  const [city, movies] = await Promise.all([getCity(slug), getMovies(slug)]);
  if (!city) notFound();
  return (
    <>
      <AppHeader city={city} movies={movies} />
      <RememberCity slug={city.slug} />
    </>
  );
}
