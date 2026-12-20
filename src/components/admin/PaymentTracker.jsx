import { useState, useEffect, useCallback, useMemo } from "react";
import {
  NotebookPen, Wallet, Server, IndianRupee, Plus, Trash2, Edit3, Check, X,
  RefreshCw, Download, Copy, CheckCircle2, Clock,
  Search, AlertCircle,
} from "lucide-react";
import { API_BASE } from "../../auth/api.js";

const ORANGE = "#FF693D";

const EXPENSE_CATEGORIES = [
  { id: "Server",      label: "Server",      bg: "#eff6ff", color: "#1d4ed8", border: "#bfdbfe" },
  { id: "Mentor",      label: "Mentor",      bg: "#f5f3ff", color: "#6d28d9", border: "#ddd6fe" },
  { id: "Team Member", label: "Team Member", bg: "#fff7ed", color: "#c2410c", border: "#fed7aa" },
  { id: "Tools / API", label: "Tools / API", bg: "#ecfeff", color: "#0e7490", border: "#a5f3fc" },
  { id: "Marketing",   label: "Marketing",   bg: "#fdf2f8", color: "#be185d", border: "#fbcfe8" },
  { id: "Other",       label: "Other",       bg: "#f8fafc", color: "#475569", border: "#cbd5e1" },
];

const fmtINR = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const fmtDateShort = (iso) => {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};
const toInputDate = (iso) => {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
};
const catStyle = (id) => EXPENSE_CATEGORIES.find((c) => c.id === id) || EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];

export default function PaymentTracker({ adminToken }) {
  const token = adminToken || sessionStorage.getItem("edureach:adminToken") || "";

  const [ledger, setLedger] = useState({
    manualPoolAmount: 0,
    expenses: [],
  });
  const [enrollmentRevenue, setEnrollmentRevenue] = useState(0);
  const [enrollmentCount, setEnrollmentCount] = useState(0);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [toast, setToast] = useState("");
  const [copied, setCopied] = useState(false);

  // Extra pool inline editor
  const [editingPool, setEditingPool] = useState(false);
  const [poolDraft, setPoolDraft] = useState("0");

  // Add expense form
  const [eCategory, setECategory] = useState("Server");
  const [eTitle, setETitle] = useState("");
  const [eMember, setEMember] = useState("");
  const [eAmount, setEAmount] = useState("");
  const [eStatus, setEStatus] = useState("paid");
  const [eDate, setEDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [eNote, setENote] = useState("");

  // Expense filters + inline editing
  const [catFilter, setCatFilter] = useState("All");
  const [expSearch, setExpSearch] = useState("");
  const [editExpId, setEditExpId] = useState(null);
  const [editExpForm, setEditExpForm] = useState({});

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? "" : prev)), 2600);
  };

  const apiCall = useCallback(async (path, opts = {}) => {
    const res = await fetch(`${API_BASE}/api/admin/tracker${path}`, {
      ...opts,
      headers: {
        "Content-Type": "application/json",
        "x-admin-token": token,
        ...(opts.headers || {}),
      },
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }, [token]);

  const loadLedger = useCallback(async (forceSync = false) => {
    const sync = forceSync === true;
    setLoading(true);
    setErr("");
    try {
      const data = await apiCall(sync ? "/?sync=1" : "/");
      if (data.ledger) {
        setLedger(data.ledger);
        setPoolDraft(String(data.ledger.manualPoolAmount || 0));
      }
      setEnrollmentRevenue(data.enrollmentRevenue || 0);
      setEnrollmentCount(data.enrollmentCount || 0);
      if (sync) showToast("Synced latest Razorpay payments");
    } catch (e) {
      setErr(e.message || "Failed to load payment tracker");
    } finally {
      setLoading(false);
    }
  }, [apiCall]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  // Derived financial metrics
  const totals = useMemo(() => {
    const expenses = ledger.expenses || [];
    const extraPool = Number(ledger.manualPoolAmount) || 0;
    const totalInflow = enrollmentRevenue + extraPool;

    const totalExpensesAll = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const totalExpensesPaid = expenses.filter((e) => e.status !== "pending").reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const pendingItems = expenses.filter((e) => e.status === "pending");
    const totalExpensesPending = pendingItems.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const pendingCount = pendingItems.length;
    const remaining = totalInflow - totalExpensesAll;

    const byCategory = {};
    EXPENSE_CATEGORIES.forEach((c) => { byCategory[c.id] = 0; });
    expenses.forEach((e) => {
      const k = byCategory[e.category] !== undefined ? e.category : "Other";
      byCategory[k] += Number(e.amount) || 0;
    });

    const knownNames = [...new Set(expenses.map((e) => (e.memberName || "").trim()).filter(Boolean))];

    return {
      extraPool,
      totalInflow,
      totalExpensesAll,
      totalExpensesPaid,
      totalExpensesPending,
      pendingCount,
      remaining,
      byCategory,
      knownNames,
    };
  }, [ledger, enrollmentRevenue]);

  const filteredExpenses = useMemo(() => {
    const q = expSearch.trim().toLowerCase();
    return (ledger.expenses || []).filter((e) => {
      if (catFilter !== "All" && e.category !== catFilter) return false;
      if (!q) return true;
      return (
        (e.title || "").toLowerCase().includes(q) ||
        (e.memberName || "").toLowerCase().includes(q) ||
        (e.category || "").toLowerCase().includes(q) ||
        (e.note || "").toLowerCase().includes(q)
      );
    });
  }, [ledger.expenses, catFilter, expSearch]);

  // ── Extra Pool Update ────────────────────────────────────────────
  const saveExtraPool = async () => {
    const val = Math.max(0, Number(poolDraft) || 0);
    setSaving(true); setErr("");
    try {
      const data = await apiCall("/settings", {
        method: "PATCH",
        body: JSON.stringify({ manualPoolAmount: val }),
      });
      setLedger(data.ledger);
      setEditingPool(false);
      showToast("Extra pool updated");
    } catch (e) { setErr(e.message); } finally { setSaving(false); }
  };

  // ── Expense Handlers ─────────────────────────────────────────────
  const handleAddExpense = async (ev) => {
    ev.preventDefault();
    if (!eTitle.trim()) { setErr("Enter what you spent on (e.g., Render Server, Mentor payout)"); return; }
    if (eAmount === "" || Number(eAmount) < 0 || Number.isNaN(Number(eAmount))) {
      setErr("Enter a valid amount");
      return;
    }
    setSaving(true); setErr("");
    try {
      const data = await apiCall("/expenses", {
        method: "POST",
        body: JSON.stringify({
          category: eCategory,
          title: eTitle.trim(),
          memberName: eMember.trim(),
          amount: Number(eAmount),
          status: eStatus,
          date: eDate,
          note: eNote.trim(),
        }),
      });
      setLedger(data.ledger);
      setETitle(""); setEMember(""); setEAmount(""); setENote("");
      showToast(`Logged ${fmtINR(eAmount)} under ${eCategory}`);
    } catch (e) { setErr(e.message); } finally { setSaving(false); }
  };

  const handleToggleExpStatus = async (exp) => {
    const nextStatus = exp.status === "pending" ? "paid" : "pending";
    setSaving(true); setErr("");
    try {
      const data = await apiCall(`/expenses/${exp._id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      setLedger(data.ledger);
    } catch (e) { setErr(e.message); } finally { setSaving(false); }
  };

  const handleSaveExpEdit = async (id) => {
    setSaving(true); setErr("");
    try {
      const data = await apiCall(`/expenses/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          category: editExpForm.category,
          title: editExpForm.title,
          memberName: editExpForm.memberName,
          amount: Number(editExpForm.amount) || 0,
          status: editExpForm.status,
          date: editExpForm.date,
          note: editExpForm.note,
        }),
      });
      setLedger(data.ledger);
      setEditExpId(null);
      showToast("Expense updated");
    } catch (e) { setErr(e.message); } finally { setSaving(false); }
  };

  const handleDeleteExp = async (id, title) => {
    if (!window.confirm(`Delete expense "${title}"?`)) return;
    setSaving(true); setErr("");
    try {
      const data = await apiCall(`/expenses/${id}`, { method: "DELETE" });
      setLedger(data.ledger);
      showToast("Expense deleted");
    } catch (e) { setErr(e.message); } finally { setSaving(false); }
  };

  // ── Export & Copy Summary ────────────────────────────────────────
  const copySummary = async () => {
    const lines = [
      `📒 CAMPUSPOINT PAYMENT TRACKER (${new Date().toLocaleDateString("en-IN")})`,
      `────────────────────────`,
      `• Total Inflow: ${fmtINR(totals.totalInflow)} (Site: ${fmtINR(enrollmentRevenue)}${totals.extraPool > 0 ? `, Extra: ${fmtINR(totals.extraPool)}` : ""})`,
      `• Total Spent: ${fmtINR(totals.totalExpensesAll)} (Paid: ${fmtINR(totals.totalExpensesPaid)}, Pending: ${fmtINR(totals.totalExpensesPending)})`,
      `• Remaining Balance: ${fmtINR(totals.remaining)}`,
      ``,
      `🧾 CATEGORY BREAKDOWN:`,
      ...EXPENSE_CATEGORIES.filter((c) => totals.byCategory[c.id] > 0).map(
        (c) => `  - ${c.label}: ${fmtINR(totals.byCategory[c.id])}`
      ),
      ...(ledger.expenses || []).slice(0, 20).map((e) =>
        `  • [${e.category}] ${e.title}${e.memberName ? ` (${e.memberName})` : ""}: ${fmtINR(e.amount)} (${(e.status || "paid").toUpperCase()})`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setErr("Could not access clipboard");
    }
  };

  const exportCsv = () => {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["CATEGORY", "DESCRIPTION", "MEMBER / PAID TO", "AMOUNT (INR)", "STATUS", "DATE", "NOTE"],
      ...(ledger.expenses || []).map((e) => [
        e.category,
        e.title,
        e.memberName || "-",
        e.amount || 0,
        e.status || "paid",
        fmtDateShort(e.date),
        e.note || "",
      ]),
    ];
    const csv = rows.map((r) => r.map(esc).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `CampusPoint-Payment-Tracker-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div style={{ padding: "60px 20px", textAlign: "center", color: "#64748b" }}>
        <RefreshCw size={22} color={ORANGE} style={{ animation: "admSpin 1s linear infinite", margin: "0 auto 10px" }} />
        <div style={{ fontSize: 13, fontWeight: 600 }}>Loading Payment Tracker Notepad…</div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Datalist for quick member name suggestions in expense recipient input */}
      <datalist id="pt-member-names">
        {totals.knownNames.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      {/* Top Action Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: 16,
          padding: "14px 18px",
          boxShadow: "0 1px 4px rgba(15,23,42,0.03)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: "linear-gradient(135deg, rgba(255,105,61,0.14), rgba(255,105,61,0.05))",
              border: "1px solid rgba(255,105,61,0.25)",
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
            }}
          >
            <NotebookPen size={19} color={ORANGE} />
          </div>
          <div>
            <div style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, fontSize: 15, color: "#0f172a" }}>
              Expenses &amp; Payouts Tracker
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
              Log and update payments for server bills, mentors, team members &amp; other expenses
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>

          <button
            type="button"
            onClick={copySummary}
            style={{
              height: 34, padding: "0 12px", borderRadius: 9, border: "1px solid #e2e8f0",
              background: copied ? "#f0fdf4" : "#ffffff", color: copied ? "#15803d" : "#334155",
              fontSize: 11.5, fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6,
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={13} />}
            <span>{copied ? "Copied Summary!" : "Copy Summary"}</span>
          </button>

          <button
            type="button"
            onClick={exportCsv}
            style={{
              height: 34, padding: "0 12px", borderRadius: 9, border: "1px solid #e2e8f0",
              background: "#ffffff", color: "#334155", fontSize: 11.5, fontWeight: 700,
              cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6,
            }}
          >
            <Download size={13} />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => loadLedger(true)}
            title="Sync Razorpay & Refresh"
            style={{
              width: 34, height: 34, borderRadius: 9, border: "1px solid #e2e8f0",
              background: "#ffffff", color: "#475569", display: "grid", placeItems: "center", cursor: "pointer",
            }}
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* Status / Toast / Error */}
      {err && (
        <div style={{
          background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b",
          borderRadius: 12, padding: "10px 14px", fontSize: 12.5, fontWeight: 600,
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10,
        }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <AlertCircle size={15} color="#dc2626" /> {err}
          </span>
          <button type="button" onClick={() => setErr("")} style={{ background: "none", border: "none", cursor: "pointer", color: "#991b1b" }}>
            <X size={15} />
          </button>
        </div>
      )}
      {toast && (
        <div style={{
          background: "#f0fdf4", border: "1px solid #bbf7d0", color: "#166534",
          borderRadius: 12, padding: "9px 14px", fontSize: 12, fontWeight: 700,
          display: "inline-flex", alignItems: "center", gap: 8, alignSelf: "flex-start",
        }}>
          <CheckCircle2 size={15} color="#16a34a" /> {toast}
        </div>
      )}

      {/* ── 4 Financial Summary Cards ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 12 }}>
        {/* Card 1: Total Inflow */}
        <div style={{ background: "#ffffff", borderRadius: 14, padding: "14px 16px", border: "1px solid #e2e8f0", boxShadow: "0 1px 4px rgba(15,23,42,0.02)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.4 }}>
              Total Inflow
            </span>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: "#0284c7", background: "#e0f2fe", padding: "2px 7px", borderRadius: 20 }}>
              {enrollmentCount} Paid
            </span>
          </div>
          <div style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, fontSize: 21, color: "#0f172a", fontVariantNumeric: "tabular-nums" }}>
            {fmtINR(totals.totalInflow)}
          </div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 6, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span>Site: {fmtINR(enrollmentRevenue)}</span>
            <span>·</span>
            {editingPool ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <input
                  type="number"
                  min="0"
                  value={poolDraft}
                  onChange={(e) => setPoolDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") saveExtraPool(); }}
                  style={{ width: 72, height: 22, padding: "0 5px", fontSize: 11, borderRadius: 5, border: "1px solid #cbd5e1" }}
                  autoFocus
                />
                <button type="button" onClick={saveExtraPool} disabled={saving} style={{ border: "none", background: "#16a34a", color: "#fff", borderRadius: 4, padding: "2px 6px", fontSize: 10, fontWeight: 700, cursor: "pointer" }}>
                  Save
                </button>
                <button type="button" onClick={() => setEditingPool(false)} style={{ border: "none", background: "#e2e8f0", color: "#475569", borderRadius: 4, padding: "2px 5px", fontSize: 10, cursor: "pointer" }}>
                  ×
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => { setPoolDraft(String(totals.extraPool)); setEditingPool(true); }}
                style={{ background: "none", border: "none", padding: 0, color: ORANGE, fontSize: 11, fontWeight: 700, cursor: "pointer", textDecoration: "underline" }}
              >
                +Extra: {fmtINR(totals.extraPool)}
              </button>
            )}
          </div>
        </div>

        {/* Card 2: Total Spent (Paid + Pending) */}
        <div style={{ background: "#ffffff", borderRadius: 14, padding: "14px 16px", border: "1px solid #e2e8f0", boxShadow: "0 1px 4px rgba(15,23,42,0.02)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.4 }}>
              Total Spent (Paid + Pending)
            </span>
            <Server size={14} color="#6366f1" />
          </div>
          <div style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, fontSize: 21, color: "#0f172a", fontVariantNumeric: "tabular-nums" }}>
            {fmtINR(totals.totalExpensesAll)}
          </div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 6 }}>
            Paid: <strong style={{ color: "#15803d" }}>{fmtINR(totals.totalExpensesPaid)}</strong>
            {" · "}Pending: <strong style={{ color: "#d97706" }}>{fmtINR(totals.totalExpensesPending)}</strong>
          </div>
        </div>

        {/* Card 3: Pending Payouts */}
        <div
          style={{
            background: totals.totalExpensesPending > 0 ? "#fffbeb" : "#ffffff",
            borderRadius: 14,
            padding: "14px 16px",
            border: totals.totalExpensesPending > 0 ? "1px solid #fde68a" : "1px solid #e2e8f0",
            boxShadow: "0 1px 4px rgba(15,23,42,0.02)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: totals.totalExpensesPending > 0 ? "#92400e" : "#64748b", textTransform: "uppercase", letterSpacing: 0.4 }}>
              Pending Payouts
            </span>
            <Clock size={14} color={totals.totalExpensesPending > 0 ? "#d97706" : "#64748b"} />
          </div>
          <div style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, fontSize: 21, color: totals.totalExpensesPending > 0 ? "#b45309" : "#0f172a", fontVariantNumeric: "tabular-nums" }}>
            {fmtINR(totals.totalExpensesPending)}
          </div>
          <div style={{ fontSize: 11, color: totals.totalExpensesPending > 0 ? "#92400e" : "#64748b", marginTop: 6 }}>
            {totals.pendingCount > 0 ? `${totals.pendingCount} pending entr${totals.pendingCount === 1 ? "y" : "ies"}` : "All payouts settled"}
          </div>
        </div>

        {/* Card 4: Remaining Balance (Inflow - Spent) */}
        <div
          style={{
            background: totals.remaining >= 0 ? "#f0fdf4" : "#fef2f2",
            borderRadius: 14,
            padding: "14px 16px",
            border: totals.remaining >= 0 ? "1px solid #bbf7d0" : "1px solid #fecaca",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: totals.remaining >= 0 ? "#166534" : "#991b1b", textTransform: "uppercase", letterSpacing: 0.4 }}>
              Remaining Balance
            </span>
            <IndianRupee size={14} color={totals.remaining >= 0 ? "#16a34a" : "#dc2626"} />
          </div>
          <div style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, fontSize: 21, color: totals.remaining >= 0 ? "#15803d" : "#dc2626", fontVariantNumeric: "tabular-nums" }}>
            {fmtINR(totals.remaining)}
          </div>
          <div style={{ fontSize: 11, color: totals.remaining >= 0 ? "#166534" : "#991b1b", marginTop: 6 }}>
            {totals.remaining >= 0 ? "Inflow − Spent" : "Expenses exceed inflow"}
          </div>
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════
          EXPENSES & PAYOUTS LOG (Server, Mentor, Team Member, Other)
         ════════════════════════════════════════════════════════════════ */}
      <div
        style={{
          background: "#ffffff",
          borderRadius: 16,
          border: "1px solid #e2e8f0",
          boxShadow: "0 2px 10px rgba(15,23,42,0.03)",
          overflow: "hidden",
        }}
      >
          {/* Header + Category Filter Pills */}
          <div style={{ padding: "14px 18px", borderBottom: "1px solid #f1f5f9", display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Wallet size={16} color="#6366f1" />
                <span style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, fontSize: 13.5, color: "#0f172a" }}>
                  Expenses &amp; Payouts Log
                </span>
                <span style={{ background: "#f1f5f9", color: "#475569", borderRadius: 20, padding: "2px 8px", fontSize: 10.5, fontWeight: 700 }}>
                  {filteredExpenses.length} entries
                </span>
              </div>

              <div style={{ position: "relative" }}>
                <Search size={13} color="#94a3b8" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
                <input
                  placeholder="Search server, mentor, member, note…"
                  value={expSearch}
                  onChange={(e) => setExpSearch(e.target.value)}
                  style={{ height: 32, paddingLeft: 30, paddingRight: 10, borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 11.5, outline: "none", minWidth: 230 }}
                />
              </div>
            </div>

            {/* Category Breakdown Pills */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setCatFilter("All")}
                style={{
                  padding: "4px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700, cursor: "pointer",
                  border: catFilter === "All" ? "1.5px solid #0f172a" : "1px solid #e2e8f0",
                  background: catFilter === "All" ? "#0f172a" : "#f8fafc",
                  color: catFilter === "All" ? "#ffffff" : "#475569",
                }}
              >
                All ({fmtINR(totals.totalExpensesAll)})
              </button>
              {EXPENSE_CATEGORIES.map((c) => {
                const active = catFilter === c.id;
                const amt = totals.byCategory[c.id] || 0;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCatFilter(active ? "All" : c.id)}
                    style={{
                      padding: "4px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700, cursor: "pointer",
                      border: `1px solid ${active ? c.color : c.border}`,
                      background: active ? c.color : c.bg,
                      color: active ? "#ffffff" : c.color,
                    }}
                  >
                    {c.label}: {fmtINR(amt)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Add Expense Inline Row */}
          <form
            onSubmit={handleAddExpense}
            style={{
              padding: "12px 18px",
              background: "#f8fafc",
              borderBottom: "1px solid #e2e8f0",
              display: "grid",
              gridTemplateColumns: "122px minmax(150px, 1.4fr) minmax(120px, 1fr) 95px 96px 124px minmax(120px, 1.1fr) auto",
              gap: 8,
              alignItems: "center",
            }}
            className="pt-exp-grid"
          >
            <select
              className="pt-select-clean"
              value={eCategory}
              onChange={(e) => setECategory(e.target.value)}
              style={{ height: 34, padding: "0 10px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", fontSize: 12, fontWeight: 600 }}
            >
              {EXPENSE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <input
              placeholder="Spent on (e.g. Render Server, Mentor fee)"
              value={eTitle}
              onChange={(e) => setETitle(e.target.value)}
              style={{ height: 34, padding: "0 10px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", fontSize: 12 }}
            />
            <input
              className="pt-datalist-clean"
              list="pt-member-names"
              placeholder="Member / Person"
              value={eMember}
              onChange={(e) => setEMember(e.target.value)}
              style={{ height: 34, padding: "0 10px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", fontSize: 12 }}
            />
            <input
              type="number"
              min="0"
              placeholder="Amount ₹"
              value={eAmount}
              onChange={(e) => setEAmount(e.target.value)}
              style={{ height: 34, padding: "0 9px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", fontSize: 12 }}
            />
            <select
              className="pt-select-clean"
              value={eStatus}
              onChange={(e) => setEStatus(e.target.value)}
              style={{ height: 34, padding: "0 10px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", fontSize: 12 }}
            >
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
            </select>
            <input
              type="date"
              value={eDate}
              onChange={(e) => setEDate(e.target.value)}
              style={{ height: 34, padding: "0 8px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", fontSize: 11.5 }}
            />
            <input
              placeholder="Note"
              value={eNote}
              onChange={(e) => setENote(e.target.value)}
              style={{ height: 34, padding: "0 10px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", fontSize: 12 }}
            />
            <button
              type="submit"
              disabled={saving || !eTitle.trim() || eAmount === ""}
              style={{
                height: 34, padding: "0 14px", borderRadius: 8, border: "none",
                background: "#0f172a", color: "#fff", fontWeight: 700, fontSize: 12,
                cursor: saving || !eTitle.trim() || eAmount === "" ? "not-allowed" : "pointer",
                opacity: !eTitle.trim() || eAmount === "" ? 0.55 : 1,
                display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap",
              }}
            >
              <Plus size={14} /> Log Spend
            </button>
          </form>

          {/* Expense Table */}
          {filteredExpenses.length === 0 ? (
            <div style={{ padding: "32px 20px", textAlign: "center", color: "#94a3b8", fontSize: 12.5 }}>
              {expSearch || catFilter !== "All" ? "No expenses match this filter." : "No expenses logged yet. Record server hosting, mentor payouts, or team spend above."}
            </div>
          ) : (
            <div className="cp-custom-scroll" style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", minWidth: 820, borderCollapse: "collapse", fontSize: 12 }}>
                <thead>
                  <tr style={{ background: "#f8fafc", borderBottom: "1.5px solid #e2e8f0" }}>
                    {["Category", "Description", "Member / Paid To", "Amount", "Status", "Date", "Note", "Actions"].map((h) => (
                      <th key={h} style={{ padding: "9px 14px", textAlign: "left", fontSize: 10, fontWeight: 800, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredExpenses.map((e) => {
                    const cs = catStyle(e.category);
                    const isEd = editExpId === e._id;
                    if (isEd) {
                      return (
                        <tr key={e._id} style={{ background: "#fff7ed", borderBottom: "1px solid #fed7aa" }}>
                          <td style={{ padding: "8px 10px" }}>
                            <select className="pt-select-clean" value={editExpForm.category} onChange={(ev) => setEditExpForm((f) => ({ ...f, category: ev.target.value }))} style={{ height: 30, padding: "0 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11.5 }}>
                              {EXPENSE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                            </select>
                          </td>
                          <td style={{ padding: "8px 10px" }}>
                            <input value={editExpForm.title} onChange={(ev) => setEditExpForm((f) => ({ ...f, title: ev.target.value }))} style={{ height: 30, width: "100%", padding: "0 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11.5 }} />
                          </td>
                          <td style={{ padding: "8px 10px" }}>
                            <input className="pt-datalist-clean" list="pt-member-names" value={editExpForm.memberName} onChange={(ev) => setEditExpForm((f) => ({ ...f, memberName: ev.target.value }))} style={{ height: 30, width: "100%", padding: "0 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11.5 }} />
                          </td>
                          <td style={{ padding: "8px 10px" }}>
                            <input type="number" min="0" value={editExpForm.amount} onChange={(ev) => setEditExpForm((f) => ({ ...f, amount: ev.target.value }))} style={{ height: 30, width: 90, padding: "0 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11.5 }} />
                          </td>
                          <td style={{ padding: "8px 10px" }}>
                            <select className="pt-select-clean" value={editExpForm.status} onChange={(ev) => setEditExpForm((f) => ({ ...f, status: ev.target.value }))} style={{ height: 30, padding: "0 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11.5 }}>
                              <option value="paid">Paid</option>
                              <option value="pending">Pending</option>
                            </select>
                          </td>
                          <td style={{ padding: "8px 10px" }}>
                            <input type="date" value={editExpForm.date} onChange={(ev) => setEditExpForm((f) => ({ ...f, date: ev.target.value }))} style={{ height: 30, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11 }} />
                          </td>
                          <td style={{ padding: "8px 10px" }}>
                            <input value={editExpForm.note} onChange={(ev) => setEditExpForm((f) => ({ ...f, note: ev.target.value }))} style={{ height: 30, width: "100%", padding: "0 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11.5 }} />
                          </td>
                          <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}>
                            <button type="button" onClick={() => handleSaveExpEdit(e._id)} disabled={saving} style={{ height: 28, padding: "0 9px", borderRadius: 6, border: "none", background: "#16a34a", color: "#fff", fontSize: 11, fontWeight: 700, cursor: "pointer", marginRight: 4 }}>Save</button>
                            <button type="button" onClick={() => setEditExpId(null)} style={{ height: 28, padding: "0 8px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff", color: "#475569", fontSize: 11, cursor: "pointer" }}>Cancel</button>
                          </td>
                        </tr>
                      );
                    }
                    return (
                      <tr key={e._id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        <td style={{ padding: "10px 14px" }}>
                          <span style={{ background: cs.bg, color: cs.color, border: `1px solid ${cs.border}`, borderRadius: 6, padding: "3px 8px", fontSize: 10.5, fontWeight: 700, whiteSpace: "nowrap" }}>
                            {e.category}
                          </span>
                        </td>
                        <td style={{ padding: "10px 14px", fontWeight: 700, color: "#0f172a" }}>{e.title}</td>
                        <td style={{ padding: "10px 14px", color: "#475569", fontWeight: 600 }}>{e.memberName || <span style={{ color: "#cbd5e1" }}>—</span>}</td>
                        <td style={{ padding: "10px 14px", fontWeight: 800, color: "#0f172a", fontFamily: "Sora, sans-serif", fontVariantNumeric: "tabular-nums" }}>{fmtINR(e.amount)}</td>
                        <td style={{ padding: "10px 14px" }}>
                          <button
                            type="button"
                            onClick={() => handleToggleExpStatus(e)}
                            title="Click to toggle Paid / Pending"
                            style={{
                              border: "none",
                              borderRadius: 20,
                              padding: "3px 9px",
                              fontSize: 10.5,
                              fontWeight: 700,
                              cursor: "pointer",
                              background: e.status === "pending" ? "#fef3c7" : "#dcfce7",
                              color: e.status === "pending" ? "#b45309" : "#15803d",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            {e.status === "pending" ? <Clock size={11} /> : <CheckCircle2 size={11} />}
                            {e.status === "pending" ? "Pending" : "Paid"}
                          </button>
                        </td>
                        <td style={{ padding: "10px 14px", color: "#64748b", fontSize: 11, whiteSpace: "nowrap" }}>{fmtDateShort(e.date)}</td>
                        <td style={{ padding: "10px 14px", color: "#64748b", fontSize: 11.5 }}>{e.note || <span style={{ color: "#cbd5e1" }}>—</span>}</td>
                        <td style={{ padding: "10px 14px", whiteSpace: "nowrap" }}>
                          <div style={{ display: "inline-flex", gap: 5 }}>
                            <button
                              type="button"
                              onClick={() => {
                                setEditExpId(e._id);
                                setEditExpForm({
                                  category: e.category,
                                  title: e.title,
                                  memberName: e.memberName || "",
                                  amount: e.amount,
                                  status: e.status || "paid",
                                  date: toInputDate(e.date),
                                  note: e.note || "",
                                });
                              }}
                              style={{ width: 28, height: 28, borderRadius: 6, border: "1px solid #e2e8f0", background: "#fff", color: "#475569", display: "grid", placeItems: "center", cursor: "pointer" }}
                            >
                              <Edit3 size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteExp(e._id, e.title)}
                              style={{ width: 28, height: 28, borderRadius: 6, border: "1px solid #fecaca", background: "#fef2f2", color: "#dc2626", display: "grid", placeItems: "center", cursor: "pointer" }}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

      {/* Responsive form grid & clean arrowless select controls */}
      <style>{`
        .pt-select-clean {
          appearance: none;
          -webkit-appearance: none;
          -moz-appearance: none;
          background-image: none !important;
          cursor: pointer;
        }
        .pt-select-clean::-ms-expand {
          display: none;
        }
        .pt-datalist-clean::-webkit-calendar-picker-indicator {
          display: none !important;
          opacity: 0 !important;
        }
        @media (max-width: 1120px) {
          .pt-exp-grid {
            grid-template-columns: repeat(2, 1fr) !important;
          }
        }
        @media (max-width: 600px) {
          .pt-exp-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}
