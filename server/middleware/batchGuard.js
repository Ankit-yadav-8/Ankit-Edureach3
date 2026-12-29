import User from "../models/User.js";
import Enrollment from "../models/Enrollment.js";
import { ensureStudentId } from "../utils/studentId.js";
import { purchasePathForPlan } from "../utils/plans.js";

// ─────────────────────────────────────────────────────────────────────────────
// Batch guard — the heart of community & CBT access control.
// A student may belong to MORE THAN ONE mentorship batch. Each enrollment carries
// its own `accessStatus` ("active" | "revoked"). Revoking one plan immediately
// blocks that specific plan (code: "PLAN_REVOKED") without affecting any other
// active plans the student owns.
// ─────────────────────────────────────────────────────────────────────────────
export async function requireBatch(req, res, next) {
  try {
    const user = req.authUser || await User.findById(req.user.id).select("email phone name region photoPath").lean();
    if (!user?.email) return res.status(403).json({ error: "No account found." });
    const email = user.email.toLowerCase();
    const phone10 = String(user.phone || "").replace(/\D/g, "").slice(-10);
    const or = [{ email }, { userId: req.user.id }];
    if (phone10.length === 10) or.push({ phone10 });
    const ownerFilter = { $or: or };

    // A batch the caller explicitly asked for (?plan= or x-batch-plan header).
    const requested = String(req.query.plan || req.headers["x-batch-plan"] || "").trim();

    let enr = null;
    if (/^mentor-/.test(requested)) {
      enr = await Enrollment.findOne({ status: "paid", plan: requested, ...ownerFilter })
        .sort({ createdAt: -1 })
        .lean();
      if (enr && enr.accessStatus === "revoked") {
        return res.status(403).json({
          error: "Your plan access has expired. Please purchase the plan again.",
          code: "PLAN_REVOKED",
          plan: enr.plan,
          purchasePath: purchasePathForPlan(enr.plan),
        });
      }
    }

    // No (or unowned) plan requested → most recent ACTIVE mentorship batch.
    if (!enr) {
      enr = await Enrollment.findOne({
        status: "paid",
        ...ownerFilter,
        plan: { $gte: "mentor-", $lt: "mentor." },
        accessStatus: { $ne: "revoked" },
      })
        .sort({ createdAt: -1 })
        .lean();
    }

    if (!enr) {
      // Check if they only own revoked mentorship enrollment(s) so UI can show the Buy Again prompt.
      const revoked = await Enrollment.findOne({
        status: "paid",
        ...ownerFilter,
        plan: { $gte: "mentor-", $lt: "mentor." },
        accessStatus: "revoked",
      })
        .sort({ createdAt: -1 })
        .lean();

      if (revoked) {
        return res.status(403).json({
          error: "Your plan access has expired. Please purchase the plan again.",
          code: "PLAN_REVOKED",
          plan: revoked.plan,
          purchasePath: purchasePathForPlan(revoked.plan),
        });
      }

      return res.status(403).json({
        error: "The community is for enrolled mentorship students.",
        code: "NOT_ENROLLED",
      });
    }

    // Fast-path: avoid redundant DB lookup if studentId is already assigned on the enrollment
    const studentId = enr.studentId || await ensureStudentId(enr._id, enr.createdAt);

    req.batch = {
      enrollmentId: enr._id,
      userId: String(req.user.id),
      plan: enr.plan,
      studentId,
      name: enr.name || user.name || "Student",
      region: enr.region || user.region || "Indian",
      email,
      photoPath: user.photoPath || "",
      parentEmail: (enr.parentEmail || "").toLowerCase(),
      createdAt: enr.createdAt,
    };
    next();
  } catch (e) {
    console.error("[requireBatch]", e?.message || e);
    res.status(500).json({ error: "Server error" });
  }
}
