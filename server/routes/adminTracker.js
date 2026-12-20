import express from "express";
import PaymentLedger from "../models/PaymentLedger.js";
import Enrollment from "../models/Enrollment.js";
import { requireAdmin } from "../middleware/admin.js";
import { syncMissingRazorpayPayments } from "./payment.js";

const router = express.Router();

// Protect all payment tracker routes with OTP-verified admin session token
router.use(requireAdmin);

const VALID_CATEGORIES = new Set(["Server", "Mentor", "Team Member", "Tools / API", "Marketing", "Other"]);
const VALID_STATUSES = new Set(["paid", "pending"]);

async function getOrCreateLedger() {
  let ledger = await PaymentLedger.findOne({ key: "main" });
  if (!ledger) {
    ledger = await PaymentLedger.create({ key: "main", manualPoolAmount: 0, members: [], expenses: [], scratchpad: "" });
  }
  return ledger;
}

async function getEnrollmentStats() {
  const [agg] = await Enrollment.aggregate([
    { $match: { status: "paid" } },
    { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
  ]);
  return {
    enrollmentRevenue: agg?.total || 0,
    enrollmentCount: agg?.count || 0,
  };
}

// ── GET /api/admin/tracker — Fetch full ledger + live revenue summary ────────
router.get("/", async (req, res) => {
  try {
    await syncMissingRazorpayPayments({ force: req.query.sync === "1", count: 40 }).catch(() => {});
    const [ledger, stats] = await Promise.all([getOrCreateLedger(), getEnrollmentStats()]);
    res.json({ ledger, ...stats });
  } catch (e) {
    console.error("[admin/tracker GET]", e.message);
    res.status(500).json({ error: "Could not load payment tracker" });
  }
});

// ── PATCH /api/admin/tracker/settings — Update manualPoolAmount or scratchpad ─
router.patch("/settings", async (req, res) => {
  try {
    const ledger = await getOrCreateLedger();
    if (req.body?.manualPoolAmount !== undefined) {
      const val = Number(req.body.manualPoolAmount);
      if (!Number.isFinite(val) || val < 0) {
        return res.status(400).json({ error: "Invalid extra pool amount" });
      }
      ledger.manualPoolAmount = Math.round(val * 100) / 100;
    }
    if (req.body?.scratchpad !== undefined) {
      ledger.scratchpad = String(req.body.scratchpad).slice(0, 30000);
    }
    await ledger.save();
    res.json({ ledger });
  } catch (e) {
    console.error("[admin/tracker/settings PATCH]", e.message);
    res.status(500).json({ error: "Could not save tracker settings" });
  }
});

// ── POST /api/admin/tracker/members — Add a member for distribution ──────────
router.post("/members", async (req, res) => {
  try {
    const name = String(req.body?.name || "").trim();
    if (!name) return res.status(400).json({ error: "Member name is required" });

    const role = String(req.body?.role || "Team Member").trim().slice(0, 60) || "Team Member";
    const sharePercent = Math.max(0, Math.min(100, Number(req.body?.sharePercent) || 0));
    const paidAmount = Math.max(0, Number(req.body?.paidAmount) || 0);
    const note = String(req.body?.note || "").trim().slice(0, 400);

    const ledger = await getOrCreateLedger();
    const payments = paidAmount > 0
      ? [{ amount: paidAmount, note: note || "Initial payment", date: new Date() }]
      : [];

    ledger.members.push({
      name: name.slice(0, 100),
      role,
      sharePercent,
      paidAmount,
      note,
      payments,
      updatedAt: new Date(),
    });
    await ledger.save();
    res.status(201).json({ ledger });
  } catch (e) {
    console.error("[admin/tracker/members POST]", e.message);
    res.status(500).json({ error: "Could not add member" });
  }
});

// ── PATCH /api/admin/tracker/members/:id — Update member or log payment ──────
router.patch("/members/:id", async (req, res) => {
  try {
    const ledger = await getOrCreateLedger();
    const member = ledger.members.id(req.params.id);
    if (!member) return res.status(404).json({ error: "Member not found" });

    if (req.body?.name !== undefined) {
      const n = String(req.body.name).trim();
      if (!n) return res.status(400).json({ error: "Member name cannot be empty" });
      member.name = n.slice(0, 100);
    }
    if (req.body?.role !== undefined) {
      member.role = String(req.body.role).trim().slice(0, 60) || "Team Member";
    }
    if (req.body?.sharePercent !== undefined) {
      const sp = Number(req.body.sharePercent);
      if (!Number.isFinite(sp) || sp < 0 || sp > 100) {
        return res.status(400).json({ error: "Share % must be between 0 and 100" });
      }
      member.sharePercent = sp;
    }
    if (req.body?.note !== undefined) {
      member.note = String(req.body.note).trim().slice(0, 400);
    }

    if (req.body?.addPayment !== undefined && req.body.addPayment !== "") {
      const delta = Number(req.body.addPayment);
      if (!Number.isFinite(delta) || delta === 0) {
        return res.status(400).json({ error: "Enter a non-zero payment adjustment" });
      }
      const nextPaid = Math.max(0, Math.round((member.paidAmount + delta) * 100) / 100);
      member.paidAmount = nextPaid;
      member.payments.unshift({
        amount: delta,
        note: String(req.body?.paymentNote || "Payment update").trim().slice(0, 200),
        date: new Date(),
      });
    } else if (req.body?.paidAmount !== undefined) {
      const val = Number(req.body.paidAmount);
      if (!Number.isFinite(val) || val < 0) {
        return res.status(400).json({ error: "Paid amount must be 0 or greater" });
      }
      const diff = Math.round((val - member.paidAmount) * 100) / 100;
      member.paidAmount = Math.round(val * 100) / 100;
      if (diff !== 0) {
        member.payments.unshift({
          amount: diff,
          note: String(req.body?.paymentNote || "Manual balance edit").trim().slice(0, 200),
          date: new Date(),
        });
      }
    }

    member.updatedAt = new Date();
    await ledger.save();
    res.json({ ledger });
  } catch (e) {
    console.error("[admin/tracker/members PATCH]", e.message);
    res.status(500).json({ error: "Could not update member" });
  }
});

// ── POST /api/admin/tracker/members/distribute — Bulk split across members ───
router.post("/members/distribute", async (req, res) => {
  try {
    const mode = req.body?.mode === "percent" ? "percent" : "equal";
    const totalAmount = Number(req.body?.totalAmount);
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      return res.status(400).json({ error: "Enter a positive amount to distribute" });
    }
    const note = String(req.body?.note || (mode === "percent" ? "Share % distribution" : "Equal distribution")).trim().slice(0, 200);
    const selectedIds = Array.isArray(req.body?.memberIds) && req.body.memberIds.length > 0
      ? new Set(req.body.memberIds.map(String))
      : null;

    const ledger = await getOrCreateLedger();
    const targets = ledger.members.filter((m) => !selectedIds || selectedIds.has(String(m._id)));
    if (targets.length === 0) {
      return res.status(400).json({ error: "Add at least one member first" });
    }

    const now = new Date();
    if (mode === "equal") {
      const each = Math.round((totalAmount / targets.length) * 100) / 100;
      let allocated = 0;
      targets.forEach((m, idx) => {
        const amt = idx === targets.length - 1
          ? Math.round((totalAmount - allocated) * 100) / 100
          : each;
        allocated += amt;
        m.paidAmount = Math.round((m.paidAmount + amt) * 100) / 100;
        m.payments.unshift({ amount: amt, note, date: now });
        m.updatedAt = now;
      });
    } else {
      const totalShare = targets.reduce((sum, m) => sum + (Number(m.sharePercent) || 0), 0);
      if (totalShare <= 0) {
        return res.status(400).json({ error: "Set share % greater than 0 on members first" });
      }
      let allocated = 0;
      targets.forEach((m, idx) => {
        const ratio = (Number(m.sharePercent) || 0) / totalShare;
        if (ratio <= 0) return;
        const amt = idx === targets.length - 1
          ? Math.round((totalAmount - allocated) * 100) / 100
          : Math.round(totalAmount * ratio * 100) / 100;
        allocated += amt;
        m.paidAmount = Math.round((m.paidAmount + amt) * 100) / 100;
        m.payments.unshift({ amount: amt, note, date: now });
        m.updatedAt = now;
      });
    }

    await ledger.save();
    res.json({ ledger });
  } catch (e) {
    console.error("[admin/tracker/members/distribute POST]", e.message);
    res.status(500).json({ error: "Could not distribute amount" });
  }
});

// ── DELETE /api/admin/tracker/members/:id — Remove member ────────────────────
router.delete("/members/:id", async (req, res) => {
  try {
    const ledger = await PaymentLedger.findOneAndUpdate(
      { key: "main" },
      { $pull: { members: { _id: req.params.id } } },
      { new: true }
    );
    if (!ledger) return res.status(404).json({ error: "Ledger not found" });
    res.json({ ledger });
  } catch (e) {
    console.error("[admin/tracker/members DELETE]", e.message);
    res.status(500).json({ error: "Could not remove member" });
  }
});

// ── POST /api/admin/tracker/expenses — Log an expense (server, mentor, team) ─
router.post("/expenses", async (req, res) => {
  try {
    const title = String(req.body?.title || "").trim();
    const amount = Number(req.body?.amount);
    if (!title) return res.status(400).json({ error: "Expense description is required" });
    if (!Number.isFinite(amount) || amount < 0) return res.status(400).json({ error: "Enter a valid amount" });

    const rawCat = String(req.body?.category || "Other").trim();
    const category = VALID_CATEGORIES.has(rawCat) ? rawCat : "Other";
    const rawStatus = String(req.body?.status || "paid").toLowerCase();
    const status = VALID_STATUSES.has(rawStatus) ? rawStatus : "paid";
    const memberName = String(req.body?.memberName || "").trim().slice(0, 100);
    const note = String(req.body?.note || "").trim().slice(0, 400);
    const date = req.body?.date ? new Date(req.body.date) : new Date();

    const ledger = await getOrCreateLedger();
    ledger.expenses.unshift({
      title: title.slice(0, 160),
      category,
      memberName,
      amount: Math.round(amount * 100) / 100,
      status,
      date: Number.isNaN(date.getTime()) ? new Date() : date,
      note,
      updatedAt: new Date(),
    });
    await ledger.save();
    res.status(201).json({ ledger });
  } catch (e) {
    console.error("[admin/tracker/expenses POST]", e.message);
    res.status(500).json({ error: "Could not log expense" });
  }
});

// ── PATCH /api/admin/tracker/expenses/:id — Update expense row ───────────────
router.patch("/expenses/:id", async (req, res) => {
  try {
    const ledger = await getOrCreateLedger();
    const expense = ledger.expenses.id(req.params.id);
    if (!expense) return res.status(404).json({ error: "Expense entry not found" });

    if (req.body?.title !== undefined) {
      const t = String(req.body.title).trim();
      if (!t) return res.status(400).json({ error: "Description cannot be empty" });
      expense.title = t.slice(0, 160);
    }
    if (req.body?.category !== undefined) {
      const rawCat = String(req.body.category).trim();
      expense.category = VALID_CATEGORIES.has(rawCat) ? rawCat : "Other";
    }
    if (req.body?.memberName !== undefined) {
      expense.memberName = String(req.body.memberName).trim().slice(0, 100);
    }
    if (req.body?.amount !== undefined) {
      const amt = Number(req.body.amount);
      if (!Number.isFinite(amt) || amt < 0) return res.status(400).json({ error: "Invalid amount" });
      expense.amount = Math.round(amt * 100) / 100;
    }
    if (req.body?.status !== undefined) {
      const st = String(req.body.status).toLowerCase();
      if (VALID_STATUSES.has(st)) expense.status = st;
    }
    if (req.body?.date !== undefined) {
      const d = new Date(req.body.date);
      if (!Number.isNaN(d.getTime())) expense.date = d;
    }
    if (req.body?.note !== undefined) {
      expense.note = String(req.body.note).trim().slice(0, 400);
    }
    expense.updatedAt = new Date();

    await ledger.save();
    res.json({ ledger });
  } catch (e) {
    console.error("[admin/tracker/expenses PATCH]", e.message);
    res.status(500).json({ error: "Could not update expense" });
  }
});

// ── DELETE /api/admin/tracker/expenses/:id — Delete expense row ──────────────
router.delete("/expenses/:id", async (req, res) => {
  try {
    const ledger = await PaymentLedger.findOneAndUpdate(
      { key: "main" },
      { $pull: { expenses: { _id: req.params.id } } },
      { new: true }
    );
    if (!ledger) return res.status(404).json({ error: "Ledger not found" });
    res.json({ ledger });
  } catch (e) {
    console.error("[admin/tracker/expenses DELETE]", e.message);
    res.status(500).json({ error: "Could not delete expense" });
  }
});

export default router;
