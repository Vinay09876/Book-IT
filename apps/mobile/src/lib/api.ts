import { useCallback, useEffect, useRef, useState } from "react";
import Constants from "expo-constants";
import { savedToken } from "@/lib/token";

const LIVE = "https://api.bookit.vinaycode.com";
const LIVE_WEB = "https://bookit.vinaycode.com";

/**
 * Which backend the app talks to:
 * - EXPO_PUBLIC_API_URL if set (e.g. the live API, to try the app against the live site);
 * - while developing, the API on the computer running Expo (`npm run dev:app`): the phone reaches it
 *   over Wi-Fi at the same address Expo itself uses;
 * - in a built app, the live API.
 */
const setUrl = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "");
const local = __DEV__ && !setUrl ? `http://${Constants.expoConfig?.hostUri?.split(":")[0] ?? "localhost"}` : null;
export const API_URL = setUrl || (local ? `${local}:8787` : LIVE);
/** The website that goes with that backend: the payment page and the policies open there. */
export const WEB_URL = local ? `${local}:3100` : LIVE_WEB;

const TIMEOUT_MS = 15_000;

/**
 * A request as the signed-in customer. Never throws for an error answer (look at `status`);
 * throws only when the server can't be reached.
 */
export async function send<T>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<{ ok: boolean; status: number; data: T }> {
  const token = savedToken();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method,
      signal: stop.signal,
      credentials: "omit", // the app signs in with its token, never with cookies
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { ok: res.ok, status: res.status, data: (await res.json().catch(() => ({}))) as T };
  } finally {
    clearTimeout(timer);
  }
}

/** Public GET from the API. null = not found; throws when offline or the server fails. */
export async function get<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  const cancel = () => stop.abort();
  signal?.addEventListener("abort", cancel);
  try {
    const res = await fetch(`${API_URL}${path}`, { signal: stop.signal });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

type Result<T> = { path: string; data: T | null; failed: boolean };

/**
 * Load `path` (null = nothing to load yet). When the path changes, the old answer is dropped at once,
 * so one city's or date's shows never appear under another. `refresh` keeps showing the current data.
 */
export function useApi<T>(path: string | null) {
  const [result, setResult] = useState<Result<T> | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const running = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    running.current?.abort();
    if (!path) return;
    const mine = new AbortController();
    running.current = mine;
    try {
      const data = await get<T>(path, mine.signal);
      if (!mine.signal.aborted) setResult({ path, data, failed: false });
    } catch {
      if (!mine.signal.aborted)
        // A failed refresh keeps what is already on screen.
        setResult((r) => (r?.path === path && r.data ? r : { path, data: null, failed: true }));
    }
  }, [path]);

  useEffect(() => {
    void load();
    return () => running.current?.abort();
  }, [load]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);
  const retry = useCallback(() => {
    setResult(null);
    void load();
  }, [load]);

  const current = result?.path === path ? result : null;
  return { data: current?.data ?? null, loading: !!path && !current, failed: !!current?.failed, refreshing, refresh, retry };
}
