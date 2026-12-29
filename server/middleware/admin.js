import crypto from "crypto";
import jwt from "jsonwebtoken";

// Constant-time comparison so response timing can't be used to guess the key
// byte-by-byte. timingSafeEqual throws on length mismatch, so we hash both
// sides to a fixed length first.
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// ── PRIMARY ADMIN KEY ────────────────────────────────────────────────────
// Step 1 of admin 4FA — constant-time check of the primary admin key.
export function verifyAdminKey(key) {
  const adminKey = (process.env.ADMIN_KEY || "").trim();
  if (!adminKey) {
    console.error("[auth/admin] ADMIN_KEY environment variable is not configured — access denied.");
    return false;
  }
  return safeEqual(String(key || "").trim(), adminKey);
}

// ── SECONDARY ADMIN KEY ─────────────────────────────────────────────────
// Step 3 of admin 4FA — constant-time check of the secondary (previous) admin key.
export function verifyAdminKeySecondary(key) {
  const secondaryKey = (process.env.ADMIN_KEY_SECONDARY || "").trim();
  if (!secondaryKey) {
    console.error("[auth/admin] ADMIN_KEY_SECONDARY environment variable is not configured — access denied.");
    return false;
  }
  return safeEqual(String(key || "").trim(), secondaryKey);
}

// ── CHALLENGE TOKENS (inter-step proof) ─────────────────────────────────
// Short-lived JWT that proves the holder completed a specific phase of login.
// These are NOT admin session tokens — they only gate the NEXT step.
export function signChallengeToken(phase, expiresIn = "3m") {
  return jwt.sign(
    { typ: "admin_challenge", phase, admin: false, challenge: true, jti: crypto.randomUUID() },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn }
  );
}

export function verifyChallengeToken(token, expectedPhase) {
  if (!token) return false;
  try {
    const payload = jwt.verify(String(token), process.env.JWT_SECRET, { algorithms: ["HS256"] });
    return (
      payload?.challenge === true &&
      payload?.admin !== true &&
      payload?.phase === expectedPhase &&
      (payload?.typ === undefined || payload?.typ === "admin_challenge")
    );
  } catch {
    return false;
  }
}

// ── ADMIN SESSION TOKEN ─────────────────────────────────────────────────
// Final session token, issued only after ALL 4 steps are verified (4h TTL).
export function signAdminToken() {
  return jwt.sign(
    { typ: "admin", admin: true, jti: crypto.randomUUID() },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: "4h" }
  );
}

// Gate for admin-only data endpoints. Requires the OTP-issued session token
// (sent as the `x-admin-token` header) — the raw admin key alone is NOT
// sufficient, which is what makes the login genuinely multi-step.
export function requireAdmin(req, res, next) {
  const token = req.headers["x-admin-token"];
  if (token) {
    try {
      const payload = jwt.verify(String(token), process.env.JWT_SECRET, { algorithms: ["HS256"] });
      if (
        payload?.admin === true &&
        !payload?.challenge &&
        (payload?.typ === undefined || payload?.typ === "admin")
      ) {
        return next();
      }
    } catch { /* invalid/expired token falls through to 403 */ }
  }
  return res.status(403).json({ error: "Admin authentication required" });
}
