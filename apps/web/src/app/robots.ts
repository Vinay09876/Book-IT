import type { MetadataRoute } from "next";
import { INDEXING, SITE_URL } from "@/lib/seo";

/**
 * Before launch the site is a private test version, so search engines are asked to stay away
 * (see lib/seo.ts). After launch: customer pages are open; accounts, booking and partner areas aren't.
 */
export default function robots(): MetadataRoute.Robots {
  if (!INDEXING) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/partner", "/admin", "/bookings", "/shows/", "/login"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
