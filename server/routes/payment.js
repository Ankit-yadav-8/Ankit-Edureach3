import express from "express";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import Razorpay from "razorpay";
import Enrollment from "../models/Enrollment.js";
import Coupon from "../models/Coupon.js";
import User from "../models/User.js";
import Mentor from "../models/Mentor.js";
import { requireAdmin } from "../middleware/admin.js";
import { verifyAdminKey } from "../middleware/admin.js";
import { requireAuth, optionalAuth } from "../middleware/auth.js";
import { ensureStudentId, nextStudentId } from "../utils/studentId.js";
import { batchLabelFor, validUntilFor, purchasePathForPlan, daysSinceEnrollment } from "../utils/plans.js";
import { emitAccessChange, subscribeAccessEvents } from "../utils/accessEvents.js";
import { sendPaymentReceiptEmail, sendAdminPaymentApprovalEmail } from "../utils/mailer.js";

const router = express.Router();

/* Plan catalogue — amount is fixed on the server so it can't be tampered
   with from the client. Keep the keys in sync with the frontend.
   Indian students get 6-month and 1-year tiers; International gets 1-year. */
const PLANS = {
  "josaa":         { amount: 299,  label: "JoSAA + CSAB 2026 Counselling" },
  "all-colleges":  { amount: 499,  label: "All Colleges Counselling (Any Rank)" },

  // ── Indian Mentorship ──
  "mentor-jee-2027-call":  { amount: 999,   label: "Jee-Mentorship-2027 (Call & WhatsApp)" },
  "mentor-jee-2027-6m":    { amount: 3499,  label: "Jee-Mentorship-2027" },
  "mentor-neet-2027-6m":   { amount: 3499,  label: "Neet-Mentorship-2027" },
  "mentor-jee-2028-6m":    { amount: 3499,  label: "Jee-Mentorship-2028" },
  "mentor-neet-2028-6m":   { amount: 3499,  label: "Neet-Mentorship-2028" },
  "mentor-foundation-6m":  { amount: 3499,  label: "Foundation-Mentorship (Class 9th -10th)" },

  // ── International · 1 year (₹13,999) ──
  "mentor-jee-2027-intl":      { amount: 13999, label: "Jee-Mentorship-2027 (International)" },
  "mentor-neet-2027-intl":     { amount: 13999, label: "Neet-Mentorship-2027 (International)" },
  "mentor-jee-2028-intl":      { amount: 13999, label: "Jee-Mentorship-2028 (International)" },
  "mentor-neet-2028-intl":     { amount: 13999, label: "Neet-Mentorship-2028 (International)" },
  "mentor-foundation-intl":    { amount: 13999, label: "Foundation-Mentorship (Class 9th -10th) (International)" },
};

/* Map any plan key to its "family" (base batch name) for coupon matching.
   e.g. "mentor-jee-2027-6m" → "mentor-jee-2027",
        "mentor-jee-2027-intl" → "mentor-jee-2027" */
function planFamily(planKey) {
  return planKey.replace(/-(6m|intl|call)$/, "");
}

/* Determine the region of a plan from its key */
function planRegion(planKey) {
  if (planKey.endsWith("-intl")) return "international";
  return "indian";
}

// Razorpay payloads sometimes send `notes: []` or `{}`; normalize safely.
function normalizeNotes(val) {
  return val && typeof val === "object" && !Array.isArray(val) ? { ...val } : {};
}

// Fallback plan resolver from captured rupee amount when order/payment notes lack a plan key.
function inferPlanFromAmount(rupees) {
  const amt = Math.round(Number(rupees) || 0);
  if (amt === 999) return "mentor-jee-2027-call";
  if (amt === 299) return "josaa";
  if (amt === 499) return "all-colleges";
  if (amt === 3499) return "mentor-jee-2027-6m";
  if (amt === 13999) return "mentor-jee-2027-intl";
  if (amt > 500 && amt < 1500) return "mentor-jee-2027-call";
  if (amt >= 1500 && amt <= 5000) return "mentor-jee-2027-6m";
  if (amt > 5000) return "mentor-jee-2027-intl";
  if (amt > 0 && amt <= 350) return "josaa";
  if (amt > 350 && amt <= 500) return "all-colleges";
  return null;
}

const KEY_ID     = process.env.RAZORPAY_KEY_ID;
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;

let razorpay = null;
if (KEY_ID && KEY_SECRET) {
  razorpay = new Razorpay({ key_id: KEY_ID, key_secret: KEY_SECRET });
} else {
  console.warn("⚠️  RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET not set — payments disabled.");
}

// Parse a rank-like value ("12,345" / " 678 ") to a positive number, else null.
const num = (v) => {
  const n = Number(String(v ?? "").replace(/[, ]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};

// Strip HTML tags and cap length to prevent stored XSS or oversized payload attacks
const clean = (val, maxLen = 200) => String(val ?? "").replace(/<[^>]*>?/gm, "").trim().slice(0, maxLen);

async function assignStudentIdForRenewalOrNew(enr, yearHint) {
  if (!enr || !/^mentor-/.test(enr.plan)) return null;
  if (enr.studentId) return enr.studentId;

  const ownerOr = [];
  if (enr.userId) ownerOr.push({ userId: enr.userId });
  if (enr.email) ownerOr.push({ email: String(enr.email).toLowerCase().trim() });
  const p10 = String(enr.phone10 || enr.phone || "").replace(/\D/g, "").slice(-10);
  if (p10.length === 10) ownerOr.push({ phone10: p10 });

  let existingId = null;
  if (ownerOr.length > 0) {
    const basePlan = enr.plan.replace(/-(6m|intl|call)$/, "");
    const prior = await Enrollment.findOne({
      _id: { $ne: enr._id },
      status: "paid",
      studentId: { $nin: [null, ""] },
      plan: { $regex: new RegExp(`^${basePlan.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(-(6m|intl|call))?$`) },
      $or: ownerOr,
    })
      .sort({ createdAt: -1 })
      .select("studentId")
      .lean();
    if (prior?.studentId) existingId = prior.studentId;
  }

  const yr = yearHint || new Date(enr.createdAt || Date.now()).getFullYear();
  const studentAssignedId = existingId || (await nextStudentId(yr));
  await Enrollment.updateOne(
    { _id: enr._id, $or: [{ studentId: null }, { studentId: "" }, { studentId: { $exists: false } }] },
    { $set: { studentId: studentAssignedId } }
  );
  return studentAssignedId;
}

/* ── Create an order ──────────────────────────────────────────────
   Body: { plan, name, email, phone, homeState, couponCode?, ... }
   Returns: { orderId, amount, currency, keyId, planLabel,
              originalAmount, discount, couponCode }                */
router.post("/order", async (req, res) => {
  try {
    if (!razorpay) return res.status(503).json({ error: "Payments are not configured yet." });

    const { plan, couponCode } = req.body || {};
    const planMeta = PLANS[plan];
    if (!planMeta) return res.status(400).json({ error: "Invalid plan selected." });

    const { name, email, phone } = req.body || {};
    if (!name || !String(name).trim()) return res.status(400).json({ error: "Name is required." });

    let finalAmount = planMeta.amount;
    let discount = 0;
    let appliedCoupon = "";

    // Server-side coupon validation — re-check even if the client already
    // validated, so a tampered request can't bypass the discount rules.
    if (couponCode && String(couponCode).trim()) {
      const code = String(couponCode).trim().toUpperCase();
      const coupon = await Coupon.findOne({ code, isActive: true });
      if (coupon) {
        const family = planFamily(plan);
        const region = planRegion(plan);
        const planMatch = coupon.applicablePlans.includes(family);
        const regionMatch = coupon.region === "both" || coupon.region === region;
        const usageOk = !coupon.maxUses || coupon.usageCount < coupon.maxUses;

        if (planMatch && regionMatch && usageOk) {
          discount = Math.min(coupon.discountAmount, finalAmount - 1); // never go below ₹1
          finalAmount = finalAmount - discount;
          appliedCoupon = code;
        }
      }
      // Silently ignore invalid coupons at order time — the client already
      // showed validation feedback; we just don't apply the discount.
    }

    const amountPaise = finalAmount * 100;

    const order = await razorpay.orders.create({
      amount: amountPaise,
      currency: "INR",
      receipt: `enr_${Date.now()}`,
      notes: {
        plan,
        name: String(name).slice(0, 100),
        email: String(email || "").slice(0, 100),
        phone: String(phone || "").slice(0, 30),
        couponCode: appliedCoupon,
      },
    });

    // Intentionally NOT persisted here. An enrolment document is written only
    // after the payment is verified as genuine (see /verify), so the
    // `enrollments` collection holds successful payments only — abandoned or
    // failed checkouts leave no trace in the database.
    res.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: KEY_ID,
      planLabel: planMeta.label,
      originalAmount: planMeta.amount,
      discount,
      couponCode: appliedCoupon,
    });
  } catch (e) {
    console.error("payment/order error:", e?.message || e);
    res.status(500).json({ error: "Could not start payment. Please try again." });
  }
});

/* ── Generate a live Razorpay Dynamic UPI QR code ─────────────────
   Allows mobile & desktop users to directly scan and pay with any UPI
   app without being forced into mobile intent app redirection.     */
router.post("/create-qr", optionalAuth, async (req, res) => {
  try {
    if (!razorpay) return res.status(503).json({ error: "Payments are not configured yet." });

    const { plan, couponCode, name, email, phone } = req.body || {};
    const planMeta = PLANS[plan];
    if (!planMeta) return res.status(400).json({ error: "Invalid plan selected." });
    if (!name || !String(name).trim()) return res.status(400).json({ error: "Name is required." });

    let finalAmount = planMeta.amount;
    let discount = 0;
    let appliedCoupon = "";

    if (couponCode && String(couponCode).trim()) {
      const code = String(couponCode).trim().toUpperCase();
      const coupon = await Coupon.findOne({ code, isActive: true });
      if (coupon) {
        const family = planFamily(plan);
        const region = planRegion(plan);
        const planMatch = coupon.applicablePlans.includes(family);
        const regionMatch = coupon.region === "both" || coupon.region === region;
        const usageOk = !coupon.maxUses || coupon.usageCount < coupon.maxUses;

        if (planMatch && regionMatch && usageOk) {
          discount = Math.min(coupon.discountAmount, finalAmount - 1);
          finalAmount = finalAmount - discount;
          appliedCoupon = code;
        }
      }
    }

    const amountPaise = finalAmount * 100;

    const qr = await razorpay.qrCode.create({
      type: "upi_qr",
      name: "Campus Point Mentorship",
      usage: "single_use",
      fixed_amount: true,
      payment_amount: amountPaise,
      description: planMeta.label || "Mentorship Enrolment",
      notes: {
        plan,
        name: String(name).slice(0, 100),
        email: String(email || "").slice(0, 100),
        phone: String(phone || "").slice(0, 30),
        couponCode: appliedCoupon,
      },
    });

    res.json({
      qrId: qr.id,
      imageUrl: qr.image_url,
      amount: finalAmount,
      planLabel: planMeta.label,
      discount,
      couponCode: appliedCoupon,
    });
  } catch (e) {
    console.error("payment/create-qr error:", e?.message || e);
    res.status(500).json({ error: "Could not generate QR code. Please try again." });
  }
});

/* ── Check if a dynamic QR code was paid ────────────────────────── */
router.post("/check-qr", optionalAuth, async (req, res) => {
  try {
    if (!razorpay) return res.status(503).json({ error: "Payments are not configured yet." });

    const { qrId, plan } = req.body || {};
    if (!qrId) return res.status(400).json({ error: "Missing qrId." });

    // Check existing enrollment in DB first (fast path)
    const existing = await Enrollment.findOne({ razorpayOrderId: qrId, status: "paid" });
    if (existing) {
      return res.json({ paid: true, paymentId: existing.razorpayPaymentId });
    }

    const payments = await razorpay.qrCode.fetchAllPayments(qrId);
    if (!payments || !payments.count || !payments.items || payments.items.length === 0) {
      return res.json({ paid: false });
    }

    const payment = payments.items[0];
    if (payment.status !== "captured" && payment.status !== "authorized") {
      return res.json({ paid: false, status: payment.status });
    }

    // Payment is verified genuine by Razorpay! Create enrollment now.
    const planMeta = PLANS[plan];
    if (!planMeta) return res.status(400).json({ error: "Invalid plan selected." });

    const couponCode = String(req.body.couponCode || "").trim().toUpperCase();
    let finalAmount = planMeta.amount;
    let discount = 0;
    if (couponCode) {
      const coupon = await Coupon.findOne({ code: couponCode, isActive: true });
      if (coupon) {
        const family = planFamily(plan);
        const region = planRegion(plan);
        const planMatch = coupon.applicablePlans.includes(family);
        const regionMatch = coupon.region === "both" || coupon.region === region;
        const usageOk = !coupon.maxUses || coupon.usageCount < coupon.maxUses;
        if (planMatch && regionMatch && usageOk) {
          discount = Math.min(coupon.discountAmount, finalAmount - 1);
          finalAmount = finalAmount - discount;
        }
      }
    }

    try {
      const approvalToken = crypto.randomBytes(32).toString("hex");
      const enr = await Enrollment.findOneAndUpdate(
        { razorpayOrderId: qrId },
        {
          plan,
          amount: finalAmount,
          originalAmount: discount > 0 ? planMeta.amount : null,
          couponCode: couponCode || "",
          region: planRegion(plan),
          ...(req.user?.id ? { userId: req.user.id } : {}),
          name:      clean(req.body.name, 100),
          email:     clean(req.body.email, 120).toLowerCase(),
          phone:     clean(req.body.phone, 30),
          phone10:   String(req.body.phone || "").replace(/\D/g, "").slice(-10),
          homeState: clean(req.body.homeState, 60),
          parentEmail: clean(req.body.parentEmail, 120).toLowerCase(),
          currentClass: clean(req.body.currentClass, 40),
          targetExam:   clean(req.body.targetExam, 60),
          jeeMainCrlRank:      num(req.body.jeeMainCrlRank),
          jeeMainCategoryRank: num(req.body.jeeMainCategoryRank),
          jeeAdvCrlRank:       num(req.body.jeeAdvCrlRank),
          jeeAdvCategoryRank:  num(req.body.jeeAdvCategoryRank),
          razorpayOrderId:   qrId,
          razorpayPaymentId: payment.id,
          status: "paid",
          accessStatus: "active",
          revokedAt: null,
          accessUpdatedAt: new Date(),
          emailApproved: false,
          confirmationEmailSent: false,
          approvalToken,
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );

      let studentAssignedId = enr?.studentId || null;
      if (enr && /^mentor-/.test(enr.plan) && !enr.studentId) {
        studentAssignedId = await assignStudentIdForRenewalOrNew(enr);
      }

      if (couponCode && discount > 0) {
        await Coupon.updateOne({ code: couponCode }, { $inc: { usageCount: 1 } }).catch(() => {});
      }

      if (enr) {
        emitAccessChange({
          enrollmentId: enr._id,
          plan: enr.plan,
          studentId: studentAssignedId,
          email: enr.email,
          userId: enr.userId,
          accessStatus: "active",
        });
      }

      sendAdminPaymentApprovalEmail({
        enrollmentId: enr._id,
        approvalToken,
        name: enr.name,
        email: enr.email,
        phone: enr.phone,
        planLabel: planMeta.label || plan,
        amount: finalAmount,
        orderId: qrId,
        paymentId: payment.id,
        studentId: studentAssignedId,
      }).catch((err) => console.error("[ADMIN PAYMENT APPROVAL ALERT ERROR]", err?.message || err));
    } catch (e) {
      console.error("qr enrollment persist error:", e?.message || e);
    }

    res.json({ paid: true, paymentId: payment.id });
  } catch (e) {
    console.error("payment/check-qr error:", e?.message || e);
    res.status(500).json({ error: "Could not check QR status." });
  }
});

/* ── Verify the payment signature ─────────────────────────────────
   Body: { razorpay_order_id, razorpay_payment_id, razorpay_signature,
           plan, name, email, phone, couponCode?, region?, ... }         */
router.post("/verify", optionalAuth, async (req, res) => {
  try {
    if (!KEY_SECRET) return res.status(503).json({ error: "Payments are not configured yet." });

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, plan } = req.body || {};
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature)
      return res.status(400).json({ error: "Missing payment details." });

    const expected = crypto
      .createHmac("sha256", KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    const valid =
      expected.length === razorpay_signature.length &&
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(razorpay_signature));

    // Couldn't verify → the payment isn't genuine, so we save NOTHING. The
    // enrolment collection only ever gains a row on a confirmed success.
    if (!valid) return res.status(400).json({ error: "Payment verification failed." });

    // Amount/label always come from the server catalogue, never the client.
    // If client passed an unknown/empty plan after a valid Razorpay signature,
    // recover it from Razorpay's order notes / captured amount so paid students are never dropped.
    let resolvedPlan = PLANS[plan] ? plan : "";
    if (!resolvedPlan && razorpay) {
      const fetchedOrder = await razorpay.orders.fetch(razorpay_order_id).catch(() => null);
      const ordNotes = normalizeNotes(fetchedOrder?.notes);
      if (ordNotes.plan && PLANS[ordNotes.plan]) {
        resolvedPlan = ordNotes.plan;
      } else {
        const fetchedPayment = await razorpay.payments.fetch(razorpay_payment_id).catch(() => null);
        resolvedPlan = inferPlanFromAmount(Math.round((Number(fetchedPayment?.amount || fetchedOrder?.amount) || 0) / 100)) || "";
      }
    }
    const planMeta = PLANS[resolvedPlan];
    if (!planMeta) return res.status(400).json({ error: "Invalid plan selected." });

    // Re-compute the final amount with the same coupon logic as /order so we
    // can record the correct amounts in the enrollment.
    const couponCode = String(req.body.couponCode || "").trim().toUpperCase();
    let finalAmount = planMeta.amount;
    let discount = 0;
    if (couponCode) {
      const coupon = await Coupon.findOne({ code: couponCode, isActive: true });
      if (coupon) {
        const family = planFamily(resolvedPlan);
        const region = planRegion(resolvedPlan);
        const planMatch = coupon.applicablePlans.includes(family);
        const regionMatch = coupon.region === "both" || coupon.region === region;
        const usageOk = !coupon.maxUses || coupon.usageCount < coupon.maxUses;
        if (planMatch && regionMatch && usageOk) {
          discount = Math.min(coupon.discountAmount, finalAmount - 1);
          finalAmount = finalAmount - discount;
        }
      }
    }

    // Signature is valid — the payment is genuine, so create the enrolment now.
    // Keyed on the order id + upsert so a retried verify can't duplicate it.
    // Best-effort: the money has already moved, so a DB hiccup must not fail
    // the response to the customer.
    try {
      const existingPaid = await Enrollment.findOne({ razorpayOrderId: razorpay_order_id, status: "paid" })
        .select("_id razorpayPaymentId")
        .lean();
      if (existingPaid) {
        return res.json({ ok: true, paymentId: existingPaid.razorpayPaymentId || razorpay_payment_id });
      }
      const approvalToken = crypto.randomBytes(32).toString("hex");
      const enr = await Enrollment.findOneAndUpdate(
        { razorpayOrderId: razorpay_order_id },
        {
          plan: resolvedPlan,
          amount: finalAmount,
          originalAmount: discount > 0 ? planMeta.amount : null,
          couponCode: couponCode || "",
          region: planRegion(resolvedPlan),
          // Link to the signed-in account when present — the reliable owner key,
          // independent of the (editable) email/phone typed into the form.
          ...(req.user?.id ? { userId: req.user.id } : {}),
          name:      clean(req.body.name, 100) || "Student",
          email:     clean(req.body.email, 120).toLowerCase(),
          phone:     clean(req.body.phone, 30),
          phone10:   String(req.body.phone || "").replace(/\D/g, "").slice(-10),
          homeState: clean(req.body.homeState, 60),
          parentEmail: clean(req.body.parentEmail, 120).toLowerCase(),
          currentClass: clean(req.body.currentClass, 40),
          targetExam:   clean(req.body.targetExam, 60),
          jeeMainCrlRank:      num(req.body.jeeMainCrlRank),
          jeeMainCategoryRank: num(req.body.jeeMainCategoryRank),
          jeeAdvCrlRank:       num(req.body.jeeAdvCrlRank),
          jeeAdvCategoryRank:  num(req.body.jeeAdvCategoryRank),
          razorpayOrderId:   razorpay_order_id,
          razorpayPaymentId: razorpay_payment_id,
          status: "paid",
          accessStatus: "active",
          revokedAt: null,
          accessUpdatedAt: new Date(),
          emailApproved: false,
          confirmationEmailSent: false,
          approvalToken,
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      // Mentorship students get a clean global ID (CP-2026-00042) on enrolment.
      let studentAssignedId = enr?.studentId || null;
      if (enr && /^mentor-/.test(enr.plan) && !enr.studentId) {
        studentAssignedId = await assignStudentIdForRenewalOrNew(enr);
      }
      // Increment the coupon usage counter after a successful paid enrolment.
      if (couponCode && discount > 0) {
        await Coupon.updateOne({ code: couponCode }, { $inc: { usageCount: 1 } }).catch(() => {});
      }

      if (enr) {
        emitAccessChange({
          enrollmentId: enr._id,
          plan: enr.plan,
          studentId: studentAssignedId,
          email: enr.email,
          userId: enr.userId,
          accessStatus: "active",
        });
      }

      // Workflow: Send email to ADMIN first for review & approval before sending user receipt
      sendAdminPaymentApprovalEmail({
        enrollmentId: enr._id,
        approvalToken,
        name: enr.name,
        email: enr.email,
        phone: enr.phone,
        planLabel: planMeta.label || resolvedPlan,
        amount: finalAmount,
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        studentId: studentAssignedId,
      }).catch((err) => console.error("[ADMIN PAYMENT APPROVAL ALERT ERROR]", err?.message || err));
    } catch (e) { console.error("enrollment persist (paid) error:", e?.message || e); }

    res.json({ ok: true, paymentId: razorpay_payment_id });
  } catch (e) {
    console.error("payment/verify error:", e?.message || e);
    res.status(500).json({ error: "Could not verify payment." });
  }
});

/* ── Shared Razorpay Capture Persist & Reconciliation ──────────────
   Idempotently persists a captured Razorpay payment into `enrollments`,
   fetching the order's `notes` if missing and assigning a studentId. */
async function recordCapturedRazorpayPayment(payment, order = null, { sendAlert = true } = {}) {
  const paymentId = payment?.id;
  const orderId = payment?.order_id || order?.id || "";
  if (!paymentId) return { inserted: false };

  const matchOr = [{ razorpayPaymentId: paymentId }];
  if (orderId) matchOr.push({ razorpayOrderId: orderId });
  const existing = await Enrollment.findOne({ status: "paid", $or: matchOr }).lean();
  if (existing) return { inserted: false, enrollment: existing };

  let notes = { ...normalizeNotes(order?.notes), ...normalizeNotes(payment?.notes) };
  if (!notes.plan && orderId && razorpay) {
    const fetchedOrder = await razorpay.orders.fetch(orderId).catch(() => null);
    notes = { ...normalizeNotes(fetchedOrder?.notes), ...notes };
  }

  const capturedRupees = payment?.amount ? Math.round(Number(payment.amount) / 100) : 0;
  const plan = notes.plan && PLANS[notes.plan] ? notes.plan : inferPlanFromAmount(capturedRupees);
  if (!plan || !PLANS[plan]) return { inserted: false };

  const planMeta = PLANS[plan];
  const couponCode = String(notes.couponCode || "").trim().toUpperCase();
  let finalAmount = capturedRupees > 0 ? capturedRupees : planMeta.amount;
  let discount = Math.max(0, planMeta.amount - finalAmount);

  if (!capturedRupees && couponCode) {
    const coupon = await Coupon.findOne({ code: couponCode, isActive: true });
    if (coupon) {
      discount = Math.min(coupon.discountAmount, finalAmount - 1);
      finalAmount = finalAmount - discount;
    }
  }

  const email = clean(notes.email || payment?.email || "", 120).toLowerCase();
  const phone = clean(notes.phone || payment?.contact || "", 30);
  const phone10 = phone.replace(/\D/g, "").slice(-10);
  const name = clean(notes.name || payment?.name || (email ? email.split("@")[0] : "") || phone || "Student", 100) || "Student";

  let matchedUserId = null;
  if (email) {
    const u = await User.findOne({ email }).select("_id").lean().catch(() => null);
    if (u?._id) matchedUserId = u._id;
  }

  const approvalToken = crypto.randomBytes(32).toString("hex");
  const filter = orderId ? { razorpayOrderId: orderId } : { razorpayPaymentId: paymentId };
  const enr = await Enrollment.findOneAndUpdate(
    filter,
    {
      plan,
      amount: finalAmount,
      originalAmount: discount > 0 ? planMeta.amount : null,
      couponCode,
      region: planRegion(plan),
      ...(matchedUserId ? { userId: matchedUserId } : {}),
      name,
      email,
      phone,
      phone10,
      razorpayOrderId: orderId || paymentId,
      razorpayPaymentId: paymentId,
      status: "paid",
      accessStatus: "active",
      revokedAt: null,
      accessUpdatedAt: new Date(),
      emailApproved: false,
      confirmationEmailSent: false,
      approvalToken,
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  if (payment?.created_at && enr?._id) {
    await Enrollment.updateOne(
      { _id: enr._id },
      { $set: { createdAt: new Date(Number(payment.created_at) * 1000) } },
      { timestamps: false }
    ).catch(() => {});
  }

  let studentAssignedId = enr?.studentId || null;
  if (enr && /^mentor-/.test(enr.plan) && !enr.studentId) {
    const yr = payment?.created_at
      ? new Date(Number(payment.created_at) * 1000).getFullYear()
      : new Date(enr.createdAt || Date.now()).getFullYear();
    studentAssignedId = await assignStudentIdForRenewalOrNew(enr, yr);
  }

  if (couponCode && discount > 0) {
    await Coupon.updateOne({ code: couponCode }, { $inc: { usageCount: 1 } }).catch(() => {});
  }

  if (enr) {
    emitAccessChange({
      enrollmentId: enr._id,
      plan: enr.plan,
      studentId: studentAssignedId,
      email: enr.email,
      userId: enr.userId,
      accessStatus: "active",
    });
  }

  if (sendAlert && enr) {
    sendAdminPaymentApprovalEmail({
      enrollmentId: enr._id,
      approvalToken,
      name: enr.name,
      email: enr.email,
      phone: enr.phone,
      planLabel: planMeta.label || plan,
      amount: finalAmount,
      orderId: orderId || paymentId,
      paymentId,
      studentId: studentAssignedId,
    }).catch((err) => console.error("[ADMIN PAYMENT APPROVAL ALERT ERROR]", err?.message || err));
  }

  return { inserted: true, enrollment: enr };
}

let lastRazorpaySyncAt = 0;
let inFlightSync = null;

export async function syncMissingRazorpayPayments({ force = false, count = 50 } = {}) {
  if (!razorpay) return { syncedCount: 0, checkedCount: 0, skipped: "Payments not configured" };

  const now = Date.now();
  if (!force && now - lastRazorpaySyncAt < 20000) {
    return { syncedCount: 0, checkedCount: 0, throttled: true };
  }
  if (inFlightSync) return inFlightSync;

  inFlightSync = (async () => {
    try {
      const fetchPaymentsPromise = razorpay.payments.all({ count });
      const res = force
        ? await fetchPaymentsPromise
        : await Promise.race([
            fetchPaymentsPromise,
            new Promise((resolve) => setTimeout(() => resolve(null), 4500)),
          ]);
      if (!res?.items) return { syncedCount: 0, checkedCount: 0, timedOut: !force };

      lastRazorpaySyncAt = Date.now();
      const captured = res.items.filter((p) => p?.status === "captured");
      let syncedCount = 0;
      for (const p of captured) {
        const ageMs = p?.created_at ? Date.now() - Number(p.created_at) * 1000 : 0;
        const result = await recordCapturedRazorpayPayment(p, null, { sendAlert: ageMs > 0 && ageMs < 48 * 3600 * 1000 }).catch((e) => {
          console.error("[syncMissingRazorpayPayments item]", p?.id, e?.message || e);
          return null;
        });
        if (result?.inserted) syncedCount++;
      }
      return { syncedCount, checkedCount: captured.length };
    } catch (e) {
      console.error("[syncMissingRazorpayPayments]", e?.message || e);
      return { syncedCount: 0, checkedCount: 0, error: e?.message || "Sync failed" };
    } finally {
      inFlightSync = null;
    }
  })();

  return inFlightSync;
}

/* ── Razorpay Server-to-Server Webhook ─────────────────────────────
   Provides 100% fail-safe automated capture directly from Razorpay.
   Even if a user's mobile browser drops internet or closes right
   after paying in their UPI/banking app, the enrollment is captured
   and recorded automatically with zero delay.
   Cost: ₹0 (Free standard Razorpay capability).                      */
router.post("/webhook", async (req, res) => {
  try {
    const signature = req.headers["x-razorpay-signature"];
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET;

    if (!webhookSecret) {
      console.warn("[payment/webhook] Webhook secret not set in environment.");
      return res.status(503).json({ error: "Webhook not configured" });
    }

    if (!signature || !req.rawBody) {
      return res.status(400).json({ error: "Missing signature or body payload" });
    }

    const expected = crypto
      .createHmac("sha256", webhookSecret)
      .update(req.rawBody)
      .digest("hex");

    const valid =
      expected.length === signature.length &&
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));

    if (!valid) {
      console.warn("[payment/webhook] Invalid webhook signature detected.");
      return res.status(400).json({ error: "Invalid signature" });
    }

    const event = req.body?.event;
    if (event === "payment.captured" || event === "order.paid") {
      const payment = req.body?.payload?.payment?.entity;
      const order = req.body?.payload?.order?.entity;
      if (payment?.id) {
        await recordCapturedRazorpayPayment(payment, order, { sendAlert: true });
      }
    }

    return res.status(200).json({ status: "ok" });
  } catch (err) {
    console.error("[payment/webhook error]", err?.message || err);
    return res.status(500).json({ error: "Webhook processing failed" });
  }
});

/* ── Logged-in user: their own successful purchases ──────────────── */
router.get("/my-enrollments", requireAuth, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const user = req.authUser || await User.findById(req.user.id).select("email phone").lean();
    // Match a purchase to this account by ANY stable identifier: the account id
    // stored at checkout, the account email, or the account phone (matched on
    // the last 10 digits so formatting differences don't hide a paid enrolment).
    const or = [{ userId: req.user.id }];
    if (user?.email) or.push({ email: user.email.toLowerCase() });
    const phone10 = String(user?.phone || "").replace(/\D/g, "").slice(-10);
    // Equality against the stored phone10, not /\d{10}$/ against free-text
    // `phone`: a suffix regex can't use an index, so having it inside this $or
    // made the whole query a collection scan no matter what else matched.
    if (phone10.length === 10) or.push({ phone10 });
    const items = await Enrollment.find({ status: "paid", $or: or })
      .sort({ createdAt: -1 }).lean();

    // Auto-claim any enrollments that matched via email or phone but don't have a userId yet.
    // This permanently binds them to the user and prevents purchase hijacking.
    const unlinkedIds = items.filter((e) => !e.userId).map((e) => e._id);
    if (unlinkedIds.length > 0) {
      await Enrollment.updateMany(
        { _id: { $in: unlinkedIds } },
        { $set: { userId: req.user.id } }
      );
      items.forEach(e => {
        if (!e.userId) e.userId = req.user.id;
      });
    }
    // Compute the earliest original enrollment date per canonical batch so a Buy Again
    // renewal preserves the full prior study history instead of pruning older entries.
    const earliestByCanonical = new Map();
    for (const e of items) {
      const ck = String(e.plan || "").replace(/-(6m|intl|call)$/, "").toLowerCase();
      if (!e.createdAt) continue;
      const cur = earliestByCanonical.get(ck);
      if (!cur || new Date(e.createdAt).getTime() < new Date(cur).getTime()) {
        earliestByCanonical.set(ck, e.createdAt);
      }
    }

    // Mentorship enrolments carry a student ID, a batch label and a validity
    // window — back-fill the ID here so older students get one on first open.
    const enrollments = await Promise.all(items.map(async (e) => {
      const isMentor = /^mentor-/.test(e.plan);
      const studentId = isMentor ? (e.studentId || await ensureStudentId(e._id, e.createdAt)) : null;
      const accessStatus = e.accessStatus === "revoked" ? "revoked" : "active";
      const ck = String(e.plan || "").replace(/-(6m|intl|call)$/, "").toLowerCase();
      return {
        ...e,
        studentId,
        planLabel: PLANS[e.plan]?.label || e.plan,
        accessStatus,
        revokedAt: e.revokedAt || null,
        firstEnrolledAt: earliestByCanonical.get(ck) || e.createdAt,
        daysSinceEnrollment: daysSinceEnrollment(e.createdAt),
        purchasePath: purchasePathForPlan(e.plan),
        ...(isMentor ? { batchLabel: batchLabelFor(e.plan), validUntil: validUntilFor(e.plan, e.createdAt) } : {}),
      };
    }));
    res.json({ enrollments });
  } catch (e) {
    console.error("[payment/my-enrollments]", e?.message || e);
    res.status(500).json({ error: "Server error" });
  }
});

/* ── Admin: list successful payments (paid enrolments only) ───────── */
router.get("/enrollments", requireAdmin, async (req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    await syncMissingRazorpayPayments({ force: req.query.sync === "1", count: 40 }).catch(() => {});
    const items = await Enrollment.find({ status: "paid" }).sort({ createdAt: -1 }).lean();
    const enrollments = items.map((e) => ({
      ...e,
      planLabel: PLANS[e.plan]?.label || e.plan,
      paymentStatusLabel: "Successful",
      accessStatus: e.accessStatus === "revoked" ? "revoked" : "active",
      revokedAt: e.revokedAt || null,
      daysSinceEnrollment: daysSinceEnrollment(e.createdAt),
      purchasePath: purchasePathForPlan(e.plan),
    }));
    res.json({ total: enrollments.length, enrollments });
  } catch (e) {
    console.error("[payment/enrollments]", e?.message || e);
    res.status(500).json({ error: "Server error" });
  }
});

/* ── Admin: Payments & Enrollments section (all statuses + access control) ── */
router.get("/admin-enrollments", requireAdmin, async (req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    if (req.query.sync === "1") {
      await syncMissingRazorpayPayments({ force: true, count: 40 }).catch(() => {});
    }
    const items = await Enrollment.find().sort({ createdAt: -1 }).lean();
    const enrollments = items.map((e) => {
      const paymentStatusLabel =
        e.status === "paid" ? "Successful" : e.status === "failed" ? "Failed" : "Pending";
      return {
        ...e,
        planLabel: PLANS[e.plan]?.label || e.plan,
        paymentStatusLabel,
        accessStatus: e.accessStatus === "revoked" ? "revoked" : "active",
        revokedAt: e.revokedAt || null,
        daysSinceEnrollment: daysSinceEnrollment(e.createdAt),
        purchasePath: purchasePathForPlan(e.plan),
      };
    });
    res.json({ total: enrollments.length, enrollments });
  } catch (e) {
    console.error("[payment/admin-enrollments]", e?.message || e);
    res.status(500).json({ error: "Server error" });
  }
});

/* ── Admin: Activate or Revoke access for a single plan (and same-batch renewals) ── */
router.patch("/enrollments/:id/access", requireAdmin, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const nextStatus = String(req.body?.accessStatus || "").toLowerCase().trim();
    if (!["active", "revoked"].includes(nextStatus)) {
      return res.status(400).json({ error: "accessStatus must be 'active' or 'revoked'" });
    }

    const target = await Enrollment.findById(req.params.id).lean();
    if (!target) return res.status(404).json({ error: "Enrollment not found" });

    const now = new Date();
    const patch = {
      accessStatus: nextStatus,
      revokedAt: nextStatus === "revoked" ? now : null,
      accessUpdatedAt: now,
    };

    // Sync across any sibling renewals by THIS SAME student for THIS SAME canonical plan
    // so revoking a plan blocks access completely even after prior Buy Again renewals,
    // while keeping other distinct plans owned by the student completely untouched.
    const ownerOr = [];
    if (target.userId) ownerOr.push({ userId: target.userId });
    if (target.email) ownerOr.push({ email: String(target.email).toLowerCase().trim() });
    const p10 = String(target.phone10 || target.phone || "").replace(/\D/g, "").slice(-10);
    if (p10.length === 10) ownerOr.push({ phone10: p10 });
    if (target.studentId) ownerOr.push({ studentId: target.studentId });

    const basePlan = String(target.plan || "").replace(/-(6m|intl|call)$/, "");
    const siblingPlans = [...new Set([target.plan, basePlan, `${basePlan}-6m`, `${basePlan}-intl`, `${basePlan}-call`])].filter(Boolean);

    let updatedIds = [String(target._id)];
    if (target.status === "paid" && ownerOr.length > 0 && siblingPlans.length > 0) {
      const siblingFilter = {
        status: "paid",
        plan: { $in: siblingPlans },
        $or: ownerOr,
      };
      const siblings = await Enrollment.find(siblingFilter).select("_id").lean();
      updatedIds = [...new Set([...updatedIds, ...siblings.map((s) => String(s._id))])];
      await Enrollment.updateMany({ _id: { $in: updatedIds } }, { $set: patch });
    } else {
      await Enrollment.updateOne({ _id: target._id }, { $set: patch });
    }

    const enr = await Enrollment.findById(target._id).lean();

    emitAccessChange({
      enrollmentId: enr._id,
      plan: enr.plan,
      studentId: enr.studentId,
      email: enr.email,
      phone10: p10 || enr.phone10 || "",
      userId: enr.userId,
      accessStatus: nextStatus,
    });

    res.json({
      ok: true,
      updatedIds,
      enrollment: {
        ...enr,
        planLabel: PLANS[enr.plan]?.label || enr.plan,
        paymentStatusLabel: enr.status === "paid" ? "Successful" : enr.status === "failed" ? "Failed" : "Pending",
        accessStatus: enr.accessStatus === "revoked" ? "revoked" : "active",
        daysSinceEnrollment: daysSinceEnrollment(enr.createdAt),
        purchasePath: purchasePathForPlan(enr.plan),
      },
    });
  } catch (e) {
    console.error("[payment/enrollments/:id/access]", e?.message || e);
    res.status(500).json({ error: "Failed to update access status" });
  }
});

/* ── Real-time SSE stream for enrollment access updates ──────────── */
router.get("/access-events", async (req, res) => {
  try {
    const adminToken = String(req.query.adminToken || "").trim();
    if (adminToken) {
      const p = jwt.verify(adminToken, process.env.JWT_SECRET, { algorithms: ["HS256"] });
      if (p?.admin === true && !p?.challenge) {
        return subscribeAccessEvents(req, res, { role: "admin" });
      }
      return res.status(403).end();
    }

    const mentorToken = String(req.query.mentorToken || "").trim();
    if (mentorToken) {
      const p = jwt.verify(mentorToken, process.env.JWT_SECRET, { algorithms: ["HS256"] });
      if (p?.typ === "mentor" && p.id) {
        const m = await Mentor.findById(p.id).select("active tokenVersion students").lean();
        if (!m || !m.active || (m.tokenVersion || 0) !== (p.v || 0)) return res.status(401).end();
        const studentIds = new Set((m.students || []).map((s) => String(s).toUpperCase()));
        return subscribeAccessEvents(req, res, { role: "mentor", studentIds });
      }
      return res.status(403).end();
    }

    const studentToken = String(req.query.token || "").trim();
    if (studentToken) {
      const p = jwt.verify(studentToken, process.env.JWT_SECRET, { algorithms: ["HS256"] });
      if (p?.id && p.admin !== true && (p.typ === undefined || p.typ === "student")) {
        const u = await User.findById(p.id).select("email phone tokenVersion").lean();
        if (!u || (u.tokenVersion || 0) !== (p.v || 0)) return res.status(401).end();
        const phone10 = String(u.phone || "").replace(/\D/g, "").slice(-10);
        return subscribeAccessEvents(req, res, {
          role: "student",
          userId: String(u._id),
          email: String(u.email || "").toLowerCase(),
          phone10,
        });
      }
    }

    return res.status(401).end();
  } catch {
    return res.status(401).end();
  }
});

/* ── Admin: manually reconcile recent captured Razorpay payments ──── */
router.post("/sync-razorpay", requireAdmin, async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const sync = await syncMissingRazorpayPayments({ force: true, count: 50 });
    const items = await Enrollment.find({ status: "paid" }).sort({ createdAt: -1 }).lean();
    const enrollments = items.map((e) => ({ ...e, planLabel: PLANS[e.plan]?.label || e.plan }));
    res.json({ ok: true, ...sync, total: enrollments.length, enrollments });
  } catch (e) {
    console.error("[payment/sync-razorpay]", e?.message || e);
    res.status(500).json({ error: "Failed to sync Razorpay payments" });
  }
});

router.get("/enrollments/export.csv", requireAdmin, async (_req, res) => {
  try {
    const items = await Enrollment.find({ status: "paid" }).sort({ createdAt: -1 }).lean();
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = "Name,Email,Phone,Plan,Amount,Home State,Class,Target Exam,Payment ID,Order ID,Email Approved,Paid On\n";
    const rows = items.map((e) => [
      e.name, e.email, e.phone, PLANS[e.plan]?.label || e.plan, e.amount,
      e.homeState, e.currentClass, e.targetExam,
      e.razorpayPaymentId, e.razorpayOrderId, e.confirmationEmailSent ? "Yes" : "No", e.createdAt?.toISOString(),
    ].map(esc).join(",")).join("\n");
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", "attachment; filename=campuspoint-payments.csv");
    res.send(head + rows);
  } catch (e) {
    console.error("[payment/enrollments/export]", e?.message || e);
    res.status(500).json({ error: "Server error" });
  }
});

/* ── Admin: One-Click Email Approval Link (From Admin Inbox) ─────── */
router.get("/approve-email", async (req, res) => {
  const { id, token } = req.query;
  if (!id || !token) {
    return res.status(400).send(`
      <!DOCTYPE html><html><body style="font-family:Arial,sans-serif;text-align:center;padding:50px">
        <h2 style="color:#dc2626">Invalid Approval Link</h2>
        <p>Missing enrollment ID or approval token.</p>
      </body></html>
    `);
  }

  try {
    const enr = await Enrollment.findById(id);
    if (!enr || enr.approvalToken !== token) {
      return res.status(403).send(`
        <!DOCTYPE html><html><body style="font-family:Arial,sans-serif;text-align:center;padding:50px">
          <h2 style="color:#dc2626">Unauthorized / Invalid Token</h2>
          <p>This approval link is invalid or has expired.</p>
        </body></html>
      `);
    }

    if (enr.confirmationEmailSent) {
      return res.send(`
        <!DOCTYPE html><html><body style="font-family:Arial,sans-serif;text-align:center;padding:60px 20px;background:#f8fafc">
          <div style="max-width:500px;margin:0 auto;background:#fff;padding:36px;border-radius:16px;box-shadow:0 8px 30px rgba(0,0,0,0.06);border:1px solid #e2e8f0">
            <div style="font-size:36px;margin-bottom:12px">ℹ️</div>
            <h2 style="color:#0f172a;margin:0 0 10px">Already Approved</h2>
            <p style="color:#64748b;line-height:1.6">The payment confirmation email for <strong>${enr.name}</strong> (${enr.email}) was already dispatched.</p>
            <a href="https://campuspoint.in/admin" style="display:inline-block;margin-top:18px;padding:10px 22px;background:#0f172a;color:#fff;text-decoration:none;border-radius:8px;font-weight:700;font-size:14px">Open Admin Panel →</a>
          </div>
        </body></html>
      `);
    }

    // Mark as approved and sent
    enr.emailApproved = true;
    enr.confirmationEmailSent = true;
    await enr.save();

    // Dispatch the official receipt email to student and parent
    const planMeta = PLANS[enr.plan];
    const planLabel = planMeta?.label || enr.plan;
    if (enr.email) {
      await sendPaymentReceiptEmail({
        to: enr.email,
        name: enr.name,
        planLabel,
        amount: enr.amount,
        orderId: enr.razorpayOrderId,
        paymentId: enr.razorpayPaymentId,
        studentId: enr.studentId,
      }).catch((e) => console.error("[APPROVE EMAIL SEND TO STUDENT ERROR]", e?.message || e));
    }
    if (enr.parentEmail && enr.parentEmail !== enr.email) {
      await sendPaymentReceiptEmail({
        to: enr.parentEmail,
        name: enr.name,
        planLabel,
        amount: enr.amount,
        orderId: enr.razorpayOrderId,
        paymentId: enr.razorpayPaymentId,
        studentId: enr.studentId,
      }).catch((e) => console.error("[APPROVE EMAIL SEND TO PARENT ERROR]", e?.message || e));
    }

    return res.send(`
      <!DOCTYPE html><html><body style="font-family:Arial,sans-serif;text-align:center;padding:60px 20px;background:#f8fafc">
        <div style="max-width:520px;margin:0 auto;background:#fff;padding:40px;border-radius:18px;box-shadow:0 10px 40px rgba(0,0,0,0.08);border:1px solid #e2e8f0">
          <div style="width:60px;height:60px;background:#dcfce7;color:#16a34a;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:30px;font-weight:bold;margin-bottom:16px">✓</div>
          <h2 style="color:#0f172a;margin:0 0 10px">Confirmation Email Approved &amp; Sent!</h2>
          <p style="color:#64748b;line-height:1.6;font-size:15px;margin:0 0 20px">
            The official payment confirmation and enrollment welcome email has been sent to <strong>${enr.name}</strong> (<em>${enr.email}</em>)${enr.parentEmail ? ` and parent (<em>${enr.parentEmail}</em>)` : ""}.
          </p>
          <div style="background:#f1f5f9;border-radius:10px;padding:14px;font-size:13px;color:#334155;text-align:left;line-height:1.7;margin-bottom:24px">
            <div><strong>Plan:</strong> ${planLabel}</div>
            <div><strong>Amount:</strong> ₹${enr.amount}</div>
            <div><strong>Payment ID:</strong> ${enr.razorpayPaymentId}</div>
            ${enr.studentId ? `<div><strong>Student ID:</strong> ${enr.studentId}</div>` : ""}
          </div>
          <a href="https://campuspoint.in/admin" style="display:inline-block;padding:12px 26px;background:#FF5A36;color:#fff;text-decoration:none;border-radius:10px;font-weight:700;font-size:14px;box-shadow:0 4px 14px rgba(255,90,54,.3)">Open Admin Dashboard →</a>
        </div>
      </body></html>
    `);
  } catch (err) {
    console.error("[approve-email endpoint error]", err);
    res.status(500).send(`Server error: ${err.message}`);
  }
});

/* ── Admin: Manual Approval via Web Dashboard ────────────────────── */
router.post("/enrollments/:id/approve-email", requireAdmin, async (req, res) => {
  try {
    const enr = await Enrollment.findById(req.params.id);
    if (!enr) return res.status(404).json({ error: "Enrollment not found" });

    enr.emailApproved = true;
    enr.confirmationEmailSent = true;
    await enr.save();

    const planMeta = PLANS[enr.plan];
    const planLabel = planMeta?.label || enr.plan;
    if (enr.email) {
      await sendPaymentReceiptEmail({
        to: enr.email,
        name: enr.name,
        planLabel,
        amount: enr.amount,
        orderId: enr.razorpayOrderId,
        paymentId: enr.razorpayPaymentId,
        studentId: enr.studentId,
      }).catch((e) => console.error("[ADMIN MANUAL APPROVE EMAIL SEND ERROR]", e?.message || e));
    }
    if (enr.parentEmail && enr.parentEmail !== enr.email) {
      await sendPaymentReceiptEmail({
        to: enr.parentEmail,
        name: enr.name,
        planLabel,
        amount: enr.amount,
        orderId: enr.razorpayOrderId,
        paymentId: enr.razorpayPaymentId,
        studentId: enr.studentId,
      }).catch((e) => console.error("[ADMIN MANUAL APPROVE PARENT EMAIL ERROR]", e?.message || e));
    }

    res.json({ ok: true, message: `Confirmation email sent to ${enr.email}` });
  } catch (e) {
    console.error("[payment/enrollments/:id/approve-email]", e?.message || e);
    res.status(500).json({ error: "Server error" });
  }
});

/* ═══════════════ COUPON ENDPOINTS ═══════════════ */

/* ── Public: validate a coupon code ────────────────────────────────
   Body: { code, plan, region }
   Returns: { valid, discountAmount, message }                        */
router.post("/validate-coupon", async (req, res) => {
  try {
    const code = String(req.body.code || "").trim().toUpperCase();
    const plan = String(req.body.plan || "");
    const region = String(req.body.region || "indian");

    if (!code) return res.json({ valid: false, message: "Enter a coupon code." });

    const coupon = await Coupon.findOne({ code, isActive: true });
    if (!coupon) return res.json({ valid: false, message: "Invalid or expired coupon code." });

    // Check plan family match
    const family = planFamily(plan);
    if (!coupon.applicablePlans.includes(family)) {
      return res.json({ valid: false, message: "This coupon is not valid for this batch." });
    }

    // Check region match
    if (coupon.region !== "both" && coupon.region !== region) {
      return res.json({ valid: false, message: `This coupon is only for ${coupon.region} students.` });
    }

    // Check usage cap
    if (coupon.maxUses && coupon.usageCount >= coupon.maxUses) {
      return res.json({ valid: false, message: "This coupon has reached its usage limit." });
    }

    res.json({ valid: true, discountAmount: coupon.discountAmount, message: `₹${coupon.discountAmount} OFF applied!` });
  } catch (e) {
    console.error("[payment/validate-coupon]", e?.message || e);
    res.status(500).json({ valid: false, message: "Server error" });
  }
});

/* ── Admin: list all coupons ──────────────────────────────────────── */
router.get("/coupons", requireAdmin, async (_req, res) => {
  try {
    const coupons = await Coupon.find().sort({ createdAt: -1 }).lean();
    res.json({ coupons });
  } catch (e) {
    console.error("[payment/coupons]", e?.message || e);
    res.status(500).json({ error: "Server error" });
  }
});

/* ── Admin: create a coupon (requires admin key confirmation) ─────
   Body: { code, discountAmount, applicablePlans, region, maxUses, adminKey } */
router.post("/coupons", requireAdmin, async (req, res) => {
  try {
    const { code, discountAmount, applicablePlans, region, maxUses, adminKey } = req.body || {};

    // Require admin key for coupon creation as an extra safety gate.
    if (!verifyAdminKey(adminKey)) {
      return res.status(403).json({ error: "Invalid admin key. Coupon creation requires key confirmation." });
    }

    if (!code || !String(code).trim()) return res.status(400).json({ error: "Coupon code is required." });
    if (!discountAmount || Number(discountAmount) < 1) return res.status(400).json({ error: "Discount amount must be at least ₹1." });
    if (!Array.isArray(applicablePlans) || applicablePlans.length === 0) return res.status(400).json({ error: "Select at least one batch." });

    const existing = await Coupon.findOne({ code: String(code).trim().toUpperCase() });
    if (existing) return res.status(409).json({ error: "A coupon with this code already exists." });

    const coupon = await Coupon.create({
      code: String(code).trim().toUpperCase(),
      discountAmount: Number(discountAmount),
      applicablePlans,
      region: region || "both",
      maxUses: maxUses ? Number(maxUses) : null,
    });

    res.json({ ok: true, coupon });
  } catch (e) {
    console.error("[payment/coupons POST]", e?.message || e);
    res.status(500).json({ error: "Could not create coupon." });
  }
});

/* ── Admin: toggle active / edit a coupon ─────────────────────────── */
router.patch("/coupons/:id", requireAdmin, async (req, res) => {
  try {
    if (!verifyAdminKey(req.body.adminKey)) {
      return res.status(403).json({ error: "Invalid admin key. Action requires key confirmation." });
    }
    const update = {};
    if (req.body.isActive !== undefined) update.isActive = Boolean(req.body.isActive);
    if (req.body.discountAmount !== undefined) update.discountAmount = Number(req.body.discountAmount);
    if (req.body.maxUses !== undefined) update.maxUses = req.body.maxUses ? Number(req.body.maxUses) : null;
    if (req.body.region) update.region = req.body.region;
    if (Array.isArray(req.body.applicablePlans)) update.applicablePlans = req.body.applicablePlans;

    const coupon = await Coupon.findByIdAndUpdate(req.params.id, update, { new: true }).lean();
    if (!coupon) return res.status(404).json({ error: "Coupon not found." });
    res.json({ ok: true, coupon });
  } catch (e) {
    console.error("[payment/coupons PATCH]", e?.message || e);
    res.status(500).json({ error: "Could not update coupon." });
  }
});

/* ── Admin: delete a coupon ───────────────────────────────────────── */
router.delete("/coupons/:id", requireAdmin, async (req, res) => {
  try {
    if (!verifyAdminKey(req.body.adminKey)) {
      return res.status(403).json({ error: "Invalid admin key. Action requires key confirmation." });
    }
    const coupon = await Coupon.findByIdAndDelete(req.params.id);
    if (!coupon) return res.status(404).json({ error: "Coupon not found." });
    res.json({ ok: true });
  } catch (e) {
    console.error("[payment/coupons DELETE]", e?.message || e);
    res.status(500).json({ error: "Could not delete coupon." });
  }
});

export default router;
