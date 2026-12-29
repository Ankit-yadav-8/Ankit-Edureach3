// Shared plan helpers used by the community + enrolment endpoints.
// (Kept separate from payment.js's PLANS catalogue so both can evolve without
//  importing Razorpay-specific code.)

export const PLAN_LABELS = {
  "josaa": "JoSAA + CSAB 2026 Counselling",
  "all-colleges": "All Colleges Counselling (Any Rank)",
  "mentor-jee-2027-call": "Jee-Mentorship-2027 (Call & WhatsApp)",
  "mentor-jee-2027-6m": "Jee-Mentorship-2027",
  "mentor-neet-2027-6m": "Neet-Mentorship-2027",
  "mentor-jee-2028-6m": "Jee-Mentorship-2028",
  "mentor-neet-2028-6m": "Neet-Mentorship-2028",
  "mentor-foundation-6m": "Foundation-Mentorship (Class 9th -10th)",
  "mentor-jee-2027": "Jee-Mentorship-2027",
  "mentor-neet-2027": "Neet-Mentorship-2027",
  "mentor-jee-2028": "Jee-Mentorship-2028",
  "mentor-neet-2028": "Neet-Mentorship-2028",
  "mentor-foundation": "Foundation-Mentorship (Class 9th -10th)",
  "mentor-jee-2027-intl": "Jee-Mentorship-2027 (International)",
  "mentor-neet-2027-intl": "Neet-Mentorship-2027 (International)",
  "mentor-jee-2028-intl": "Jee-Mentorship-2028 (International)",
  "mentor-neet-2028-intl": "Neet-Mentorship-2028 (International)",
  "mentor-foundation-intl": "Foundation-Mentorship (Class 9th -10th) (International)",
  "public": "Public Community",
};

const BATCH_LABELS = {
  "mentor-jee-2027-call": "Jee-Mentorship-2027 (Call & WhatsApp)",
  "mentor-jee-2027-6m": "Jee-Mentorship-2027",
  "mentor-neet-2027-6m": "Neet-Mentorship-2027",
  "mentor-jee-2028-6m": "Jee-Mentorship-2028",
  "mentor-neet-2028-6m": "Neet-Mentorship-2028",
  "mentor-foundation-6m": "Foundation-Mentorship (Class 9th -10th)",
  "mentor-jee-2027": "Jee-Mentorship-2027",
  "mentor-neet-2027": "Neet-Mentorship-2027",
  "mentor-jee-2028": "Jee-Mentorship-2028",
  "mentor-neet-2028": "Neet-Mentorship-2028",
  "mentor-foundation": "Foundation-Mentorship (Class 9th -10th)",
  "mentor-jee-2027-intl": "Jee-Mentorship-2027 (International)",
  "mentor-neet-2027-intl": "Neet-Mentorship-2027 (International)",
  "mentor-jee-2028-intl": "Jee-Mentorship-2028 (International)",
  "mentor-neet-2028-intl": "Neet-Mentorship-2028 (International)",
  "mentor-foundation-intl": "Foundation-Mentorship (Class 9th -10th) (International)",
  "public": "Public Community",
};

// The sentinel "plan" used for the open, everyone-welcome public community room.
export const PUBLIC_ROOM = "public";

export const planLabel = (plan) => PLAN_LABELS[plan] || plan;
export const batchLabelFor = (plan) => BATCH_LABELS[plan] || planLabel(plan);

export const purchasePathForPlan = (plan) => {
  const p = String(plan || "").toLowerCase();
  if (p === "josaa") return "/josaa-2026";
  if (p === "all-colleges") return "/for-you";
  if (p.includes("jee-2028")) return "/mentorship/jee-2028";
  if (p.includes("neet")) return "/mentorship/neet";
  if (p.includes("foundation")) return "/mentorship/foundation";
  if (p.includes("jee")) return "/mentorship/jee-2027";
  return "/mentorship";
};

export const daysSinceEnrollment = (createdAt, now = Date.now()) => {
  if (!createdAt) return 0;
  const t = new Date(createdAt).getTime();
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((now - t) / (24 * 60 * 60 * 1000)));
};

// 2-year tracks (…-2028) stay valid for 24 months, everything else for 12.
export const monthsFor = (plan) => (/2028/.test(String(plan)) ? 24 : 12);

export const validUntilFor = (plan, from) => {
  const d = new Date(from || Date.now());
  d.setMonth(d.getMonth() + monthsFor(plan));
  return d;
};

// Which exam track a plan belongs to — drives the subject chips in the composer.
export const examFor = (plan) => {
  const p = String(plan || "").toLowerCase();
  if (p.includes("neet")) return "NEET";
  if (p.includes("foundation")) return "Foundation";
  return "JEE";
};
