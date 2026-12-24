"use client";

import { useRef, useState } from "react";
import type { AdminMovie } from "@bookit/shared";
import { Poster } from "@/components/Poster";
import { API_URL } from "@/lib/session";
import { ApiError, api, errorMessage } from "@/lib/partner-api";

/** Posters are shown at most ~300 px wide; 600x900 stays sharp on phone screens and is ~100 KB. */
const MAX_W = 600;
const MAX_H = 900;

const MESSAGES: Record<string, string> = {
  poster_too_big: "That image is too large even after shrinking. Try a smaller file.",
  poster_not_image: "That file isn’t a JPEG, PNG or WebP image.",
};
const message = (e: unknown) => (e instanceof ApiError && MESSAGES[e.code]) || errorMessage(e);

/** Shrinks the picked image in the browser (no server work) and returns a WebP, or JPEG where WebP isn't supported. */
async function shrink(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, MAX_W / img.width, MAX_H / img.height);
  const width = Math.round(img.width * scale);
  const height = Math.round(img.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(img, 0, 0, width, height);
  img.close();
  const encode = (type: string) => new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, 0.85));
  let blob = await encode("image/webp");
  if (!blob || blob.type !== "image/webp") blob = await encode("image/jpeg");
  if (!blob) throw new Error("encode_failed");
  return { blob, width, height };
}

/** Upload, replace or remove a movie's poster (admin edit page). */
export function PosterUpload({ movie, onChange }: { movie: AdminMovie; onChange: (m: AdminMovie) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    setNote(null);
    if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type)) return setError("Choose a JPEG, PNG or WebP image.");
    setBusy("upload");
    try {
      let shrunk;
      try {
        shrunk = await shrink(file);
      } catch {
        return setError("Couldn’t read that image. Try saving it as JPEG or PNG first.");
      }
      if (shrunk.width < 300) return setError(`This image is only ${shrunk.width} px wide. Use one at least 300 px wide so it looks sharp.`);
      const res = await fetch(`${API_URL}/admin/movies/${movie.id}/poster`, {
        method: "PUT",
        credentials: "include",
        headers: { "content-type": shrunk.blob.type },
        body: shrunk.blob,
      });
      const data = (await res.json().catch(() => ({}))) as AdminMovie & { error?: string };
      if (!res.ok) throw new ApiError(res.status, data.error ?? `http_${res.status}`);
      onChange(data);
      const ratio = shrunk.height / shrunk.width;
      setNote(
        ratio < 1.35 || ratio > 1.65
          ? "Poster saved. It isn’t tall like a usual poster (2:3), so its edges will be trimmed on the site."
          : "Poster saved. Customers see it within a few minutes.",
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    if (!confirm("Remove this poster? The site will show the designed cover instead.")) return;
    setError(null);
    setNote(null);
    setBusy("remove");
    try {
      onChange(await api<AdminMovie>(`/admin/movies/${movie.id}/poster`, { method: "DELETE" }));
      setNote("Poster removed.");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="poster-h" className="flex flex-col gap-4 rounded-2xl border border-edge bg-panel p-5 sm:flex-row sm:items-start">
      <Poster title={movie.title} slug={movie.slug} posterUrl={movie.posterUrl} size="sm" className="w-32 shrink-0" />
      <div className="flex flex-col gap-3">
        <h2 id="poster-h" className="font-display text-lg font-semibold text-white">
          Poster
        </h2>
        <p className="text-sm text-fg2">
          {movie.posterUrl ? "This is the poster customers see." : "No poster yet. The site shows a designed cover with the title."} Use a tall
          (2:3) JPEG, PNG or WebP. It’s shrunk to 600×900 before upload.
        </p>
        <p className="text-xs text-muted">
          Only upload official posters you’re allowed to use, for example from the distributor’s or producer’s press kit. Not images copied
          from other websites.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="sr-only"
            id="poster-file"
            disabled={!!busy}
            onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
          />
          <label
            htmlFor="poster-file"
            className={`flex min-h-11 cursor-pointer items-center rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent hover:bg-accent-soft ${busy ? "pointer-events-none opacity-60" : ""}`}
          >
            {busy === "upload" ? "Uploading…" : movie.posterUrl ? "Replace poster" : "Upload poster"}
          </label>
          {movie.posterUrl && (
            <button
              type="button"
              onClick={remove}
              disabled={!!busy}
              className="min-h-11 rounded-xl border border-edge px-5 text-sm font-semibold text-fg2 hover:text-white disabled:opacity-60"
            >
              {busy === "remove" ? "Removing…" : "Remove"}
            </button>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-300">
            {error}
          </p>
        )}
        {note && (
          <p role="status" className="text-sm text-emerald-300">
            {note}
          </p>
        )}
      </div>
    </section>
  );
}
