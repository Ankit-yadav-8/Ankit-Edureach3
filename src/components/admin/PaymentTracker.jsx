import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  NotebookPen, Users, Server, GraduationCap, Wallet, Plus, Trash2, Edit3, Check, X,
  RefreshCw, Download, Copy, CheckCircle2, Clock, History, Sparkles, Split, IndianRupee,
  StickyNote, Save, Search, ChevronDown, ChevronRight, AlertCircle,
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

const ROLE_OPTIONS = ["Founder", "Team Member", "Mentor", "Tech / Server", "Operations", "Other"];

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
    members: [],
    expenses: [],
    scratchpad: "",
  });
  const [enrollmentRevenue, setEnrollmentRevenue] = useState(0);
  const [enrollmentCount, setEnrollmentCount] = useState(0);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [toast, setToast] = useState("");
  const [copied, setCopied] = useState(false);

  // Sub-view filter: "all" | "members" | "expenses" | "notes"
  const [viewMode, setViewMode] = useState("all");

  // Extra pool inline editor
  const [editingPool, setEditingPool] = useState(false);
  const [poolDraft, setPoolDraft] = useState("0");

  // Scratchpad state + debounced auto-save
  const [notesDraft, setNotesDraft] = useState("");
  const [notesDirty, setNotesDirty] = useState(false);
  const [notesSaving, setNotesSaving] = useState(false);
  const [notesSavedAt, setNotesSavedAt] = useState("");
  const autoSaveTimer = useRef(null);

  // Add member form
  const [mName, setMName] = useState("");
  const [mRole, setMRole] = useState("Team Member");
  const [mShare, setMShare] = useState("");
  const [mPaid, setMPaid] = useState("");
  const [mNote, setMNote] = useState("");

  // Quick distribute bar
  const [distAmount, setDistAmount] = useState("");
  const [distNote, setDistNote] = useState("");

  // Member inline editing / quick +payment / history
  const [editMemberId, setEditMemberId] = useState(null);
  const [editMemberForm, setEditMemberForm] = useState({});
  const [quickPayId, setQuickPayId] = useState(null);
  const [quickPayAmt, setQuickPayAmt] = useState("");
  const [quickPayNote, setQuickPayNote] = useState("");
  const [expandedHistory, setExpandedHistory] = useState(() => new Set());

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

  const loadLedger = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const data = await apiCall("/");
      if (data.ledger) {
        setLedger(data.ledger);
        setPoolDraft(String(data.ledger.manualPoolAmount || 0));
        setNotesDraft(data.ledger.scratchpad || "");
        setNotesDirty(false);
      }
      setEnrollmentRevenue(data.enrollmentRevenue || 0);
      setEnrollmentCount(data.enrollmentCount || 0);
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
    const members = ledger.members || [];
    const expenses = ledger.expenses || [];
    const extraPool = Number(ledger.manualPoolAmount) || 0;
    const totalInflow = enrollmentRevenue + extraPool;

    const totalExpensesAll = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const totalExpensesPaid = expenses.filter((e) => e.status !== "pending").reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const totalExpensesPending = expenses.filter((e) => e.status === "pending").reduce((s, e) => s + (Number(e.amount) || 0), 0);

    const byCategory = {};
    EXPENSE_CATEGORIES.forEach((c) => { byCategory[c.id] = 0; });
    expenses.forEach((e) => {
      const k = byCategory[e.category] !== undefined ? e.category : "Other";
      byCategory[k] += Number(e.amount) || 0;
    });

    const netPool = totalInflow - totalExpensesAll;
    const totalDistributed = members.reduce((s, m) => s + (Number(m.paidAmount) || 0), 0);
    const totalSharePercent = members.reduce((s, m) => s + (Number(m.sharePercent) || 0), 0);
    const unallocated = netPool - totalDistributed;

    return {
      extraPool,
      totalInflow,
      totalExpensesAll,
      totalExpensesPaid,
      totalExpensesPending,
      byCategory,
      netPool,
      totalDistributed,
      totalSharePercent,
      unallocated,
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

  // ── Scratchpad Save ──────────────────────────────────────────────
  const saveNotesNow = useCallback(async (text) => {
    setNotesSaving(true);
    try {
      const data = await apiCall("/settings", {
        method: "PATCH",
        body: JSON.stringify({ scratchpad: text }),
      });
      if (data.ledger) setLedger(data.ledger);
      setNotesDirty(false);
      setNotesSavedAt(new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }));
    } catch (e) {
      setErr(e.message);
    } finally {
      setNotesSaving(false);
    }
  }, [apiCall]);

  const handleNotesChange = (val) => {
    setNotesDraft(val);
    setNotesDirty(true);
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(() => {
      saveNotesNow(val);
    }, 1200);
  };

  useEffect(() => () => {
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
  }, []);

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

  // ── Member Handlers ──────────────────────────────────────────────
  const handleAddMember = async (ev) => {
    ev.preventDefault();
    if (!mName.trim()) { setErr("Enter member name"); return; }
    setSaving(true); setErr("");
    try {
      const data = await apiCall("/members", {
        method: "POST",
        body: JSON.stringify({
          name: mName.trim(),
          role: mRole,
          sharePercent: Number(mShare) || 0,
          paidAmount: Number(mPaid) || 0,
          note: mNote.trim(),
        }),
      });
      setLedger(data.ledger);
      setMName(""); setMShare(""); setMPaid(""); setMNote("");
      showToast(`Added ${mName.trim()}`);
    } catch (e) { setErr(e.message); } finally { setSaving(false); }
  };

  const handleSaveMemberEdit = async (id) => {
    setSaving(true); setErr("");
    try {
      const data = await apiCall(`/members/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editMemberForm.name,
          role: editMemberForm.role,
          sharePercent: Number(editMemberForm.sharePercent) || 0,
          paidAmount: Number(editMemberForm.paidAmount) || 0,
          note: editMemberForm.note,
        }),
      });
      setLedger(data.ledger);
      setEditMemberId(null);
      showToast("Member updated");
    } catch (e) { setErr(e.message); } finally { setSaving(false); }
  };

  const handleQuickAddPayment = async (id) => {
    const amt = Number(quickPayAmt);
    if (!Number.isFinite(amt) || amt === 0) {
      setErr("Enter a non-zero payment amount (use negative to deduct)");
      return;
    }
    setSaving(true); setErr("");
    try {
      const data = await apiCall(`/members/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          addPayment: amt,
          paymentNote: quickPayNote.trim() || "Distribution payment",
        }),
      });
      setLedger(data.ledger);
      setQuickPayId(null);
      setQuickPayAmt("");
      setQuickPayNote("");
      showToast(`Logged ${amt >= 0 ? "+" : ""}${fmtINR(amt)}`);
    } catch (e) { setErr(e.message); } finally { setSaving(false); }
  };

  const handleDeleteMember = async (id, name) => {
    if (!window.confirm(`Remove "${name}" from the distribution tracker?`)) return;
    setSaving(true); setErr("");
    try {
      const data = await apiCall(`/members/${id}`, { method: "DELETE" });
      setLedger(data.ledger);
      showToast(`Removed ${name}`);
    } catch (e) { setErr(e.message); } finally { setSaving(false); }
  };

  const handleBulkDistribute = async (mode) => {
    const amt = Number(distAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setErr("Enter a positive amount to split between members");
      return;
    }
    setSaving(true); setErr("");
    try {
      const data = await apiCall("/members/distribute", {
        method: "POST",
        body: JSON.stringify({
          mode,
          totalAmount: amt,
          note: distNote.trim() || (mode === "equal" ? "Equal revenue split" : "Share % distribution"),
        }),
      });
      setLedger(data.ledger);
      setDistAmount("");
      setDistNote("");
      showToast(`Distributed ${fmtINR(amt)} (${mode})`);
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
      `• Student Revenue: ${fmtINR(enrollmentRevenue)} (${enrollmentCount} paid)`,
      ...(totals.extraPool > 0 ? [`• Extra / Offline Pool: ${fmtINR(totals.extraPool)}`] : []),
      `• Total Inflow: ${fmtINR(totals.totalInflow)}`,
      `• Total Expenses: ${fmtINR(totals.totalExpensesAll)} (Paid: ${fmtINR(totals.totalExpensesPaid)}, Pending: ${fmtINR(totals.totalExpensesPending)})`,
      `• Net Distributable Pool: ${fmtINR(totals.netPool)}`,
      `• Distributed to Members: ${fmtINR(totals.totalDistributed)}`,
      `• Remaining Unallocated: ${fmtINR(totals.unallocated)}`,
      ``,
      `👥 MEMBER DISTRIBUTION:`,
      ...(ledger.members || []).map((m) =>
        `  - ${m.name} (${m.role}${m.sharePercent ? `, ${m.sharePercent}%` : ""}): Paid ${fmtINR(m.paidAmount)}${m.note ? ` [${m.note}]` : ""}`
      ),
      ``,
      `🧾 EXPENSES BREAKDOWN:`,
      ...EXPENSE_CATEGORIES.filter((c) => totals.byCategory[c.id] > 0).map(
        (c) => `  - ${c.label}: ${fmtINR(totals.byCategory[c.id])}`
      ),
      ...(ledger.expenses || []).slice(0, 15).map((e) =>
        `  • [${e.category}] ${e.title}${e.memberName ? ` (${e.memberName})` : ""}: ${fmtINR(e.amount)} (${e.status.toUpperCase()})`
      ),
      ...(notesDraft.trim() ? [``, `📝 NOTES:`, notesDraft.trim()] : []),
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
      ["SECTION", "NAME / TITLE", "ROLE / CATEGORY", "RECIPIENT / SHARE %", "AMOUNT (INR)", "STATUS", "DATE", "NOTE"],
      ...(ledger.members || []).map((m) => [
        "Member Distribution",
        m.name,
        m.role,
        `${m.sharePercent || 0}%`,
        m.paidAmount || 0,
        "Paid",
        fmtDateShort(m.updatedAt),
        m.note || "",
      ]),
      ...(ledger.expenses || []).map((e) => [
        "Expense",
        e.title,
        e.category,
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

  const toggleHistory = (id) => {
    setExpandedHistory((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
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
        {(ledger.members || []).map((m) => (
          <option key={m._id} value={m.name} />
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
              Payment Distribution &amp; Expense Notepad
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
              Track member splits, payouts, server bills, mentor payments &amp; notes — auto-synced to MongoDB
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "inline-flex", background: "#f1f5f9", padding: 3, borderRadius: 10, gap: 2 }}>
            {[
              { id: "all", label: "All" },
              { id: "members", label: "Members" },
              { id: "expenses", label: "Expenses" },
              { id: "notes", label: "Notepad" },
            ].map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewMode(v.id)}
                style={{
                  border: "none",
                  background: viewMode === v.id ? "#ffffff" : "transparent",
                  color: viewMode === v.id ? "#0f172a" : "#64748b",
                  fontWeight: viewMode === v.id ? 700 : 600,
                  fontSize: 11.5,
                  padding: "6px 11px",
                  borderRadius: 8,
                  cursor: "pointer",
                  boxShadow: viewMode === v.id ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                }}
              >
                {v.label}
              </button>
            ))}
          </div>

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
            onClick={loadLedger}
            title="Refresh"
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

      {/* ── KPI Financial Summary Cards ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(205px, 100%), 1fr))", gap: 12 }}>
        {/* Card 1: Revenue + Extra Pool */}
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

        {/* Card 2: Total Expenses */}
        <div style={{ background: "#ffffff", borderRadius: 14, padding: "14px 16px", border: "1px solid #e2e8f0", boxShadow: "0 1px 4px rgba(15,23,42,0.02)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.4 }}>
              Spent on Expenses
            </span>
            <Server size={14} color="#6366f1" />
          </div>
          <div style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, fontSize: 21, color: "#0f172a", fontVariantNumeric: "tabular-nums" }}>
            {fmtINR(totals.totalExpensesAll)}
          </div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 6 }}>
            Paid: <strong style={{ color: "#15803d" }}>{fmtINR(totals.totalExpensesPaid)}</strong>
            {totals.totalExpensesPending > 0 && (
              <> · Pending: <strong style={{ color: "#d97706" }}>{fmtINR(totals.totalExpensesPending)}</strong></>
            )}
          </div>
        </div>

        {/* Card 3: Net Distributable Pool */}
        <div style={{ background: "#ffffff", borderRadius: 14, padding: "14px 16px", border: "1px solid #e2e8f0", boxShadow: "0 1px 4px rgba(15,23,42,0.02)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.4 }}>
              Net Pool (After Expenses)
            </span>
            <Wallet size={14} color={ORANGE} />
          </div>
          <div style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, fontSize: 21, color: totals.netPool >= 0 ? "#0f172a" : "#dc2626", fontVariantNumeric: "tabular-nums" }}>
            {fmtINR(totals.netPool)}
          </div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 6 }}>
            Available for team split
          </div>
        </div>

        {/* Card 4: Distributed to Members */}
        <div style={{ background: "#ffffff", borderRadius: 14, padding: "14px 16px", border: "1px solid #e2e8f0", boxShadow: "0 1px 4px rgba(15,23,42,0.02)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.4 }}>
              Distributed to Members
            </span>
            <Users size={14} color="#059669" />
          </div>
          <div style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, fontSize: 21, color: "#059669", fontVariantNumeric: "tabular-nums" }}>
            {fmtINR(totals.totalDistributed)}
          </div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 6 }}>
            Across {(ledger.members || []).length} member{(ledger.members || []).length === 1 ? "" : "s"}
          </div>
        </div>

        {/* Card 5: Unallocated Balance */}
        <div
          style={{
            background: totals.unallocated >= 0 ? "#f0fdf4" : "#fef2f2",
            borderRadius: 14,
            padding: "14px 16px",
            border: totals.unallocated >= 0 ? "1px solid #bbf7d0" : "1px solid #fecaca",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: totals.unallocated >= 0 ? "#166534" : "#991b1b", textTransform: "uppercase", letterSpacing: 0.4 }}>
              Remaining Unallocated
            </span>
            <IndianRupee size={14} color={totals.unallocated >= 0 ? "#16a34a" : "#dc2626"} />
          </div>
          <div style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, fontSize: 21, color: totals.unallocated >= 0 ? "#15803d" : "#dc2626", fontVariantNumeric: "tabular-nums" }}>
            {fmtINR(totals.unallocated)}
          </div>
          <div style={{ fontSize: 11, color: totals.unallocated >= 0 ? "#166534" : "#991b1b", marginTop: 6 }}>
            {totals.unallocated >= 0 ? "Ready to distribute or reserve" : "Distributed exceeds net pool"}
          </div>
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════
          SECTION 1: MEMBER DISTRIBUTION NOTEPAD
         ════════════════════════════════════════════════════════════════ */}
      {(viewMode === "all" || viewMode === "members") && (
        <div
          style={{
            background: "#FFFDF7",
            borderRadius: 16,
            border: "1.5px solid #F1E5D1",
            boxShadow: "0 4px 18px rgba(15,23,42,0.03)",
            overflow: "hidden",
          }}
        >
          {/* Notepad Header */}
          <div
            style={{
              padding: "13px 18px",
              background: "linear-gradient(90deg, #FFF7ED, #FFFDF7)",
              borderBottom: "1.5px solid #F1E5D1",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Users size={16} color={ORANGE} />
              <span style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, fontSize: 13.5, color: "#0f172a" }}>
                Member Distribution Pad
              </span>
              <span style={{ background: "#ffedd5", color: "#c2410c", borderRadius: 20, padding: "2px 8px", fontSize: 10.5, fontWeight: 800 }}>
                {(ledger.members || []).length} members
              </span>
              {totals.totalSharePercent > 0 && (
                <span
                  style={{
                    background: Math.abs(totals.totalSharePercent - 100) < 0.01 ? "#dcfce7" : "#fef3c7",
                    color: Math.abs(totals.totalSharePercent - 100) < 0.01 ? "#15803d" : "#b45309",
                    borderRadius: 20,
                    padding: "2px 8px",
                    fontSize: 10.5,
                    fontWeight: 700,
                  }}
                >
                  Total Split: {totals.totalSharePercent}%
                </span>
              )}
            </div>

            {/* Bulk Quick Split Controls */}
            {(ledger.members || []).length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                {totals.unallocated > 0 && (
                  <button
                    type="button"
                    onClick={() => setDistAmount(String(Math.round(totals.unallocated)))}
                    style={{
                      height: 30, padding: "0 9px", borderRadius: 7, border: "1px dashed #fdba74",
                      background: "#fff7ed", color: "#c2410c", fontSize: 11, fontWeight: 700, cursor: "pointer",
                    }}
                  >
                    Use {fmtINR(totals.unallocated)}
                  </button>
                )}
                <input
                  type="number"
                  min="1"
                  placeholder="Split ₹ amount"
                  value={distAmount}
                  onChange={(e) => setDistAmount(e.target.value)}
                  style={{
                    height: 30, width: 110, padding: "0 9px", borderRadius: 7,
                    border: "1px solid #cbd5e1", background: "#ffffff", fontSize: 11.5, outline: "none",
                  }}
                />
                <input
                  placeholder="Split note (optional)"
                  value={distNote}
                  onChange={(e) => setDistNote(e.target.value)}
                  style={{
                    height: 30, width: 135, padding: "0 9px", borderRadius: 7,
                    border: "1px solid #cbd5e1", background: "#ffffff", fontSize: 11.5, outline: "none",
                  }}
                />
                <button
                  type="button"
                  disabled={saving || !distAmount}
                  onClick={() => handleBulkDistribute("equal")}
                  style={{
                    height: 30, padding: "0 11px", borderRadius: 7, border: "none",
                    background: "#0f172a", color: "#ffffff", fontSize: 11, fontWeight: 700,
                    cursor: saving || !distAmount ? "not-allowed" : "pointer", opacity: !distAmount ? 0.55 : 1,
                    display: "inline-flex", alignItems: "center", gap: 5,
                  }}
                >
                  <Split size={12} /> Split Equal
                </button>
                <button
                  type="button"
                  disabled={saving || !distAmount || totals.totalSharePercent <= 0}
                  onClick={() => handleBulkDistribute("percent")}
                  title={totals.totalSharePercent <= 0 ? "Set Share % on members first" : "Distribute proportionally by Share %"}
                  style={{
                    height: 30, padding: "0 11px", borderRadius: 7, border: "none",
                    background: ORANGE, color: "#ffffff", fontSize: 11, fontWeight: 700,
                    cursor: saving || !distAmount || totals.totalSharePercent <= 0 ? "not-allowed" : "pointer",
                    opacity: !distAmount || totals.totalSharePercent <= 0 ? 0.5 : 1,
                  }}
                >
                  Split by %
                </button>
              </div>
            )}
          </div>

          {/* Add Member Inline Form */}
          <form
            onSubmit={handleAddMember}
            style={{
              padding: "12px 18px",
              borderBottom: "1px dashed #E5D7C1",
              background: "#FFFBF2",
              display: "grid",
              gridTemplateColumns: "minmax(150px, 1.4fr) minmax(120px, 1fr) 88px 110px minmax(140px, 1.4fr) auto",
              gap: 8,
              alignItems: "center",
            }}
            className="pt-add-grid"
          >
            <input
              placeholder="Member name (e.g. Ankit, Mayank)"
              value={mName}
              onChange={(e) => setMName(e.target.value)}
              style={{ height: 34, padding: "0 10px", borderRadius: 8, border: "1px solid #e2d5c1", background: "#ffffff", fontSize: 12, outline: "none" }}
            />
            <select
              value={mRole}
              onChange={(e) => setMRole(e.target.value)}
              style={{ height: 34, padding: "0 8px", borderRadius: 8, border: "1px solid #e2d5c1", background: "#ffffff", fontSize: 12, outline: "none" }}
            >
              {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <input
              type="number"
              min="0"
              max="100"
              step="0.5"
              placeholder="Share %"
              value={mShare}
              onChange={(e) => setMShare(e.target.value)}
              style={{ height: 34, padding: "0 9px", borderRadius: 8, border: "1px solid #e2d5c1", background: "#ffffff", fontSize: 12, outline: "none" }}
            />
            <input
              type="number"
              min="0"
              placeholder="Paid ₹"
              value={mPaid}
              onChange={(e) => setMPaid(e.target.value)}
              style={{ height: 34, padding: "0 9px", borderRadius: 8, border: "1px solid #e2d5c1", background: "#ffffff", fontSize: 12, outline: "none" }}
            />
            <input
              placeholder="Note (UPI / remark)"
              value={mNote}
              onChange={(e) => setMNote(e.target.value)}
              style={{ height: 34, padding: "0 10px", borderRadius: 8, border: "1px solid #e2d5c1", background: "#ffffff", fontSize: 12, outline: "none" }}
            />
            <button
              type="submit"
              disabled={saving || !mName.trim()}
              style={{
                height: 34, padding: "0 14px", borderRadius: 8, border: "none",
                background: ORANGE, color: "#ffffff", fontWeight: 700, fontSize: 12,
                cursor: saving || !mName.trim() ? "not-allowed" : "pointer",
                opacity: !mName.trim() ? 0.6 : 1,
                display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap",
              }}
            >
              <Plus size={14} /> Add Member
            </button>
          </form>

          {/* Members List */}
          {(ledger.members || []).length === 0 ? (
            <div style={{ padding: "30px 20px", textAlign: "center", color: "#94a3b8", fontSize: 12.5 }}>
              No team members added yet. Type a name above to track revenue splits &amp; member payouts.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {(ledger.members || []).map((m, idx) => {
                const isEditing = editMemberId === m._id;
                const isQuickPay = quickPayId === m._id;
                const isHistOpen = expandedHistory.has(m._id);
                const expectedShare = m.sharePercent > 0 ? (totals.netPool * m.sharePercent) / 100 : null;
                const balance = expectedShare !== null ? expectedShare - (m.paidAmount || 0) : null;

                return (
                  <div
                    key={m._id}
                    style={{
                      padding: "12px 18px",
                      borderBottom: idx === ledger.members.length - 1 ? "none" : "1px solid #F1E5D1",
                      background: isEditing || isQuickPay ? "#FFF7ED" : "transparent",
                    }}
                  >
                    {isEditing ? (
                      <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 80px 105px 1.4fr auto", gap: 8, alignItems: "center" }} className="pt-add-grid">
                        <input
                          value={editMemberForm.name}
                          onChange={(e) => setEditMemberForm((f) => ({ ...f, name: e.target.value }))}
                          style={{ height: 32, padding: "0 9px", borderRadius: 7, border: "1px solid #cbd5e1", fontSize: 12 }}
                        />
                        <select
                          value={editMemberForm.role}
                          onChange={(e) => setEditMemberForm((f) => ({ ...f, role: e.target.value }))}
                          style={{ height: 32, padding: "0 7px", borderRadius: 7, border: "1px solid #cbd5e1", fontSize: 12 }}
                        >
                          {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
                        </select>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={editMemberForm.sharePercent}
                          onChange={(e) => setEditMemberForm((f) => ({ ...f, sharePercent: e.target.value }))}
                          placeholder="%"
                          style={{ height: 32, padding: "0 8px", borderRadius: 7, border: "1px solid #cbd5e1", fontSize: 12 }}
                        />
                        <input
                          type="number"
                          min="0"
                          value={editMemberForm.paidAmount}
                          onChange={(e) => setEditMemberForm((f) => ({ ...f, paidAmount: e.target.value }))}
                          placeholder="Paid ₹"
                          style={{ height: 32, padding: "0 8px", borderRadius: 7, border: "1px solid #cbd5e1", fontSize: 12 }}
                        />
                        <input
                          value={editMemberForm.note}
                          onChange={(e) => setEditMemberForm((f) => ({ ...f, note: e.target.value }))}
                          placeholder="Note"
                          style={{ height: 32, padding: "0 9px", borderRadius: 7, border: "1px solid #cbd5e1", fontSize: 12 }}
                        />
                        <div style={{ display: "flex", gap: 5 }}>
                          <button type="button" onClick={() => handleSaveMemberEdit(m._id)} disabled={saving} style={{ height: 32, padding: "0 10px", borderRadius: 7, border: "none", background: "#16a34a", color: "#fff", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>
                            Save
                          </button>
                          <button type="button" onClick={() => setEditMemberId(null)} style={{ height: 32, padding: "0 9px", borderRadius: 7, border: "1px solid #cbd5e1", background: "#fff", color: "#475569", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                        {/* Left: Name + Role + Share */}
                        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 210 }}>
                          <div
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: "50%",
                              background: "linear-gradient(135deg, #FF7A3C, #FF5A36)",
                              color: "#ffffff",
                              display: "grid",
                              placeItems: "center",
                              fontWeight: 800,
                              fontSize: 13,
                              flexShrink: 0,
                            }}
                          >
                            {(m.name || "M").charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span style={{ fontWeight: 800, fontSize: 13.5, color: "#0f172a" }}>{m.name}</span>
                              <span style={{ background: "#f1f5f9", color: "#475569", fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 20 }}>
                                {m.role}
                              </span>
                              {m.sharePercent > 0 && (
                                <span style={{ background: "#fff7ed", color: "#c2410c", border: "1px solid #fed7aa", fontSize: 10, fontWeight: 800, padding: "2px 7px", borderRadius: 20 }}>
                                  {m.sharePercent}% split
                                </span>
                              )}
                            </div>
                            {m.note && (
                              <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>{m.note}</div>
                            )}
                          </div>
                        </div>

                        {/* Middle: Financials */}
                        <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
                          {expectedShare !== null && (
                            <div style={{ textAlign: "right" }}>
                              <div style={{ fontSize: 10, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>Target Share</div>
                              <div style={{ fontSize: 12.5, fontWeight: 700, color: "#334155", fontVariantNumeric: "tabular-nums" }}>{fmtINR(expectedShare)}</div>
                            </div>
                          )}
                          <div style={{ textAlign: "right" }}>
                            <div style={{ fontSize: 10, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>Paid / Given</div>
                            <div style={{ fontSize: 15, fontWeight: 800, color: "#059669", fontFamily: "Sora, sans-serif", fontVariantNumeric: "tabular-nums" }}>
                              {fmtINR(m.paidAmount)}
                            </div>
                          </div>
                          {balance !== null && (
                            <div style={{ textAlign: "right" }}>
                              <div style={{ fontSize: 10, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>Pending</div>
                              <div style={{ fontSize: 12.5, fontWeight: 800, color: balance > 0 ? "#d97706" : "#059669", fontVariantNumeric: "tabular-nums" }}>
                                {balance > 0 ? fmtINR(balance) : "Settled"}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Right: Actions */}
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => {
                              setQuickPayId(isQuickPay ? null : m._id);
                              setQuickPayAmt("");
                              setQuickPayNote("");
                            }}
                            style={{
                              height: 30, padding: "0 10px", borderRadius: 7, border: "1px solid #bbf7d0",
                              background: "#f0fdf4", color: "#15803d", fontSize: 11, fontWeight: 700,
                              cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4,
                            }}
                          >
                            <Plus size={12} /> Pay / Update
                          </button>
                          {(m.payments || []).length > 0 && (
                            <button
                              type="button"
                              onClick={() => toggleHistory(m._id)}
                              title="Payment history"
                              style={{
                                height: 30, padding: "0 8px", borderRadius: 7, border: "1px solid #e2e8f0",
                                background: isHistOpen ? "#e2e8f0" : "#ffffff", color: "#475569", fontSize: 11, fontWeight: 700,
                                cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4,
                              }}
                            >
                              <History size={12} /> {m.payments.length}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditMemberId(m._id);
                              setEditMemberForm({
                                name: m.name,
                                role: m.role,
                                sharePercent: m.sharePercent || 0,
                                paidAmount: m.paidAmount || 0,
                                note: m.note || "",
                              });
                            }}
                            title="Edit member"
                            style={{
                              width: 30, height: 30, borderRadius: 7, border: "1px solid #e2e8f0",
                              background: "#ffffff", color: "#475569", display: "grid", placeItems: "center", cursor: "pointer",
                            }}
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteMember(m._id, m.name)}
                            title="Remove member"
                            style={{
                              width: 30, height: 30, borderRadius: 7, border: "1px solid #fecaca",
                              background: "#fef2f2", color: "#dc2626", display: "grid", placeItems: "center", cursor: "pointer",
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Quick +Payment Box */}
                    {isQuickPay && (
                      <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px dashed #fdba74", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: "#9a3412" }}>Log payment for {m.name}:</span>
                        <input
                          type="number"
                          placeholder="+ Amount ₹ (e.g. 2000 or -500)"
                          value={quickPayAmt}
                          onChange={(e) => setQuickPayAmt(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") handleQuickAddPayment(m._id); }}
                          autoFocus
                          style={{ height: 30, width: 195, padding: "0 9px", borderRadius: 7, border: "1px solid #fdba74", background: "#fff", fontSize: 12 }}
                        />
                        <input
                          placeholder="Reason / note (e.g. Dec payout)"
                          value={quickPayNote}
                          onChange={(e) => setQuickPayNote(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") handleQuickAddPayment(m._id); }}
                          style={{ height: 30, flex: 1, minWidth: 160, padding: "0 9px", borderRadius: 7, border: "1px solid #fdba74", background: "#fff", fontSize: 12 }}
                        />
                        <button
                          type="button"
                          onClick={() => handleQuickAddPayment(m._id)}
                          disabled={saving}
                          style={{ height: 30, padding: "0 12px", borderRadius: 7, border: "none", background: "#16a34a", color: "#fff", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}
                        >
                          Update ₹
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuickPayId(null)}
                          style={{ height: 30, padding: "0 9px", borderRadius: 7, border: "1px solid #cbd5e1", background: "#fff", color: "#475569", fontSize: 11.5, cursor: "pointer" }}
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    {/* Payment History Drawer */}
                    {isHistOpen && (m.payments || []).length > 0 && (
                      <div style={{ marginTop: 10, padding: "8px 12px", background: "#ffffff", borderRadius: 10, border: "1px solid #e2d5c1" }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: "#64748b", textTransform: "uppercase", marginBottom: 6 }}>
                          Payment Log ({m.payments.length})
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          {m.payments.slice(0, 10).map((p, pi) => (
                            <div key={p._id || pi} style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "#334155", borderBottom: pi < Math.min(m.payments.length, 10) - 1 ? "1px solid #f1f5f9" : "none", paddingBottom: 3 }}>
                              <span>
                                <strong style={{ color: p.amount >= 0 ? "#15803d" : "#dc2626" }}>
                                  {p.amount >= 0 ? "+" : ""}{fmtINR(p.amount)}
                                </strong>
                                {p.note ? ` — ${p.note}` : ""}
                              </span>
                              <span style={{ color: "#94a3b8", fontSize: 10.5 }}>{fmtDateShort(p.date)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          SECTION 2: EXPENSES LOG (Server, Mentor, Team Member, Other)
         ════════════════════════════════════════════════════════════════ */}
      {(viewMode === "all" || viewMode === "expenses") && (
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
              value={eCategory}
              onChange={(e) => setECategory(e.target.value)}
              style={{ height: 34, padding: "0 8px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", fontSize: 12, fontWeight: 600 }}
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
              value={eStatus}
              onChange={(e) => setEStatus(e.target.value)}
              style={{ height: 34, padding: "0 8px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", fontSize: 12 }}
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
                            <select value={editExpForm.category} onChange={(ev) => setEditExpForm((f) => ({ ...f, category: ev.target.value }))} style={{ height: 30, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11.5 }}>
                              {EXPENSE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                            </select>
                          </td>
                          <td style={{ padding: "8px 10px" }}>
                            <input value={editExpForm.title} onChange={(ev) => setEditExpForm((f) => ({ ...f, title: ev.target.value }))} style={{ height: 30, width: "100%", padding: "0 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11.5 }} />
                          </td>
                          <td style={{ padding: "8px 10px" }}>
                            <input list="pt-member-names" value={editExpForm.memberName} onChange={(ev) => setEditExpForm((f) => ({ ...f, memberName: ev.target.value }))} style={{ height: 30, width: "100%", padding: "0 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11.5 }} />
                          </td>
                          <td style={{ padding: "8px 10px" }}>
                            <input type="number" min="0" value={editExpForm.amount} onChange={(ev) => setEditExpForm((f) => ({ ...f, amount: ev.target.value }))} style={{ height: 30, width: 90, padding: "0 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11.5 }} />
                          </td>
                          <td style={{ padding: "8px 10px" }}>
                            <select value={editExpForm.status} onChange={(ev) => setEditExpForm((f) => ({ ...f, status: ev.target.value }))} style={{ height: 30, borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11.5 }}>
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
      )}

      {/* ════════════════════════════════════════════════════════════════
          SECTION 3: RULED PAYMENT SCRATCHPAD (FREEFORM NOTEPAD)
         ════════════════════════════════════════════════════════════════ */}
      {(viewMode === "all" || viewMode === "notes") && (
        <div
          style={{
            background: "#FFFDF5",
            borderRadius: 16,
            border: "1.5px solid #EFE2C6",
            boxShadow: "0 4px 18px rgba(15,23,42,0.04)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              padding: "12px 18px",
              background: "linear-gradient(90deg, #FEF9EB, #FFFDF5)",
              borderBottom: "1.5px solid #EFE2C6",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <StickyNote size={16} color="#d97706" />
              <span style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, fontSize: 13.5, color: "#0f172a" }}>
                Quick Notes Pad (Scratchpad)
              </span>
              <span style={{ fontSize: 11, color: "#78716c" }}>
                Write UPI IDs, pending server renewals, rough splits or reminders
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: notesSaving ? "#d97706" : notesDirty ? "#ea580c" : "#15803d" }}>
                {notesSaving ? "Saving…" : notesDirty ? "Unsaved…" : notesSavedAt ? `Saved ✓ (${notesSavedAt})` : "Synced ✓"}
              </span>
              <button
                type="button"
                onClick={() => saveNotesNow(notesDraft)}
                disabled={notesSaving}
                style={{
                  height: 30, padding: "0 11px", borderRadius: 7, border: "1px solid #fde68a",
                  background: "#fef3c7", color: "#92400e", fontSize: 11, fontWeight: 700,
                  cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5,
                }}
              >
                <Save size={12} /> Save Notes
              </button>
            </div>
          </div>

          <div style={{ position: "relative", paddingLeft: 44, background: "#FFFDF5" }}>
            {/* Classic notepad coral vertical margin line */}
            <div
              aria-hidden
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 34,
                width: 1.5,
                background: "#FCA5A5",
                opacity: 0.7,
              }}
            />
            <textarea
              value={notesDraft}
              onChange={(e) => handleNotesChange(e.target.value)}
              placeholder={"Example notes:\n- Render Pro renewal: ₹1,700 on 5th of every month\n- Mentor Rohit payout: 4 students × ₹600 = ₹2,400 pending\n- Ankit / Mayank split: 50-50 after server & mentor payouts"}
              rows={8}
              style={{
                width: "100%",
                boxSizing: "border-box",
                border: "none",
                outline: "none",
                resize: "vertical",
                padding: "8px 18px 16px 12px",
                fontSize: 13.5,
                lineHeight: "28px",
                fontFamily: "'Inter', ui-sans-serif, system-ui, sans-serif",
                color: "#1e293b",
                backgroundColor: "transparent",
                backgroundImage: "repeating-linear-gradient(to bottom, transparent 0px, transparent 27px, #EFE5D1 27px, #EFE5D1 28px)",
                backgroundAttachment: "local",
              }}
            />
          </div>
        </div>
      )}

      {/* Responsive form grids */}
      <style>{`
        @media (max-width: 1120px) {
          .pt-add-grid {
            grid-template-columns: repeat(2, 1fr) !important;
          }
          .pt-exp-grid {
            grid-template-columns: repeat(2, 1fr) !important;
          }
        }
        @media (max-width: 600px) {
          .pt-add-grid,
          .pt-exp-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}
