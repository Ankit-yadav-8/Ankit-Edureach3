/* Service Worker v23 — network-first HTML navigations + safe asset handling.
   Lets browser fetch images natively when online so image rendering is never delayed or dropped. */
const CACHE = "edureach-v23";
const SHELL = ["/manifest.webmanifest", "/favicon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()).catch(() => {})
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    if (url.pathname.startsWith("/api/")) return;
  } catch {
    return;
  }

  // Always fetch fresh HTML for SPA navigations (never serve stale index.html when online)
  if (request.mode === "navigate") {
    e.respondWith(
      (async () => {
        try {
          const fresh = await fetch(url.pathname + url.search, {
            cache: "no-store",
            credentials: "same-origin",
          });
          if (fresh && fresh.status < 400) return fresh;
        } catch {
          // Offline fallback below
        }
        try {
          const cached = (await caches.match("/index.html")) || (await caches.match("/"));
          if (cached) return cached;
        } catch {}
        return new Response(
          '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Campus Point · Reconnecting</title><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="font-family:sans-serif;text-align:center;padding:40px 16px;color:#0f172a;"><h2 style="margin:0 0 8px;">Connection interrupted</h2><p style="color:#64748b;margin:0 0 16px;">Tap Reload to fetch the latest page.</p><button onclick="location.reload()" style="background:#FF693D;color:#fff;border:none;padding:10px 18px;border-radius:8px;font-weight:700;cursor:pointer;">Reload</button></body></html>',
          { status: 200, headers: { "Content-Type": "text/html" } }
        );
      })()
    );
    return;
  }

  // Hashed Vite chunks (/assets/*.js, /assets/*.css): convert SPA HTML-200 fallbacks into real 404s.
  if (url.pathname.startsWith("/assets/") && /\.(m?js|css)$/i.test(url.pathname)) {
    e.respondWith(
      (async () => {
        try {
          const res = await fetch(request);
          const ct = (res.headers.get("content-type") || "").toLowerCase();
          if (url.pathname.endsWith(".css") && ct.includes("text/html")) {
            return new Response("", { status: 404, statusText: "Stale CSS Chunk" });
          }
          if (/\.(m?js)$/i.test(url.pathname) && ct.includes("text/html")) {
            return new Response("", { status: 404, statusText: "Stale JS Chunk" });
          }
          return res;
        } catch {
          return new Response("", { status: 408, statusText: "Network Timeout" });
        }
      })()
    );
  }
});
