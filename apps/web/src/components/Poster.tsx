import { posterTint } from "@/lib/format";

/** Movie poster, or a tinted placeholder with the title until a poster is uploaded. */
export function Poster({
  title,
  slug,
  posterUrl,
  certificate,
  className = "",
  showTitle = true,
}: {
  title: string;
  slug: string;
  posterUrl: string | null;
  certificate?: string | null;
  className?: string;
  showTitle?: boolean;
}) {
  return (
    <div
      className={`relative flex aspect-[2/3] items-end overflow-hidden rounded-xl p-3 ${className}`}
      style={{ background: posterTint(slug) }}
    >
      {posterUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- posters come from R2; image optimisation comes later
        <img src={posterUrl} alt={`${title} poster`} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
      ) : (
        showTitle && <span className="font-display text-lg leading-tight font-bold text-white">{title}</span>
      )}
      {certificate && (
        <span className="absolute top-2 left-2 rounded-md bg-ink px-1.5 py-0.5 text-[11px] font-semibold text-fg2">
          {certificate}
        </span>
      )}
    </div>
  );
}
