import { API_BASE } from "../auth/api.js";

export function purchasePathForPlan(plan) {
  const p = String(plan || "").toLowerCase();
  if (p === "josaa") return "/josaa-2026";
  if (p === "all-colleges") return "/for-you";
  if (p.includes("jee-2028")) return "/mentorship/jee-2028";
  if (p.includes("neet")) return "/mentorship/neet";
  if (p.includes("foundation")) return "/mentorship/foundation";
  if (p.includes("jee")) return "/mentorship/jee-2027";
  return "/mentorship";
}

export function daysSinceEnrollment(createdAt) {
  if (!createdAt) return 0;
  const t = new Date(createdAt).getTime();
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((Date.now() - t) / (24 * 60 * 60 * 1000)));
}

/**
 * Subscribes to live enrollment access updates via SSE (/api/payment/access-events)
 * and pairs with a light background resync callback for serverless/tab-resume safety.
 */
export function subscribePlanAccessEvents({ token, mentorToken, adminToken, onEvent, pollMs = 15000 }) {
  if (!onEvent || (!token && !mentorToken && !adminToken)) return () => {};

  const qs = adminToken
    ? `adminToken=${encodeURIComponent(adminToken)}`
    : mentorToken
      ? `mentorToken=${encodeURIComponent(mentorToken)}`
      : `token=${encodeURIComponent(token)}`;

  let es = null;
  let closed = false;

  try {
    if (typeof EventSource !== "undefined") {
      es = new EventSource(`${API_BASE}/api/payment/access-events?${qs}`);
      es.onmessage = (msg) => {
        if (closed) return;
        try {
          const parsed = JSON.parse(msg.data);
          if (parsed?.type === "access_changed") {
            onEvent(parsed);
          }
        } catch {
          // Ignore keepalive / malformed chunk
        }
      };
    }
  } catch {
    // Fallback polling + focus listeners continue working smoothly
  }

  const onFocusOrVisible = () => {
    if (closed) return;
    if (document.visibilityState === "visible") {
      onEvent({ type: "sync" });
    }
  };

  window.addEventListener("focus", onFocusOrVisible);
  document.addEventListener("visibilitychange", onFocusOrVisible);

  const timer = pollMs > 0
    ? setInterval(() => {
        if (!closed && document.visibilityState === "visible") {
          onEvent({ type: "poll" });
        }
      }, pollMs)
    : null;

  return () => {
    closed = true;
    if (es) es.close();
    if (timer) clearInterval(timer);
    window.removeEventListener("focus", onFocusOrVisible);
    document.removeEventListener("visibilitychange", onFocusOrVisible);
  };
}
