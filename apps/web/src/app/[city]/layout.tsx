import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AppHeader, AppHeaderSkeleton } from "@/components/AppHeader";
import { RememberCity } from "@/components/CityMemory";
import { SiteFooter } from "@/components/SiteFooter";
import { getCities, getCity, getMovies } from "@/lib/api";

/**
 * Prerender the pages of cities that have theatres at build time. Other cities render on
 * first visit and are cached then (keeps deploys fast and within the free KV write limit).
 */
export async function generateStaticParams() {
  return (await getCities()).filter((c) => c.theatres > 0).map((c) => ({ city: c.slug }));
}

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
