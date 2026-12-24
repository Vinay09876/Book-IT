import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getCities, getMovies } from "@/lib/api";
import { SITE_URL } from "@/lib/seo";

/**
 * Every page search engines should know about: the cities we sell in, their movie pages,
 * and the information pages. Uses the same cached data as the pages themselves.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection(); // built per request from cached data (see lib/api.ts: no pre-built pages on Workers)
  const info = ["/about", "/contact", "/terms", "/privacy", "/refund-policy", "/shipping-policy", "/for-theatres"].map((p) => ({ url: `${SITE_URL}${p}`, changeFrequency: "yearly" as const, priority: 0.2 }));
  let cities: Awaited<ReturnType<typeof getCities>> = [];
  try {
    cities = (await getCities()).filter((c) => c.theatres > 0);
  } catch {
    return info;
  }
  const perCity = await Promise.all(
    cities.map(async (c) => {
      const empty: Awaited<ReturnType<typeof getMovies>> = { nowShowing: [], comingSoon: [] };
      const { nowShowing, comingSoon } = await getMovies(c.slug).catch(() => empty);
      return [
        { url: `${SITE_URL}/${c.slug}`, changeFrequency: "daily" as const, priority: 1 },
        { url: `${SITE_URL}/${c.slug}/coming-soon`, changeFrequency: "weekly" as const, priority: 0.5 },
        ...[...nowShowing, ...comingSoon].map((m) => ({
          url: `${SITE_URL}/${c.slug}/movies/${m.slug}`,
          changeFrequency: "daily" as const,
          priority: nowShowing.includes(m) ? 0.8 : 0.5,
        })),
      ];
    }),
  );
  return [...perCity.flat(), ...info];
}
