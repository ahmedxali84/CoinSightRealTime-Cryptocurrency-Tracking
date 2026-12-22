"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { authApi, type User, type WatchlistItem } from "@/lib/api";

// Guests get FREE_SECONDS of use, then the login popup. Closing it (✕) gives GRACE_SECONDS more,
// then it comes back - like TradingView. Time only counts while the tab is visible, and it is kept
// in localStorage so a page refresh does not reset it.
export const FREE_SECONDS = 5 * 60;
export const GRACE_SECONDS = 60;

const TOKEN_KEY = "coinsight:token";
const USER_KEY = "coinsight:user";
const TRIAL_KEY = "coinsight:trial";

type Trial = { used: number; promptAt: number };
export type AuthMode = "login" | "signup";
type Modal = { mode: AuthMode; reason: "trial" | "manual" } | null;

type AuthContextValue = {
  user: User | null;
  token: string | null;
  ready: boolean;
  modal: Modal;
  secondsLeft: number | null;
  openAuth: (mode: AuthMode) => void;
  closeAuth: () => void;
  setMode: (mode: AuthMode) => void;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  // Coins the user starred (user_watchlist table); empty for guests
  watchlist: WatchlistItem[];
  isWatched: (coinId: string) => boolean;
  toggleWatch: (coinId: string) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function readTrial(): Trial {
  try {
    const t = JSON.parse(localStorage.getItem(TRIAL_KEY) ?? "");
    if (typeof t?.used === "number" && typeof t?.promptAt === "number") return t;
  } catch {
    // missing or corrupt - start fresh
  }
  return { used: 0, promptAt: FREE_SECONDS };
}

const writeTrial = (t: Trial) => localStorage.setItem(TRIAL_KEY, JSON.stringify(t));

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setToken(null);
    setUser(null);
  }, []);

  // Restore the session: show the cached user at once, then confirm the token with the backend
  useEffect(() => {
    const saved = localStorage.getItem(TOKEN_KEY);
    if (!saved) {
      setReady(true);
      return;
    }
    setToken(saved);
    try {
      setUser(JSON.parse(localStorage.getItem(USER_KEY) ?? "null"));
    } catch {
      setUser(null);
    }
    setReady(true);
    authApi
      .me(saved)
      .then((u) => {
        setUser(u);
        localStorage.setItem(USER_KEY, JSON.stringify(u));
      })
      .catch((e) => {
        // Only a rejected token logs out; a backend that is down keeps the cached session
        if (e instanceof Error && e.message === "Not logged in") clearSession();
      });
  }, [clearSession]);

  // Guest timer
  useEffect(() => {
    if (!ready || user) {
      setSecondsLeft(null);
      return;
    }
    const check = (t: Trial) => {
      setSecondsLeft(Math.max(0, t.promptAt - t.used));
      if (t.used >= t.promptAt) setModal((m) => m ?? { mode: "signup", reason: "trial" });
    };
    check(readTrial());
    if (modal) return; // paused while the popup is open
    const id = setInterval(() => {
      if (document.hidden) return;
      const t = readTrial();
      t.used += 1;
      writeTrial(t);
      check(t);
    }, 1000);
    return () => clearInterval(id);
  }, [ready, user, modal]);

  // Load the watchlist whenever someone logs in; clear it on logout
  useEffect(() => {
    if (!token || !user) {
      setWatchlist([]);
      return;
    }
    authApi.watchlist(token).then(setWatchlist).catch(() => undefined);
  }, [token, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const watchedIds = useMemo(() => new Set(watchlist.map((w) => w.coin_id)), [watchlist]);
  const isWatched = useCallback((coinId: string) => watchedIds.has(coinId), [watchedIds]);

  const toggleWatch = useCallback(
    async (coinId: string) => {
      if (!token || !user) {
        setModal({ mode: "signup", reason: "manual" });
        return;
      }
      setWatchlist(await authApi.watch(token, coinId, !watchedIds.has(coinId)));
    },
    [token, user, watchedIds],
  );

  const openAuth = useCallback((mode: AuthMode) => setModal({ mode, reason: "manual" }), []);
  const setMode = useCallback((mode: AuthMode) => setModal((m) => (m ? { ...m, mode } : m)), []);

  const closeAuth = useCallback(() => {
    setModal((m) => {
      const t = readTrial();
      // ✕ on the time-up popup (or any popup after time is up): one more minute
      if (m?.reason === "trial" || t.used >= t.promptAt) writeTrial({ ...t, promptAt: t.used + GRACE_SECONDS });
      return null;
    });
  }, []);

  const startSession = useCallback((t: string, u: User) => {
    localStorage.setItem(TOKEN_KEY, t);
    localStorage.setItem(USER_KEY, JSON.stringify(u));
    setToken(t);
    setUser(u);
    setModal(null);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const r = await authApi.login(email, password);
      startSession(r.token, r.user);
    },
    [startSession],
  );

  const signup = useCallback(
    async (name: string, email: string, password: string) => {
      const r = await authApi.signup(name, email, password);
      startSession(r.token, r.user);
    },
    [startSession],
  );

  const logout = useCallback(async () => {
    if (token) await authApi.logout(token).catch(() => undefined);
    clearSession();
  }, [token, clearSession]);

  return (
    <AuthContext.Provider
      value={{
        user, token, ready, modal, secondsLeft, openAuth, closeAuth, setMode, login, signup, logout,
        watchlist, isWatched, toggleWatch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
