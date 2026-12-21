import { Logo } from "@/components/Logo";
import { RedirectToSavedCity } from "@/components/CityMemory";
import { getCities } from "@/lib/api";
import { CityPicker } from "./CityPicker";

export default async function ChooseCity() {
  const cities = await getCities();
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-6 py-12">
      <RedirectToSavedCity valid={cities.map((c) => c.slug)} />
      <Logo />
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-semibold text-white">Choose your city</h1>
        <p className="text-muted">We’ll show the movies playing at theatres near you.</p>
      </div>
      {cities.length === 0 ? (
        <p className="rounded-xl border border-edge bg-panel p-4 text-fg2">
          Cities couldn’t be loaded right now. Please try again in a moment.
        </p>
      ) : (
        <CityPicker cities={cities} />
      )}
    </main>
  );
}
