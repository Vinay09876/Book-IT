"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { AdminMovie } from "@bookit/shared";
import { api, errorMessage } from "@/lib/partner-api";
import { AdminOnly } from "../../AdminOnly";
import { MovieForm, MovieStatusBadge } from "../MovieForm";
import { PosterUpload } from "./PosterUpload";

export function EditMovie() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const added = params.get("added") === "1";
  return <AdminOnly>{() => <Edit key={id} id={id} added={added} />}</AdminOnly>;
}

function Edit({ id, added }: { id: string; added: boolean }) {
  const [movie, setMovie] = useState<AdminMovie | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(added ? "Movie added. Now add its poster below." : null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    api<AdminMovie>(`/admin/movies/${encodeURIComponent(id)}`)
      .then(setMovie)
      .catch((e) => setError(errorMessage(e)));
  }, [id]);

  if (error) return <p className="rounded-xl border border-red-400/30 bg-panel p-4 text-red-200">{error}</p>;
  if (!movie) return <div className="h-96 animate-pulse rounded-2xl bg-panel" aria-busy="true" />;

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin/movies" className="text-sm font-semibold text-accent-soft hover:text-white">
          ← All movies
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-3xl font-semibold text-white">{movie.title}</h1>
          <MovieStatusBadge status={movie.status} />
        </div>
      </div>
      {saved && (
        <p role="status" className="rounded-2xl border border-emerald-400/40 bg-emerald-400/10 p-4 text-sm text-fg">
          {saved} Customers see changes within a few minutes.
        </p>
      )}
      <PosterUpload movie={movie} onChange={setMovie} />
      <MovieForm
        key={version}
        initial={movie}
        submitLabel="Save changes"
        onSubmit={async (values) => {
          setSaved(null);
          setMovie(await api<AdminMovie>(`/admin/movies/${movie.id}`, { method: "PATCH", body: values }));
          setVersion((v) => v + 1);
          setSaved("Saved.");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
    </>
  );
}
