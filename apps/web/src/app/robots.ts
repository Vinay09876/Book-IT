import type { MetadataRoute } from "next";

/**
 * PRE-LAUNCH: the site is a private test version (sample theatres, test payments),
 * so search engines are asked not to index it. At launch (PLAN.md Phase 3), allow "/" and add the sitemap.
 */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
