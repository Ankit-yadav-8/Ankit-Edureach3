import { Component } from "react";

/* Catches render/chunk-load errors in the routed page so a single failed
   page never white-screens the whole app. Stale-chunk errors trigger a cache-clearing
   reload with debounce; unexpected render errors log cleanly and offer recovery. */
export default class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false, isChunk: false };
  }

  static getDerivedStateFromError(err) {
    const msg = String(err?.message || "");
    const stale = /dynamically imported module|Importing a module script failed|Failed to fetch|ChunkLoadError|error loading dynamically/i.test(msg);
    return { failed: true, isChunk: stale };
  }

  componentDidCatch(err, info) {
    console.error("[RouteErrorBoundary]", err?.message || err, info?.componentStack || "");
    const msg = String(err?.message || "");
    const stale = /dynamically imported module|Importing a module script failed|Failed to fetch|ChunkLoadError|error loading dynamically/i.test(msg);
    if (stale) {
      try {
        const lastReload = Number(sessionStorage.getItem("cp:chunk-reloaded") || 0);
        if (Date.now() - lastReload > 10000) {
          sessionStorage.setItem("cp:chunk-reloaded", String(Date.now()));
          this.handleHardReload();
        }
      } catch { /* ignore */ }
    }
  }

  handleHardReload = async () => {
    try { sessionStorage.removeItem("cp:chunk-reloaded"); } catch {}
    try {
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      }
    } catch {}
    window.location.reload();
  };

  render() {
    if (this.state.failed) {
      return (
        <div style={{ minHeight: "60vh", display: "grid", placeItems: "center", textAlign: "center", padding: "2rem" }}>
          <div>
            <div style={{ fontFamily: "'Sora',sans-serif", fontWeight: 800, fontSize: 20, color: "#1c1c28", marginBottom: 8 }}>
              {this.state.isChunk ? "New version available" : "This page couldn’t load"}
            </div>
            <div style={{ color: "#6b6770", marginBottom: 18, fontFamily: "'Inter',system-ui,sans-serif", maxWidth: 420 }}>
              {this.state.isChunk
                ? "A newer version of Campus Point was just deployed. Tap Reload to load the updated files."
                : "Something interrupted rendering this view. Tap Reload or return safely to your dashboard."}
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
              <button
                onClick={this.handleHardReload}
                style={{ background: "#FF5A36", color: "#fff", border: "none", borderRadius: 9999, padding: "11px 26px", fontWeight: 700, fontFamily: "'Inter',system-ui,sans-serif", cursor: "pointer" }}
              >
                Reload
              </button>
              <button
                onClick={() => { window.location.assign("/dashboard"); }}
                style={{ background: "#f1f5f9", color: "#1c1c28", border: "1px solid #cbd5e1", borderRadius: 9999, padding: "11px 22px", fontWeight: 700, fontFamily: "'Inter',system-ui,sans-serif", cursor: "pointer" }}
              >
                My Dashboard
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
