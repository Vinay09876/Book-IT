import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { SessionUser } from "@bookit/shared";
import { send } from "@/lib/api";
import { forgetSaved } from "@/lib/saved";
import { loadToken, savedToken, saveToken } from "@/lib/token";

const USER_KEY = "bookit.user";

interface Session {
  /** False for a moment at start, while the saved login is read. */
  ready: boolean;
  signedIn: boolean;
  /** Null when signed out, or signed in but not loaded yet. */
  user: SessionUser | null;
  signIn: (token: string) => Promise<void>;
  /** End the login on the server too. */
  signOut: () => Promise<void>;
  /** The server says the login is no longer valid: clear it from this phone. */
  expired: () => Promise<void>;
}
const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);

  const expired = useCallback(async () => {
    setSignedIn(false);
    setUser(null);
    await saveToken(null);
    await Promise.all([AsyncStorage.removeItem(USER_KEY), forgetSaved()]).catch(() => {});
  }, []);

  const loadUser = useCallback(async () => {
    const asked = savedToken();
    try {
      const { ok, data } = await send<{ user: SessionUser | null }>("GET", "/auth/me");
      if (!ok || savedToken() !== asked) return;
      if (!data.user) return await expired();
      setUser(data.user);
      await AsyncStorage.setItem(USER_KEY, JSON.stringify(data.user));
    } catch {
      /* offline: stay signed in, so saved tickets still open */
    }
  }, [expired]);

  useEffect(() => {
    void (async () => {
      const token = await loadToken();
      if (token) {
        setSignedIn(true);
        const saved = await AsyncStorage.getItem(USER_KEY).catch(() => null);
        if (saved) setUser(JSON.parse(saved) as SessionUser);
      }
      setReady(true);
      if (token) await loadUser();
    })();
  }, [loadUser]);

  const signIn = useCallback(
    async (token: string) => {
      await saveToken(token);
      setSignedIn(true);
      await loadUser();
    },
    [loadUser],
  );

  const signOut = useCallback(async () => {
    await send("POST", "/auth/logout").catch(() => {});
    await expired();
  }, [expired]);

  const value = useMemo(() => ({ ready, signedIn, user, signIn, signOut, expired }), [ready, signedIn, user, signIn, signOut, expired]);
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession() {
  const v = use(SessionContext);
  if (!v) throw new Error("useSession needs SessionProvider");
  return v;
}
