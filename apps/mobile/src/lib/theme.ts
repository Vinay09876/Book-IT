/** Same colours as the website (apps/web/src/app/globals.css). */
export const c = {
  ink: "#070b14",
  panel: "#0b1428",
  raised: "#101c38",
  field: "#131f3d",
  line: "#1a2747",
  edge: "#24345a",
  accent: "#5b8cff",
  accentSoft: "#7fa6ff",
  onAccent: "#06101f",
  fg: "#e8edf7",
  fg2: "#c9d3e6",
  muted: "#9aa8c4",
  warn: "#f2b860",
  ok: "#6ee7b7",
  sold: "#2a3550",
  white: "#ffffff",
} as const;

/** Heading font, loaded in app/_layout.tsx. Body text uses the phone's own font. */
export const display = "SpaceGrotesk_700Bold";
