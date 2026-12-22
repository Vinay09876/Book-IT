import { Suspense } from "react";
import { connection } from "next/server";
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
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={<SeatPageSkeleton />}>
        <ShowContent params={props.params} />
      </Suspense>
    </div>
  );
}

async function ShowContent({ params }: { params: Props["params"] }) {
  await connection(); // render per visit (see lib/api.ts: no page pre-building on Workers)
  const show = await getShow((await params).showId);
  if (!show) notFound();
  const backHref = `/${show.city.slug}/movies/${show.movie.slug}`;

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-panel/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-2 py-2.5 sm:px-4">
          <Link href={backHref} aria-label="Back to showtimes" className="flex size-11 shrink-0 items-center justify-center rounded-full text-white hover:bg-raised">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </Link>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h1 className="truncate font-display text-lg leading-tight font-semibold text-white">{show.movie.title}</h1>
            <p className="flex flex-wrap gap-x-2 text-xs text-muted">
              <span className="text-fg2">{show.theatre.name}</span>
              <span aria-hidden="true">·</span>
              <span>
                {formatDay(show.startsAt)}, {formatTime(show.startsAt)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {show.screen.name} · {show.language} {show.format}
              </span>
            </p>
          </div>
        </div>
      </header>

      {show.status === "cancelled" ? (
        <p className="mx-auto my-10 max-w-md rounded-xl border border-edge bg-panel p-5 text-center text-fg2">
          This show has been cancelled.{" "}
          <Link href={backHref} className="text-accent-soft">
            Pick another showtime
          </Link>
          .
        </p>
      ) : (
        <SeatPicker
          showId={show.id}
          layout={show.screen.layout}
          prices={show.prices}
          feePaise={show.theatre.convenienceFeePaise}
          description={`${show.movie.title} · ${show.theatre.name}`}
          apiUrl={process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8787"}
        />
      )}
    </>
  );
}

function SeatPageSkeleton() {
  return (
    <div aria-busy="true">
      <div className="h-16 border-b border-line bg-panel" />
      <div className="mx-auto flex max-w-6xl gap-8 px-4 py-8 lg:px-6">
        <div className="flex flex-1 flex-col items-center gap-2">
          <div className="mb-4 h-6 w-72 animate-pulse rounded bg-panel" />
          {Array.from({ length: 10 }, (_, i) => (
            <div key={i} className="h-7 w-full max-w-md animate-pulse rounded bg-panel" />
          ))}
        </div>
        <div className="hidden h-64 w-80 animate-pulse rounded-2xl bg-panel lg:block" />
      </div>
    </div>
  );
}
