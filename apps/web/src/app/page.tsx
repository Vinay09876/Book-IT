import Link from "next/link";
import { Logo } from "@/components/Logo";
import { RedirectToSavedCity } from "@/components/CityMemory";
import { getCities } from "@/lib/api";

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
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {cities.map((c) => (
            <li key={c.id}>
              <Link
                href={`/${c.slug}`}
                className="flex min-h-16 flex-col justify-center rounded-xl border border-edge bg-panel px-4 py-3 hover:border-accent"
              >
                <span className="font-semibold text-white">{c.name}</span>
                <span className="text-xs text-muted">{c.state}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
