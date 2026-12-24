import { posterPalette } from "@/lib/format";

/**
 * Movie poster. Until a real poster is uploaded, draws a designed cover from the
 * title: the movie's own colour pair, a large initial and a film-strip edge.
 */
export function Poster({
  title,
  slug,
  posterUrl,
  certificate,
  subtitle,
  className = "",
  size = "md",
}: {
  title: string;
  slug: string;
  posterUrl: string | null;
  certificate?: string | null;
  subtitle?: string;
  className?: string;
  /** xs: a list thumbnail (just the colours and the initial). */
  size?: "xs" | "sm" | "md" | "lg";
}) {
  const p = posterPalette(slug);
  const initial = title.replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase() || "B";
  const titleSize = size === "lg" ? "text-sm sm:text-2xl" : size === "sm" ? "text-sm" : "text-lg";

  return (
    <div
      className={`relative aspect-[2/3] overflow-hidden rounded-xl ring-1 ring-white/5 ${className}`}
      style={{ background: p.bg }}
    >
      {!posterUrl && size === "xs" ? (
        <span
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center font-display text-lg font-bold"
          style={{ color: p.accent }}
        >
          {initial}
        </span>
      ) : posterUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- posters are already shrunk to 600x900 on upload and served from R2
        <img src={posterUrl} alt={`${title} poster`} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
      ) : (
        <>
          {/* large initial, cropped off the top-right edge */}
          <span
            aria-hidden="true"
            className="absolute -top-[8%] -right-[6%] font-display leading-none font-bold select-none"
            style={{ color: p.accent, opacity: 0.22, fontSize: size === "sm" ? "7rem" : "11rem" }}
          >
            {initial}
          </span>
          {/* accent circle */}
          <span
            aria-hidden="true"
            className="absolute top-[38%] -left-[18%] aspect-square w-[70%] rounded-full"
            style={{ background: p.accent, opacity: 0.14 }}
          />
          {/* film-strip perforations */}
          <span aria-hidden="true" className="absolute inset-y-0 left-0 flex w-3 flex-col justify-around bg-black/35 py-1">
            {Array.from({ length: 12 }, (_, i) => (
              <span key={i} className="mx-auto h-1.5 w-1.5 rounded-[1px] bg-white/25" />
            ))}
          </span>
          <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-gradient-to-t from-black/70 to-transparent p-3 pt-10 pl-5">
            <span className={`font-display leading-tight font-bold text-white ${titleSize}`}>{title}</span>
            {subtitle && (
              <span className="text-[10px] font-semibold tracking-wider uppercase" style={{ color: p.accent }}>
                {subtitle}
              </span>
            )}
          </div>
        </>
      )}
      {certificate && size !== "xs" && (
        <span className="absolute top-2 left-5 rounded-md bg-ink/85 px-1.5 py-0.5 text-[11px] font-semibold text-fg2">
          {certificate}
        </span>
      )}
    </div>
  );
}
