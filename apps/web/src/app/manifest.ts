import type { MetadataRoute } from "next";

/** Web app manifest: lets phones "install" Book It (PWA), and is reused for the Play Store app (TWA). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Book It — Movie tickets",
    short_name: "Book It",
    description: "Book movie tickets at theatres near you.",
    start_url: "/",
    display: "standalone",
    background_color: "#070b14",
    theme_color: "#070b14",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
