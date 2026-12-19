import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AppHeader, AppHeaderSkeleton } from "@/components/AppHeader";
import { RememberCity } from "@/components/CityMemory";
import { SiteFooter } from "@/components/SiteFooter";
import { getCities, getCity } from "@/lib/api";

/** Prerender every active city's pages at build time. */
export async function generateStaticParams() {
  return (await getCities()).map((c) => ({ city: c.slug }));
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
  const city = await getCity((await params).city);
  if (!city) notFound();
  return (
    <>
      <AppHeader city={city} />
      <RememberCity slug={city.slug} />
    </>
  );
}
