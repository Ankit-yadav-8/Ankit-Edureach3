import { createContext, useContext, useEffect, useState } from "react";
import { apiLogin, apiSignup, apiMe, apiRefresh, apiLogoutAll, API_BASE } from "./api.js";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

// ── helpers ───────────────────────────────────────────────────
const TOKEN_KEY = "edureach:token";
const USER_KEY  = "edureach:user";

function readCache() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function writeCache(user) {
  try { localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch {}
}
function clearCache() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  // The dashboard caches the account's plans to paint before the API answers
  // (see Dashboard.jsx). It's account-scoped, but signing out should still not
  // leave the last user's purchases sitting in a shared browser.
  localStorage.removeItem("cp:plans");
}

// Access tokens expire in 24h; an active user's token is silently refreshed when
// <6h remain, bounded by the server's 14-day max session cap (`authAt`).
const RENEW_WHEN_UNDER_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_SESSION_MS      = 14 * 24 * 60 * 60 * 1000; // 14 days cap

/* Reads `exp` & `authAt` out of the JWT body as scheduling hints only — the
   server verifies signature, tokenVersion, and max age on every request. */
function readTokenTiming(token) {
  try {
    const body = JSON.parse(atob(token.split(".")[1]));
    const now = Date.now();
    const msLeft = typeof body.exp === "number" ? body.exp * 1000 - now : null;
    const authAt = typeof body.authAt === "number" ? body.authAt : (typeof body.iat === "number" ? body.iat * 1000 : null);
    const maxLeft = authAt ? (authAt + MAX_SESSION_MS) - now : null;
    return { msLeft, maxLeft };
  } catch { return { msLeft: null, maxLeft: null }; }
}

// ── provider ──────────────────────────────────────────────────
export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || "");

  // Only hydrate user from cache if a token also exists -
  // prevents a brief isLoggedIn=true flash when token is gone but cache isn't.
  const [user, setUser] = useState(() => {
    const savedToken = localStorage.getItem(TOKEN_KEY);
    return savedToken ? readCache() : null;
  });

  const [loginOpen, setLoginOpen] = useState(false);
  const [loginMode, setLoginMode] = useState("login");

  useEffect(() => {
    if (!token) { setUser(null); return; }
    let cancelled = false;
    let renewTimer = null;

    const tryRefresh = async () => {
      try {
        const { token: fresh } = await apiRefresh(token);
        if (cancelled || !fresh) return;
        localStorage.setItem(TOKEN_KEY, fresh);
        setToken(fresh); // re-runs this effect once with the new token
      } catch (err) {
        if (cancelled) return;
        if (err?.status === 401 || err?.status === 403) {
          clearCache();
          setToken("");
          setUser(null);
        }
      }
    };

    // Background verify - update user silently; clear if the token is stale.
    // This is also where a REVOKED session lands: the server now rejects a token
    // whose version no longer matches or whose 14-day lifetime elapsed.
    apiMe(token)
      .then(async ({ user }) => {
        if (cancelled) return;
        setUser(user); writeCache(user);

        const { msLeft, maxLeft } = readTokenTiming(token);
        if (maxLeft !== null && maxLeft <= 0) {
          clearCache(); setToken(""); setUser(null);
          return;
        }
        if (msLeft !== null) {
          if (msLeft < RENEW_WHEN_UNDER_MS) {
            await tryRefresh();
          } else {
            // Schedule renewal right before the 24h access window drops under 6h,
            // keeping active exam/study tabs alive seamlessly within the 14d cap.
            const waitMs = Math.max(5000, msLeft - RENEW_WHEN_UNDER_MS);
            if (waitMs < 24 * 60 * 60 * 1000) {
              renewTimer = setTimeout(() => { if (!cancelled) tryRefresh(); }, waitMs);
            }
          }
        }
      })
      .catch((err) => {
        if (cancelled) return;
        // ONLY evict the session if the server explicitly rejected the token
        // (revoked, tampered, or expired 401/403). Never log a student out on
        // network blips, timeouts, or Render cold-starts (502/503).
        if (err?.status === 401 || err?.status === 403) {
          clearCache();
          setToken("");
          setUser(null);
        }
      });

    return () => {
      cancelled = true;
      if (renewTimer) clearTimeout(renewTimer);
    };
  }, [token]);

  const save = ({ token, user }) => {
    localStorage.setItem(TOKEN_KEY, token);
    writeCache(user);
    setToken(token);
    setUser(user);
  };

  // Merge a partial profile patch into the cached user (used after the
  // dashboard "Edit info" save), preserving fields the patch doesn't return.
  const updateUser = (patch) => setUser((prev) => {
    const next = { ...(prev || {}), ...(patch || {}) };
    writeCache(next);
    return next;
  });

  const value = {
    user, token, isLoggedIn: !!user,
    saveSession: save,
    updateUser,
    login:  async (email, password) => save(await apiLogin({ email, password })),
    signup: async (form) => save(await apiSignup(form)),
    logout: () => { clearCache(); setToken(""); setUser(null); },
    // Ends the session on every other device too. Keeps this one signed in with
    // the fresh token the server hands back.
    logoutEverywhere: async () => {
      const { token: fresh } = await apiLogoutAll(token);
      localStorage.setItem(TOKEN_KEY, fresh);
      setToken(fresh);
    },
    loginOpen, loginMode,
    openLogin:   () => {
      fetch(`${API_BASE}/health`, { method: "GET", keepalive: true }).catch(() => {});
      setLoginMode("login");  setLoginOpen(true);
    },
    openSignup:  () => {
      fetch(`${API_BASE}/health`, { method: "GET", keepalive: true }).catch(() => {});
      setLoginMode("signup"); setLoginOpen(true);
    },
    openReset:   () => {
      fetch(`${API_BASE}/health`, { method: "GET", keepalive: true }).catch(() => {});
      setLoginMode("resetOtp");  setLoginOpen(true);
    },
    closeLogin:  () => setLoginOpen(false),
    requireAuth: (fn) => (user ? fn?.() : setLoginOpen(true)),
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}