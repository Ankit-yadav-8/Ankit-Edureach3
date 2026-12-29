import crypto from "crypto";
import jwt from "jsonwebtoken";
import Mentor from "../models/Mentor.js";
import Enrollment from "../models/Enrollment.js";
import User from "../models/User.js";

// Every token this app issues is signed with the same JWT_SECRET, so the claim
// set is the ONLY thing separating a student token from an admin or mentor one.
// Mentor tokens are therefore stamped with an explicit type and are rejected by
// requireAuth (see middleware/auth.js) — a mentor token must never be usable to
// act as a student.
export const MENTOR_TYP = "mentor";

// Short TTL: reads student data, so cap at 8h with explicit HS256 + unique jti.
export function signMentorToken(mentor) {
  return jwt.sign(
    { typ: MENTOR_TYP, id: String(mentor._id), v: mentor.tokenVersion || 0, jti: crypto.randomUUID() },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: "8h" }
  );
}

// Gate for mentor-only endpoints. Re-reads the mentor on every request rather
// than trusting the token body, so an admin revoking access (active:false) or
// rotating tokenVersion takes effect immediately instead of at token expiry.
export async function requireMentor(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Not authenticated" });

  let payload;
  try { payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] }); }
  catch { return res.status(401).json({ error: "Invalid or expired token" }); }

  if (payload?.typ !== MENTOR_TYP || !payload.id) {
    return res.status(403).json({ error: "Mentor authentication required" });
  }

  const mentor = await Mentor.findById(payload.id).select("-passwordHash").lean();
  if (!mentor || !mentor.active) return res.status(403).json({ error: "Mentor access revoked" });
  if ((mentor.tokenVersion || 0) !== (payload.v || 0)) {
    return res.status(401).json({ error: "Session expired, sign in again" });
  }

  req.mentor = mentor;
  next();
}

// Blocks every data route until the admin-issued password has been replaced.
export function requirePasswordChanged(req, res, next) {
  if (req.mentor?.mustChangePassword) {
    return res.status(403).json({ error: "Set a new password before continuing", mustChangePassword: true });
  }
  next();
}

// Collect all email addresses a student may save progress/tests under:
// checkout Enrollment.email plus the linked User account email (matched by
// userId or 10-digit phone when checkout email differs from login email).
export async function buildStudentIdentityMaps(enrollments) {
  const userIds = enrollments.map((e) => e.userId).filter(Boolean);
  const enrEmails = [...new Set(enrollments.map((e) => String(e.email || "").toLowerCase().trim()).filter(Boolean))];
  const phones = [...new Set(
    enrollments
      .map((e) => String(e.phone10 || e.phone || "").replace(/\D/g, "").slice(-10))
      .filter((p) => p.length === 10)
  )];

  const or = [];
  if (userIds.length) or.push({ _id: { $in: userIds } });
  if (enrEmails.length) or.push({ email: { $in: enrEmails } });
  if (phones.length) {
    or.push({ phone: { $in: phones } });
    or.push({ phone: { $in: phones.map((p) => `+91${p}`) } });
    or.push({ phone: { $in: phones.map((p) => `91${p}`) } });
  }

  const users = or.length
    ? await User.find({ $or: or }).select("_id email phone lastLogin").lean()
    : [];

  const byId = new Map(users.map((u) => [String(u._id), u]));
  const byEmail = new Map();
  const byPhone10 = new Map();
  for (const u of users) {
    if (u.email) byEmail.set(u.email.toLowerCase().trim(), u);
    const p10 = String(u.phone || "").replace(/\D/g, "").slice(-10);
    if (p10.length === 10 && !byPhone10.has(p10)) byPhone10.set(p10, u);
  }

  const allEmailsSet = new Set(enrEmails);
  const emailsBySid = new Map();
  const userBySid = new Map();

  for (const e of enrollments) {
    const sid = String(e.studentId || "").toUpperCase();
    const p10 = String(e.phone10 || e.phone || "").replace(/\D/g, "").slice(-10);
    const enrEmail = String(e.email || "").toLowerCase().trim();
    const matchedUser =
      (e.userId && byId.get(String(e.userId))) ||
      (enrEmail && byEmail.get(enrEmail)) ||
      (p10.length === 10 && byPhone10.get(p10)) ||
      null;

    const cands = [];
    if (matchedUser?.email) cands.push(matchedUser.email.toLowerCase().trim());
    if (enrEmail && !cands.includes(enrEmail)) cands.push(enrEmail);

    cands.forEach((em) => allEmailsSet.add(em));
    emailsBySid.set(sid, cands);
    userBySid.set(sid, matchedUser);
  }

  return {
    allEmails: [...allEmailsSet],
    emailsBySid,
    userBySid,
  };
}

// The single chokepoint for "may this mentor see this student?".
//
// Answering from the mentor's own `students` array alone is not enough: an
// admin could assign a CP ID that was never a real paid enrolment, so we also
// confirm the enrolment exists. Returns the enrolment (including candidateEmails
// covering both checkout email and login User email) or null.
export async function resolveAssignedStudent(mentor, rawStudentId) {
  const studentId = String(rawStudentId || "").trim().toUpperCase();
  if (!studentId) return null;

  const assigned = (mentor.students || []).map((s) => String(s).toUpperCase());
  if (!assigned.includes(studentId)) return null;

  const enr = await Enrollment.findOne({ studentId, status: "paid" })
    .sort({ createdAt: -1 })
    .select("studentId userId name email parentEmail phone phone10 plan accessStatus revokedAt createdAt")
    .lean();
  if (!enr) return null;

  const { emailsBySid, userBySid } = await buildStudentIdentityMaps([enr]);
  const candidateEmails = emailsBySid.get(studentId) || [];
  const linkedUser = userBySid.get(studentId) || null;
  const primaryEmail = (enr.email || linkedUser?.email || "").toLowerCase().trim();

  if (!primaryEmail && candidateEmails.length === 0) return null;

  return {
    ...enr,
    email: primaryEmail,
    candidateEmails: candidateEmails.length ? candidateEmails : [primaryEmail],
    linkedUser,
  };
}
