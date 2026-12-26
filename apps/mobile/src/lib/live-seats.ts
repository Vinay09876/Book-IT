import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import type { LiveSeatMessage, ShowSeatState } from "@bookit/shared";
import { API_URL, send } from "@/lib/api";
import { savedToken } from "@/lib/token";

/** Fallback refresh, used only while the live connection is down. */
const POLL_MS = 5000;
/** Keeps the live connection open through mobile networks. */
const PING_MS = 30_000;

/** Phones can send headers with a WebSocket (browsers can't), so the app signs in with its token. */
type PhoneWebSocket = new (url: string, protocols: undefined, options: { headers: Record<string, string> }) => WebSocket;

function open(showId: string) {
  const url = `${API_URL.replace(/^http/, "ws")}/shows/${showId}/live`;
  if (Platform.OS === "web") return new WebSocket(url);
  const token = savedToken();
  const headers = { "x-bookit-app": "1", ...(token ? { authorization: `Bearer ${token}` } : {}) };
  return new (WebSocket as unknown as PhoneWebSocket)(url, undefined, { headers });
}

/**
 * Seats taken by others, and those held by this customer, updated live by the server.
 * Reconnects by itself (1s, 2s, 4s… up to 30s), and at once when the app is opened again.
 */
export function useLiveSeats(showId: string, signedIn: boolean) {
  const [state, setState] = useState<ShowSeatState | null>(null);
  const live = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const { ok, data } = await send<ShowSeatState>("GET", `/shows/${showId}/seats`);
      if (ok) setState(data);
    } catch {
      /* offline: keep the last known seats */
    }
  }, [showId]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let retry = 0;
    let ping: ReturnType<typeof setInterval> | undefined;
    let again: ReturnType<typeof setTimeout> | undefined;

    const disconnect = () => {
      clearInterval(ping);
      clearTimeout(again);
      live.current = false;
      const old = ws;
      ws = null;
      old?.close();
    };
    const connect = () => {
      disconnect();
      const mine = open(showId);
      ws = mine;
      let me: string | null = null;
      mine.onopen = () => {
        if (ws !== mine) return mine.close();
        retry = 0;
        live.current = true;
        ping = setInterval(() => mine.readyState === WebSocket.OPEN && mine.send("ping"), PING_MS);
      };
      mine.onmessage = (e) => {
        if (ws !== mine || e.data === "pong") return;
        const msg = JSON.parse(String(e.data)) as LiveSeatMessage;
        if (msg.type === "hello") {
          me = msg.me;
          return;
        }
        // The browser preview can't sign in on this connection, so it asks which seats are its own.
        if (Platform.OS === "web") return void refresh();
        const seats: ShowSeatState["seats"] = {};
        const held: string[] = [];
        for (const id of msg.sold) seats[id] = "sold";
        for (const [id, tag] of Object.entries(msg.held)) {
          if (me && tag === me) held.push(id);
          else seats[id] = "held";
        }
        setState({ seats, mine: held });
      };
      mine.onclose = () => {
        if (ws !== mine) return;
        disconnect();
        again = setTimeout(connect, Math.min(30_000, 1000 * 2 ** retry++));
      };
    };

    connect();
    void refresh();
    const poll = setInterval(() => {
      if (!live.current && AppState.currentState === "active") void refresh();
    }, POLL_MS);
    // A phone silently drops connections of apps in the background: start a fresh one on return.
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") return;
      retry = 0;
      connect();
      void refresh();
    });
    return () => {
      disconnect();
      clearInterval(poll);
      sub.remove();
    };
  }, [showId, signedIn, refresh]); // signing in reconnects as that customer

  return { state, refresh };
}
