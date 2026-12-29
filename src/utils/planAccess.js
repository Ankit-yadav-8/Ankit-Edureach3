import { API_BASE } from "../auth/api.js";

export function canonicalPlanKey(plan) {
  const p = String(plan || "").trim().toLowerCase();
  if (!p) return "";
  return p.replace(/-(6m|intl)$/i, "");
}

export function resolveCheckoutPlanKey(plan) {
  const p = String(plan || "").trim();
  if (!p) return "mentor-jee-2027-6m";
  const validExact = new Set([
    "josaa",
    "all-colleges",
    "mentor-jee-2027-call",
    "mentor-jee-2027-6m",
    "mentor-neet-2027-6m",
    "mentor-jee-2028-6m",
    "mentor-neet-2028-6m",
    "mentor-foundation-6m",
    "mentor-jee-2027-intl",
    "mentor-neet-2027-intl",
    "mentor-jee-2028-intl",
    "mentor-neet-2028-intl",
    "mentor-foundation-intl",
  ]);
  if (validExact.has(p)) return p;
  if (validExact.has(`${p}-6m`)) return `${p}-6m`;
  const lower = p.toLowerCase();
  if (lower.includes("neet") && lower.includes("2028")) return "mentor-neet-2028-6m";
  if (lower.includes("neet")) return "mentor-neet-2027-6m";
  if (lower.includes("jee") && lower.includes("2028")) return "mentor-jee-2028-6m";
  if (lower.includes("foundation")) return "mentor-foundation-6m";
  return "mentor-jee-2027-6m";
}

export function displayPlanName(plan, rawLabel = "") {
  const cleanLabel = String(rawLabel || "").trim();
  if (cleanLabel && !/^mentor-/i.test(cleanLabel)) return cleanLabel;
  const p = String(plan || "").toLowerCase();
  const isIntl = p.endsWith("-intl");
  const isCall = p.endsWith("-call");
  let base = "";
  if (p === "josaa") base = "JoSAA + CSAB 2026 Counselling";
  else if (p === "all-colleges") base = "All Colleges Counselling (Any Rank)";
  else if (p.includes("jee-2027")) base = "Jee-Mentorship-2027";
  else if (p.includes("jee-2028")) base = "Jee-Mentorship-2028";
  else if (p.includes("neet-2027")) base = "Neet-Mentorship-2027";
  else if (p.includes("neet-2028")) base = "Neet-Mentorship-2028";
  else if (p.includes("foundation")) base = "Foundation-Mentorship (Class 9th -10th)";
  if (!base) return cleanLabel || plan || "";
  if (isCall) return `${base} (Call & WhatsApp)`;
  if (isIntl) return `${base} (International)`;
  return base;
}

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
