"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const KEY = "bookit.city";

/** Remembers the city the visitor is browsing, so "/" can send them straight back. */
export function RememberCity({ slug }: { slug: string }) {
  useEffect(() => {
    try {
      localStorage.setItem(KEY, slug);
    } catch {}
  }, [slug]);
  return null;
}

/** On "/", go to the remembered city unless the visitor asked to change it. */
export function RedirectToSavedCity({ valid }: { valid: string[] }) {
  const router = useRouter();
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("change")) return;
    try {
      const saved = localStorage.getItem(KEY);
      if (saved && valid.includes(saved)) router.replace(`/${saved}`);
    } catch {}
  }, [router, valid]);
  return null;
}
