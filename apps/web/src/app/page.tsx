import { Suspense } from "react";
import { connection } from "next/server";
import { Logo } from "@/components/Logo";
import { SiteFooter } from "@/components/SiteFooter";
import { RedirectToSavedCity } from "@/components/CityMemory";
import { getCities } from "@/lib/api";
import { CityPicker } from "./CityPicker";

export default function ChooseCity() {
  return (
    <>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-6 py-12">
        <Logo />
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-3xl font-semibold text-white">
            Choose your city
          </h1>
          <p className="text-muted">
            We’ll show the movies playing at theatres near you.
          </p>
        </div>
        <Suspense
          fallback={
            <div
              className="h-64 animate-pulse rounded-xl bg-panel"
              aria-busy="true"
            />
          }
        >
          <Cities />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function Cities() {
  await connection(); // render per visit (see lib/api.ts: no page pre-building on Workers)
  const cities = await getCities();
  return (
    <>
      <RedirectToSavedCity valid={cities.map((c) => c.slug)} />
      {cities.length === 0 ? (
        <p className="rounded-xl border border-edge bg-panel p-4 text-fg2">
          Cities couldn’t be loaded right now. Please try again in a moment.
        </p>
      ) : (
        <CityPicker cities={cities} />
      )}
    </>
  );
}
