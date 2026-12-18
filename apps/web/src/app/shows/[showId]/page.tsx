import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getShow } from "@/lib/api";
import { formatDay, formatTime } from "@/lib/format";
import { SeatPicker } from "./SeatPicker";

type Props = PageProps<"/shows/[showId]">;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const show = await getShow((await props.params).showId);
  return show ? { title: `Choose seats — ${show.movie.title}`, robots: { index: false } } : {};
}

export default function ShowPage(props: Props) {
  return (
    <Suspense fallback={<div className="h-dvh" aria-busy="true" />}>
      <ShowContent params={props.params} />
    </Suspense>
  );
}

async function ShowContent({ params }: { params: Props["params"] }) {
  const show = await getShow((await params).showId);
  if (!show) notFound();
  const backHref = `/${show.city.slug}/movies/${show.movie.slug}`;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-panel">
        <div className="mx-auto flex max-w-4xl items-center gap-2 px-2 py-3 sm:px-4">
          <Link href={backHref} aria-label="Back to showtimes" className="flex size-11 shrink-0 items-center justify-center text-white">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </Link>
          <div className="flex min-w-0 flex-col">
            <h1 className="truncate font-display text-lg font-semibold text-white">{show.movie.title}</h1>
            <p className="truncate text-xs text-muted">
              {show.theatre.name} · {show.screen.name} · {formatDay(show.startsAt)} · {formatTime(show.startsAt)} ·{" "}
              {show.language} {show.format}
            </p>
          </div>
        </div>
      </header>

      {show.status === "cancelled" ? (
        <p className="mx-auto my-10 max-w-md rounded-xl border border-edge bg-panel p-4 text-center text-fg2">
          This show has been cancelled. <Link href={backHref} className="text-accent-soft">Pick another showtime</Link>.
        </p>
      ) : (
        <SeatPicker
          showId={show.id}
          layout={show.screen.layout}
          prices={show.prices}
          apiUrl={process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8787"}
        />
      )}
    </div>
  );
}
