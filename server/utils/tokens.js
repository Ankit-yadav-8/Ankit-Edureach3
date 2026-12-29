import crypto from "crypto";
import jwt from "jsonwebtoken";

// Student session tokens.
//
// Security properties:
//  1. TYPE (`typ: "student"`). Refuses mentor/admin tokens even though they share
//     JWT_SECRET.
//  2. REVOCATION (`v: user.tokenVersion`). Bumping tokenVersion immediately invalidates
//     every issued token on password reset or "log out everywhere".
//  3. SHORT ACCESS TTL + BOUNDED SESSION LIFETIME (`authAt` + `MAX_STUDENT_SESSION_MS`).
//     Each access token expires in 24h, and background /refresh preserves the
//     original `authAt` timestamp instead of extending sessions infinitely — forcing
//     re-authentication after 14 days maximum.
export const STUDENT_TTL = "24h";
export const MAX_STUDENT_SESSION_MS = 14 * 24 * 60 * 60 * 1000; // 14 days max across refreshes

export function getSessionAuthAt(payload) {
  if (!payload) return null;
  if (typeof payload.authAt === "number" && Number.isFinite(payload.authAt)) return payload.authAt;
  if (typeof payload.iat === "number" && Number.isFinite(payload.iat)) return payload.iat * 1000;
  return null;
}

export function isSessionWithinMaxAge(payload, now = Date.now()) {
  const authAt = getSessionAuthAt(payload);
  if (!authAt || authAt > now + 5 * 60 * 1000) return false;
  return now - authAt < MAX_STUDENT_SESSION_MS;
}

export function signStudentToken(user, { authAt } = {}) {
  const originMs = typeof authAt === "number" && Number.isFinite(authAt) ? authAt : Date.now();
  return jwt.sign(
    {
      typ: "student",
      id: String(user._id),
      v: user.tokenVersion || 0,
      authAt: originMs,
      jti: crypto.randomUUID(),
    },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: STUDENT_TTL }
  );
}
