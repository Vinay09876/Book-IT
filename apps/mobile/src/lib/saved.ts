/** The customer's bookings, saved on the phone so tickets open at the theatre without internet. */
import { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { BookingDetails, BookingSummary } from "@bookit/shared";
import { send } from "@/lib/api";
import { savedToken } from "@/lib/token";

const PREFIX = "bookit.saved:";
export type BookingList = { bookings: BookingSummary[] };

/** Removes every saved booking (signing out). */
export async function forgetSaved() {
  const keys = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(PREFIX)));
}

/** Fetch as the signed-in customer and keep a copy. Throws when offline or the server fails. */
async function fetchAndSave<T>(path: string) {
  const token = savedToken();
  const r = await send<T>("GET", path);
  if (r.status >= 500) throw new Error(`HTTP ${r.status}`);
  // Never save one account's bookings after switching to another.
  if (r.ok && token && savedToken() === token) await AsyncStorage.setItem(PREFIX + path, JSON.stringify(r.data)).catch(() => {});
  return r;
}

/** A show counts as upcoming until 3 hours after it starts (people check the ticket during the show). */
export const stillUpcoming = (b: { status: string; show: { startsAt: string } }) =>
  b.status === "confirmed" && new Date(b.show.startsAt).getTime() >= Date.now() - 3 * 3_600_000;

/** Save the tickets for upcoming shows, so they open offline even if never opened before. */
export async function saveUpcoming(list: BookingSummary[]) {
  for (const b of list.filter(stillUpcoming).slice(-10)) {
    if (await AsyncStorage.getItem(`${PREFIX}/bookings/${b.id}`)) continue;
    await fetchAndSave<BookingDetails>(`/bookings/${b.id}`);
  }
}

type State<T> = { path: string; data: T | null; problem: "offline" | "missing" | "signed-out" | null };

/** The saved copy first, then the server's. `offline` = showing the saved copy (or nothing) because the server can't be reached. */
export function useSaved<T>(path: string | null) {
  const [state, setState] = useState<State<T> | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!path) return;
    try {
      const r = await fetchAndSave<T>(path);
      setState({ path, data: r.ok ? r.data : null, problem: r.ok ? null : r.status === 401 ? "signed-out" : "missing" });
    } catch {
      setState((s) => ({ path, data: s?.path === path ? s.data : null, problem: "offline" }));
    }
  }, [path]);

  useEffect(() => {
    if (!path) return;
    let stop = false;
    void (async () => {
      const saved = await AsyncStorage.getItem(PREFIX + path).catch(() => null);
      if (stop) return;
      if (saved) setState({ path, data: JSON.parse(saved) as T, problem: null });
      await load();
    })();
    return () => {
      stop = true;
    };
  }, [path, load]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const current = state?.path === path ? state : null;
  return { data: current?.data ?? null, problem: current?.problem ?? null, loading: !!path && !current, refreshing, refresh, load };
}
