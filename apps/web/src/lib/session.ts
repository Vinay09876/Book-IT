"use client";
/**
 * Who is signed in, for client components. Fetched once per page load from GET /auth/me
 * (the login cookie is HttpOnly, so only the API can read it) and shared by every component.
 * Pages themselves stay static and cached: the user is never part of server rendering.
 */
import { useSyncExternalStore } from "react";
import type { SessionUser } from "@bookit/shared";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8787";

type State = { status: "loading" | "ready"; user: SessionUser | null };
let state: State = { status: "loading", user: null };
let started = false;
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

export async function refreshSession() {
  try {
    const res = await fetch(`${API_URL}/auth/me`, { credentials: "include", cache: "no-store" });
    const data = (await res.json()) as { user: SessionUser | null };
    set({ status: "ready", user: data.user });
  } catch {
    set({ status: "ready", user: null });
  }
}

export async function signOut() {
  await fetch(`${API_URL}/auth/logout`, { method: "POST", credentials: "include" }).catch(() => {});
  set({ status: "ready", user: null });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    void refreshSession();
  }
  return () => listeners.delete(listener);
}

const serverState: State = { status: "loading", user: null };

export function useSession(): State {
  return useSyncExternalStore(subscribe, () => state, () => serverState);
}

/** The login page URL that returns to `next` afterwards. */
export const loginHref = (next: string) => `/login?next=${encodeURIComponent(next)}`;
