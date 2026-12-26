import { createContext, use, useCallback, useEffect, useState, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { City } from "@bookit/shared";

/** The part of a city the app remembers between visits. */
export type SavedCity = Pick<City, "slug" | "name" | "state">;

const KEY = "bookit.city";
const CityContext = createContext<{ city: SavedCity | null; ready: boolean; choose: (c: SavedCity) => void } | null>(null);

export function CityProvider({ children }: { children: ReactNode }) {
  const [city, setCity] = useState<SavedCity | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => v && setCity(JSON.parse(v) as SavedCity))
      .catch(() => {}) // unreadable: the customer simply picks again
      .finally(() => setReady(true));
  }, []);

  const choose = useCallback((c: SavedCity) => {
    const saved = { slug: c.slug, name: c.name, state: c.state };
    setCity(saved);
    AsyncStorage.setItem(KEY, JSON.stringify(saved)).catch(() => {});
  }, []);

  return <CityContext value={{ city, ready, choose }}>{children}</CityContext>;
}

export function useCity() {
  const v = use(CityContext);
  if (!v) throw new Error("useCity needs CityProvider");
  return v;
}
