import { lazy } from "react";

/* Robust lazy() for route and section code-split chunks.

   1. Transient network hiccups → retry cleanly up to twice before failing.
   2. Stale chunk after a new deploy → purge old SW caches and hard-reload once
      with a cache-busting query? Wait: keep URL clean using location.reload(),
      debounced across a 10-second window so it never loops. */

const RELOAD_FLAG = "cp:chunk-reloaded";

async function purgeCachesAndReload() {
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
  } catch { /* ignore cache cleanup issues */ }
  window.location.reload();
}

function isChunkLoadError(err) {
  const msg = String(err?.message || err || "");
  return /dynamically imported module|Importing a module script failed|Failed to fetch|ChunkLoadError|error loading dynamically/i.test(msg);
}

async function load(factory) {
  try {
    return await factory();
  } catch (err) {
    await new Promise((r) => setTimeout(r, 300));
    try {
      return await factory();
    } catch (err2) {
      await new Promise((r) => setTimeout(r, 600));
      try {
        return await factory();
      } catch (err3) {
        if (isChunkLoadError(err3)) {
          try {
            const lastReload = Number(sessionStorage.getItem(RELOAD_FLAG) || 0);
            if (Date.now() - lastReload > 10000) {
              sessionStorage.setItem(RELOAD_FLAG, String(Date.now()));
              purgeCachesAndReload();
              return await new Promise(() => {});
            }
          } catch { /* sessionStorage unavailable */ }
        }
        throw err3;
      }
    }
  }
}

export function lazyRetry(factory) {
  const Comp = lazy(() => load(factory));
  Comp.preload = () => { try { Promise.resolve(factory()).catch(() => {}); } catch { /* ignore */ } };
  return Comp;
}

export function clearChunkReloadFlag() {
  try { sessionStorage.removeItem(RELOAD_FLAG); } catch { /* ignore */ }
}
