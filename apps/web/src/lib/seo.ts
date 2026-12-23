/**
 * Search engines. The whole site stays hidden from Google until launch: then set
 * ALLOW_INDEXING = true in apps/web/scripts/deploy.mjs and redeploy the web app.
 * That one switch turns on indexing in robots.txt, the page <meta robots>, and the sitemap.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://bookit.vinaycode.com").replace(/\/$/, "");
export const INDEXING = process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true";

/** Absolute URL for a path or an already absolute URL. */
export const absolute = (pathOrUrl: string) => (/^https?:\/\//.test(pathOrUrl) ? pathOrUrl : `${SITE_URL}${pathOrUrl}`);
