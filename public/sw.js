/* Service Worker v22 — network-first HTML navigations + safe asset handling.
   Never caches HTML fallback responses for JS/CSS chunks after deployments. */
const CACHE = "edureach-v22";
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

  // Hashed Vite chunks (/assets/*.js, /assets/*.css): bypass SW cache completely so
  // new deploys never collide, and convert SPA HTML-200 fallbacks into real 404s.
  if (url.pathname.startsWith("/assets/")) {
    e.respondWith(
      (async () => {
        try {
          const res = await fetch(request);
          const ct = (res.headers.get("content-type") || "").toLowerCase();
          if ((url.pathname.endsWith(".js") || url.pathname.endsWith(".mjs")) && ct.includes("text/html")) {
            return new Response("", { status: 404, statusText: "Stale JS Chunk" });
          }
          if (url.pathname.endsWith(".css") && ct.includes("text/html")) {
            return new Response("", { status: 404, statusText: "Stale CSS Chunk" });
          }
          return res;
        } catch {
          return new Response("", { status: 408, statusText: "Network Timeout" });
        }
      })()
    );
    return;
  }

  // Unhashed media (/images/, /assets/team/): Stale-While-Revalidate
  const isMedia = url.pathname.startsWith("/images/") || /\.(png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(url.pathname);
  if (isMedia) {
    e.respondWith(
      (async () => {
        try {
          const cached = await caches.match(request);
          const networkFetch = fetch(request)
            .then((res) => {
              if (res && res.status === 200) {
                const copy = res.clone();
                caches.open(CACHE).then((c) => c.put(request, copy)).catch(() => {});
              }
              return res;
            })
            .catch(() => null);
          if (cached) {
            e.waitUntil(networkFetch);
            return cached;
          }
          return (await networkFetch) || new Response("", { status: 404 });
        } catch {
          return new Response("", { status: 408, statusText: "Network Timeout" });
        }
      })()
    );
  }
});
