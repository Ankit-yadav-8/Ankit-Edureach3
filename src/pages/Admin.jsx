import { useState, useEffect, useCallback, Fragment, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  Users, Download, RefreshCw, ShieldCheck, LogOut, KeyRound, Mail, Phone, Calendar, Clock,
  ChevronRight, ChevronDown, CreditCard, IndianRupee, CheckCircle2, MessagesSquare,
  GraduationCap, Tag, Send, Eye, EyeOff, Lock, AlertTriangle, ArrowRight, ShieldAlert,
  LayoutDashboard, LineChart, Menu, X, Search, Sparkles, Building2, UserCheck, Layers, ExternalLink,
  PanelLeftClose, PanelLeftOpen, NotebookPen, BookOpen,
} from "lucide-react";
import { API_BASE } from "../auth/api.js";
import CommunityModeration from "../components/admin/CommunityModeration.jsx";
import Mentors from "../components/admin/Mentors.jsx";
import CouponManager from "../components/admin/CouponManager.jsx";
import AdminOverview from "../components/admin/AdminOverview.jsx";
import MentorTracking from "../components/admin/MentorTracking.jsx";
import PaymentTracker from "../components/admin/PaymentTracker.jsx";
import PaymentsEnrollmentsManager from "../components/admin/PaymentsEnrollmentsManager.jsx";
import AdminCBT from "../components/AdminCBT.jsx";

const TOKEN_STORAGE = "edureach:adminToken";
const ORANGE = "#FF693D";

// Tabs that render one self-contained component and own their whole surface:
const SELF_CONTAINED_TABS = new Set(["overview", "mentor-tracking", "payment-tracker", "payments-enrollments", "community", "mentors", "coupons", "cbt"]);

const fmtDate = (iso) => {
  if (!iso) return "-";
  const d = new Date(iso);
  return d.toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
};

const avatar = (name, phone) => (name || phone || "U").charAt(0).toUpperCase();

// Lowercase + strip spaces/punctuation so "Vit thal" and "vitthal" compare equal.
const norm = (s) => (s || "").toLowerCase().replace(/[^a-z0-9@.]/g, "");

// Levenshtein edit distance - lets a typo'd search ("vithal") still match "Vitthal".
const editDistance = (a, b) => {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[b.length];
};

// True if the (normalized) query matches the value as a substring or a close fuzzy match.
const fuzzyMatch = (value, q) => {
  const v = norm(value);
  if (!v) return false;
  if (v.includes(q)) return true;
  const tol = Math.floor(q.length / 4) + 1; // allow ~1 typo per 4 chars
  if (editDistance(v, q) <= tol) return true;
  // also test each word/token so "vithal" matches one name in "Sai Vitthal Jadhav"
  return String(value)
    .split(/[\s@.]+/)
    .map(norm)
    .some((w) => w && (w.includes(q) || editDistance(w, q) <= tol));
};

const avatarColor = (str) => {
  const colors = ["#6366f1","#f59e0b","#10b981","#3b82f6","#ec4899","#8b5cf6","#14b8a6","#FF693D"];
  let hash = 0;
  for (let i = 0; i < (str || "").length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
  return colors[Math.abs(hash) % colors.length];
};

export default function Admin() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_STORAGE) || "");
  const [authed, setAuthed] = useState(false);
  // two-step admin login: enter key → OTP emailed to the admin inbox → verify
  const [step, setStep] = useState("key");          // "key" | "otp" | "secondary" | "otp2"
  const [adminKey, setAdminKey] = useState("");     // verified key, kept for step 2
  const [step1Proof, setStep1Proof] = useState(""); // proof of step 1 for bulletproof step 2
  const [enteringKey, setEnteringKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [enteringOtp, setEnteringOtp] = useState("");
  const [devCode, setDevCode] = useState("");
  const [challengeToken, setChallengeToken] = useState("");   // phase1 or phase2 challenge
  const [enteringSecondary, setEnteringSecondary] = useState("");
  const [showSecondary, setShowSecondary] = useState(false);
  const [enteringOtp2, setEnteringOtp2] = useState("");
  const [devCode2, setDevCode2] = useState("");
  const [countdown, setCountdown] = useState(30);
  const [otp2Deadline, setOtp2Deadline] = useState(0);
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(() => new Set());
  const [tab, setTab] = useState("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("cp:admin_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("cp:admin_sidebar_collapsed", String(next));
      } catch {}
      return next;
    });
  };
  const [payments, setPayments] = useState([]);
  const [payTotal, setPayTotal] = useState(0);
  const [payLoaded, setPayLoaded] = useState(false);
  const [syncingPay, setSyncingPay] = useState(false);
  const [paySyncNote, setPaySyncNote] = useState("");

  useEffect(() => {
    const prev = document.title;
    document.title = "Admin · Campus Point";
    document.documentElement.classList.add("dashboard-invisible-scrollbar");
    document.body.classList.add("dashboard-invisible-scrollbar");
    return () => {
      document.title = prev;
      document.documentElement.classList.remove("dashboard-invisible-scrollbar");
      document.body.classList.remove("dashboard-invisible-scrollbar");
    };
  }, []);

  const toggleRow = (id) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const fetchUsers = useCallback(async (t) => {
    setBusy(true); setErr("");
    try {
      const res = await fetch(API_BASE + "/api/users", { headers: { "x-admin-token": t }, cache: "no-store" });
      if (res.status === 401 || res.status === 403) throw new Error("Session expired - please log in again");
      if (!res.ok) throw new Error("Server error " + res.status);
      const data = await res.json();
      setUsers(data.users || []);
      setTotal(data.total ?? (data.users?.length || 0));
      setAuthed(true);
      sessionStorage.setItem(TOKEN_STORAGE, t);
      setToken(t);
    } catch (e) {
      setErr(e.message);
      setAuthed(false);
      sessionStorage.removeItem(TOKEN_STORAGE);
      setToken("");
    } finally { setBusy(false); }
  }, []);

  const fetchPayments = useCallback(async (t) => {
    setBusy(true); setErr("");
    try {
      const res = await fetch(API_BASE + "/api/payment/enrollments", { headers: { "x-admin-token": t }, cache: "no-store" });
      if (res.status === 401 || res.status === 403) throw new Error("Session expired - please log in again");
      if (!res.ok) throw new Error("Server error " + res.status);
      const data = await res.json();
      setPayments(data.enrollments || []);
      setPayTotal(data.total ?? (data.enrollments?.length || 0));
      setPayLoaded(true);
    } catch (e) {
      setErr(e.message);
    } finally { setBusy(false); }
  }, []);

  const syncRazorpayPayments = useCallback(async (t) => {
    setSyncingPay(true); setErr(""); setPaySyncNote("");
    try {
      const res = await fetch(API_BASE + "/api/payment/sync-razorpay", {
        method: "POST",
        headers: { "x-admin-token": t },
        cache: "no-store",
      });
      if (res.status === 401 || res.status === 403) throw new Error("Session expired - please log in again");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Sync failed (" + res.status + ")");
      setPayments(data.enrollments || []);
      setPayTotal(data.total ?? (data.enrollments?.length || 0));
      setPayLoaded(true);
      setPaySyncNote(
        data.syncedCount > 0
          ? `Recovered ${data.syncedCount} missed Razorpay payment${data.syncedCount > 1 ? "s" : ""}`
          : `Checked ${data.checkedCount ?? 0} recent Razorpay payments · All up to date`
      );
    } catch (e) {
      setErr(e.message);
    } finally { setSyncingPay(false); }
  }, []);

  const switchTab = (t) => {
    setTab(t); setSearch(""); setExpanded(new Set()); setErr(""); setSidebarOpen(false);
    if (t === "payments" && !payLoaded) fetchPayments(token);
    if (t === "users" && users.length === 0) fetchUsers(token);
  };
  // Community and self-contained sections manage their own refresh.
  const refreshActive = () => (tab === "users" ? fetchUsers(token) : tab === "payments" ? fetchPayments(token) : undefined);

  useEffect(() => { if (token) fetchUsers(token); /* eslint-disable-next-line */ }, []);

  // Step 1 - verify the admin key on the server, which emails an OTP to the
  // admin inbox. We never advance to step 2 unless the key was correct.
  async function requestOtp(k) {
    const cleanKey = String(k || "").trim();
    if (!cleanKey) return;
    setBusy(true); setErr("");
    try {
      const res = await fetch(API_BASE + "/api/admin/request-otp", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: cleanKey }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429) throw new Error("Too many requests. Please wait a moment and try again.");
      if (!res.ok) throw new Error(data.error || "Could not send the code");
      setAdminKey(cleanKey);
      setStep1Proof(data.step1Proof || "");
      if (data.devCode) setDevCode(data.devCode);
      setStep("otp"); setEnteringOtp("");
    } catch (e) {
      const msg = e.message || "";
      setErr(msg.includes("429") || /too many/i.test(msg) || /rate limit/i.test(msg) ? "Too many requests. Please wait a moment and try again." : msg);
    } finally { setBusy(false); }
  }

  // Step 2 - verify OTP₁ → get challengeToken (phase1), advance to secondary key
  async function verifyOtp(code) {
    const cleanCode = String(code || "").replace(/\D/g, "");
    if (!cleanCode || cleanCode.length !== 6) {
      setErr("Please enter the 6-digit verification code");
      return;
    }
    setBusy(true); setErr("");
    try {
      const res = await fetch(API_BASE + "/api/admin/verify-otp", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: adminKey, step1Proof, code: cleanCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429) throw new Error("Too many requests. Please wait a moment and try again.");
      if (!res.ok) throw new Error(data.error || "Invalid code");
      setDevCode(""); setEnteringOtp("");
      setChallengeToken(data.challengeToken || "");
      setStep("secondary"); setEnteringSecondary("");
    } catch (e) {
      const msg = e.message || "";
      setErr(msg.includes("429") || /too many/i.test(msg) || /rate limit/i.test(msg) ? "Too many requests. Please wait a moment and try again." : msg);
    } finally { setBusy(false); }
  }

  const resetToStep1 = useCallback((errMsg) => {
    setStep("key");
    setAdminKey("");
    setStep1Proof("");
    setChallengeToken("");
    setEnteringKey("");
    setEnteringSecondary("");
    setShowKey(false);
    setShowSecondary(false);
    setEnteringOtp("");
    setEnteringOtp2("");
    setDevCode("");
    setDevCode2("");
    setOtp2Deadline(0);
    setCountdown(30);
    setErr(errMsg || "Unauthorized. Please start again.");
  }, []);

  // Strict 30-second window to enter second email verification code:
  // Using Date.now() + visibilitychange so switching tabs to check email won't freeze the timer!
  useEffect(() => {
    if (step !== "otp2" || !otp2Deadline) return;

    const checkExpiration = () => {
      const remaining = Math.max(0, Math.ceil((otp2Deadline - Date.now()) / 1000));
      setCountdown(remaining);
      if (remaining <= 0) {
        resetToStep1("Unauthorized: 30-second verification window expired. Returned to step 1.");
      }
    };

    checkExpiration();
    const interval = setInterval(checkExpiration, 250);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkExpiration();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [step, otp2Deadline, resetToStep1]);

  // Step 3 - verify secondary key → get OTP₂ sent + challengeToken (phase2, 30s TTL)
  async function verifySecondary(secKey) {
    setBusy(true); setErr("");
    try {
      const res = await fetch(API_BASE + "/api/admin/verify-secondary", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeToken, secondaryKey: String(secKey || "").trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || data.restart) {
        resetToStep1(data.error || "Unauthorized. Session expired.");
        return;
      }
      if (res.status === 429) throw new Error("Too many requests. Please wait a moment and try again.");
      if (!res.ok) throw new Error(data.error || "Invalid secondary key");
      setChallengeToken(data.challengeToken || "");
      if (data.devCode) setDevCode2(data.devCode);
      const deadline = Date.now() + 30 * 1000;
      setOtp2Deadline(deadline);
      setCountdown(30);
      setStep("otp2"); setEnteringOtp2("");
    } catch (e) {
      const msg = e.message || "";
      setErr(msg.includes("429") || /too many/i.test(msg) || /rate limit/i.test(msg) ? "Too many requests. Please wait a moment and try again." : msg);
    } finally { setBusy(false); }
  }

  // Step 4 - verify OTP₂ (within strict 30s) → get admin session token → login complete
  async function completeLogin(code) {
    if (otp2Deadline && Date.now() > otp2Deadline) {
      resetToStep1("Unauthorized: 30-second verification window expired. Returned to step 1.");
      return;
    }
    setBusy(true); setErr("");
    try {
      const res = await fetch(API_BASE + "/api/admin/complete-login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeToken, code: String(code || "").replace(/\D/g, "") }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || data.restart) {
        // Expired after 30 seconds or unauthorized -> kick back to Step 1 immediately!
        resetToStep1(data.error || "Unauthorized: 30-second window expired. Returned to step 1.");
        return;
      }
      if (res.status === 429) throw new Error("Too many requests. Please wait a moment and try again.");
      if (!res.ok) throw new Error(data.error || "Invalid code");
      setDevCode(""); setDevCode2(""); setEnteringOtp2(""); setAdminKey(""); setChallengeToken("");
      setEnteringSecondary(""); setOtp2Deadline(0);
      await fetchUsers(data.token);  // stores the token + flips authed on success
    } catch (e) {
      const msg = e.message || "";
      setErr(msg.includes("429") || /too many/i.test(msg) || /rate limit/i.test(msg) ? "Too many requests. Please wait a moment and try again." : msg);
    } finally { setBusy(false); }
  }

  async function downloadCsv() {
    setErr("");
    try {
      const res = await fetch(API_BASE + "/api/users/export.csv", { headers: { "x-admin-token": token } });
      if (!res.ok) throw new Error("CSV download failed (" + res.status + ")");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "CampusPoint-users.csv";
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    } catch (e) { setErr(e.message); }
  }

  async function downloadPaymentsCsv() {
    setErr("");
    try {
      const res = await fetch(API_BASE + "/api/payment/enrollments/export.csv", { headers: { "x-admin-token": token } });
      if (!res.ok) throw new Error("CSV download failed (" + res.status + ")");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "CampusPoint-payments.csv";
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    } catch (e) { setErr(e.message); }
  }
  const exportActive = () => (tab === "users" ? downloadCsv() : tab === "payments" ? downloadPaymentsCsv() : undefined);
  const [approvingId, setApprovingId] = useState("");

  async function handleApproveEmail(id) {
    if (!window.confirm("Approve and send payment confirmation email to this student now?")) return;
    setApprovingId(id);
    setErr("");
    try {
      const res = await fetch(`${API_BASE}/api/payment/enrollments/${id}/approve-email`, {
        method: "POST",
        headers: { "x-admin-token": token },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to approve email");
      setPayments((prev) =>
        prev.map((p) => (p._id === id ? { ...p, confirmationEmailSent: true, emailApproved: true } : p))
      );
      alert(data.message || "Payment confirmation email sent successfully!");
    } catch (e) {
      alert(e.message || "Approval failed");
    } finally {
      setApprovingId("");
    }
  }

  function logout() {
    sessionStorage.removeItem(TOKEN_STORAGE);
    setToken(""); setAuthed(false);
    setStep("key"); setAdminKey(""); setEnteringKey(""); setEnteringOtp(""); setDevCode("");
    setChallengeToken(""); setEnteringSecondary(""); setShowSecondary(false); setEnteringOtp2(""); setDevCode2("");
    setUsers([]); setTotal(0); setErr("");
    setPayments([]); setPayTotal(0); setPayLoaded(false); setTab("overview"); setSidebarOpen(false);
  }

  const q = norm(search);
  const filtered = users.filter((u) =>
    !q ||
    fuzzyMatch(u.name, q) ||
    fuzzyMatch(u.email, q) ||
    fuzzyMatch(u.phone, q) ||
    fuzzyMatch(u.coaching, q)
  );
  const filteredPayments = payments.filter((p) =>
    !q ||
    fuzzyMatch(p.name, q) ||
    fuzzyMatch(p.email, q) ||
    fuzzyMatch(p.phone, q) ||
    fuzzyMatch(p.planLabel, q) ||
    fuzzyMatch(p.plan, q)
  );
  const revenue = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  // ── STEALTH LOGIN GATE (zero info leak) ──────────────────────────
  if (!authed) {
    return (
      <div className="adm-suite-root" style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: "40px 16px",
        background: "radial-gradient(ellipse at 50% 15%, rgba(255, 105, 61, 0.05) 0%, transparent 60%), #f8fafc",
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
      }}>
        <style>{`
          @keyframes admSpin { to { transform: rotate(360deg); } }
          @keyframes admPulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.45; transform: scale(0.96); } }
        `}</style>
        <div style={{
          maxWidth: 420,
          width: "100%",
          background: "#ffffff",
          borderRadius: 24,
          padding: "44px 36px 36px",
          boxShadow: "0 20px 50px -12px rgba(15, 23, 42, 0.08), 0 0 0 1px rgba(15, 23, 42, 0.05)",
          position: "relative",
          zIndex: 1,
        }}>
          {/* Minimal Icon and Title */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", marginBottom: 28 }}>
            <div style={{
              width: 58,
              height: 58,
              borderRadius: 18,
              background: "linear-gradient(135deg, rgba(255,105,61,0.1), rgba(249,115,22,0.04))",
              display: "grid",
              placeItems: "center",
              marginBottom: 16,
              border: "1.5px solid rgba(255,105,61,0.18)",
              boxShadow: "0 6px 16px rgba(0,0,0,0.03)",
            }}>
              <Lock size={26} color={ORANGE} />
            </div>
            <h2 style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, color: "#0f172a", fontSize: "1.55rem", margin: 0, letterSpacing: -0.5 }}>
              CampusPoint Admin
            </h2>
            <p style={{ color: "#64748b", fontSize: 13.5, marginTop: 6, marginBottom: 0, lineHeight: 1.4 }}>
              {step === "key" && "Enter authorization key to continue"}
              {step === "otp" && "Enter the 6-digit verification code"}
              {step === "secondary" && "Security check: enter authorization key"}
              {step === "otp2" && "Enter the 6-digit verification code"}
            </p>
          </div>

          {/* ═══ STEP 1: Primary Key ═══ */}
          {step === "key" && (
            <>
              <div style={{ position: "relative", marginBottom: 18 }}>
                <KeyRound size={18} style={{ position: "absolute", left: 16, top: "50%", transform: "translateY(-50%)", color: "#94a3b8", pointerEvents: "none" }} />
                <input
                  type={showKey ? "text" : "password"}
                  placeholder="Enter security key"
                  value={enteringKey}
                  onChange={(e) => setEnteringKey(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && enteringKey && !busy) requestOtp(enteringKey); }}
                  autoFocus
                  style={{
                    width: "100%", paddingLeft: 46, paddingRight: 46, height: 52,
                    borderRadius: 14, border: "1.5px solid #e2e8f0", fontSize: 15,
                    outline: "none", boxSizing: "border-box", fontFamily: "inherit",
                    transition: "all .2s ease",
                    background: "#ffffff",
                    color: "#0f172a",
                  }}
                  onFocus={(e) => { e.target.style.borderColor = ORANGE; e.target.style.boxShadow = "0 0 0 3px rgba(255,105,61,0.15)"; }}
                  onBlur={(e) => { e.target.style.borderColor = "#e2e8f0"; e.target.style.boxShadow = "none"; }}
                />
                <button
                  type="button"
                  onClick={() => setShowKey(!showKey)}
                  tabIndex={-1}
                  style={{
                    position: "absolute", right: 14, top: "50%", transform: "translateY(-50%)",
                    background: "none", border: "none", color: "#94a3b8", cursor: "pointer",
                    padding: 4, display: "flex", alignItems: "center", justifyContent: "center",
                  }}
                  title={showKey ? "Hide key" : "Show key"}
                >
                  {showKey ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <button
                disabled={busy || !enteringKey}
                onClick={() => requestOtp(enteringKey)}
                style={{
                  background: "linear-gradient(135deg, #FF693D 0%, #ea580c 100%)",
                  color: "#fff", width: "100%", border: "none",
                  height: 52, borderRadius: 14, fontWeight: 700, fontSize: 15,
                  cursor: busy || !enteringKey ? "not-allowed" : "pointer",
                  opacity: busy || !enteringKey ? 0.6 : 1, transition: "all .2s ease",
                  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
                  boxShadow: "0 6px 18px rgba(255,105,61,0.28)",
                }}
              >
                {busy ? (
                  <>
                    <RefreshCw size={17} style={{ animation: "admSpin 1s linear infinite" }} />
                    Verifying...
                  </>
                ) : (
                  <>
                    Continue <ArrowRight size={17} />
                  </>
                )}
              </button>
            </>
          )}

          {/* ═══ STEP 2: OTP #1 ═══ */}
          {step === "otp" && (
            <>
              <div style={{ position: "relative", marginBottom: 18 }}>
                <input
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="••••••"
                  value={enteringOtp}
                  onChange={(e) => setEnteringOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  onKeyDown={(e) => { if (e.key === "Enter" && enteringOtp.length === 6 && !busy) verifyOtp(enteringOtp); }}
                  autoFocus
                  style={{
                    width: "100%", height: 56, textAlign: "center",
                    borderRadius: 14, border: "1.5px solid #e2e8f0", fontSize: 26,
                    letterSpacing: 10, fontWeight: 800, outline: "none", boxSizing: "border-box",
                    fontFamily: "monospace", transition: "all .2s ease",
                    background: "#ffffff", color: "#0f172a",
                  }}
                  onFocus={(e) => { e.target.style.borderColor = "#2563eb"; e.target.style.boxShadow = "0 0 0 3px rgba(37,99,235,0.15)"; }}
                  onBlur={(e) => { e.target.style.borderColor = "#e2e8f0"; e.target.style.boxShadow = "none"; }}
                />
              </div>
              {devCode && (
                <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10, padding: "8px 12px", marginBottom: 14, color: "#92400e", fontSize: 13, textAlign: "center" }}>
                  Dev mode code: <strong>{devCode}</strong>
                </div>
              )}
              <button
                disabled={busy || enteringOtp.length !== 6}
                onClick={() => verifyOtp(enteringOtp)}
                style={{
                  background: "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
                  color: "#fff", width: "100%", border: "none",
                  height: 52, borderRadius: 14, fontWeight: 700, fontSize: 15,
                  cursor: busy || enteringOtp.length !== 6 ? "not-allowed" : "pointer",
                  opacity: busy || enteringOtp.length !== 6 ? 0.6 : 1, transition: "all .2s ease",
                  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
                  boxShadow: "0 6px 18px rgba(37,99,235,0.28)",
                }}
              >
                {busy ? (
                  <>
                    <RefreshCw size={17} style={{ animation: "admSpin 1s linear infinite" }} />
                    Verifying...
                  </>
                ) : (
                  <>
                    Verify Code <ArrowRight size={17} />
                  </>
                )}
              </button>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16 }}>
                <button
                  type="button"
                  onClick={() => { setStep("key"); setErr(""); setDevCode(""); }}
                  disabled={busy}
                  style={{ background: "none", border: "none", color: "#64748b", fontSize: 13, cursor: "pointer", fontWeight: 600 }}
                >
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={() => requestOtp(adminKey)}
                  disabled={busy}
                  style={{ background: "none", border: "none", color: ORANGE, fontSize: 13, cursor: "pointer", fontWeight: 700 }}
                >
                  Resend code
                </button>
              </div>
            </>
          )}

          {/* ═══ STEP 3: Secondary Key ═══ */}
          {step === "secondary" && (
            <>
              <div style={{ position: "relative", marginBottom: 18 }}>
                <Lock size={18} style={{ position: "absolute", left: 16, top: "50%", transform: "translateY(-50%)", color: "#94a3b8", pointerEvents: "none" }} />
                <input
                  type={showSecondary ? "text" : "password"}
                  placeholder="Enter confirmation key"
                  value={enteringSecondary}
                  onChange={(e) => setEnteringSecondary(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && enteringSecondary && !busy) verifySecondary(enteringSecondary); }}
                  autoFocus
                  style={{
                    width: "100%", paddingLeft: 46, paddingRight: 46, height: 52,
                    borderRadius: 14, border: "1.5px solid #e2e8f0", fontSize: 15,
                    outline: "none", boxSizing: "border-box", fontFamily: "inherit",
                    transition: "all .2s ease",
                    background: "#ffffff",
                    color: "#0f172a",
                  }}
                  onFocus={(e) => { e.target.style.borderColor = "#8b5cf6"; e.target.style.boxShadow = "0 0 0 3px rgba(139,92,246,0.15)"; }}
                  onBlur={(e) => { e.target.style.borderColor = "#e2e8f0"; e.target.style.boxShadow = "none"; }}
                />
                <button
                  type="button"
                  onClick={() => setShowSecondary(!showSecondary)}
                  tabIndex={-1}
                  style={{
                    position: "absolute", right: 14, top: "50%", transform: "translateY(-50%)",
                    background: "none", border: "none", color: "#94a3b8", cursor: "pointer",
                    padding: 4, display: "flex", alignItems: "center", justifyContent: "center",
                  }}
                  title={showSecondary ? "Hide key" : "Show key"}
                >
                  {showSecondary ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <button
                disabled={busy || !enteringSecondary}
                onClick={() => verifySecondary(enteringSecondary)}
                style={{
                  background: "linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)",
                  color: "#fff", width: "100%", border: "none",
                  height: 52, borderRadius: 14, fontWeight: 700, fontSize: 15,
                  cursor: busy || !enteringSecondary ? "not-allowed" : "pointer",
                  opacity: busy || !enteringSecondary ? 0.6 : 1, transition: "all .2s ease",
                  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
                  boxShadow: "0 6px 18px rgba(139,92,246,0.28)",
                }}
              >
                {busy ? (
                  <>
                    <RefreshCw size={17} style={{ animation: "admSpin 1s linear infinite" }} />
                    Verifying...
                  </>
                ) : (
                  <>
                    Continue <ArrowRight size={17} />
                  </>
                )}
              </button>
            </>
          )}

          {/* ═══ STEP 4: OTP #2 (Strict 30-Second Window) ═══ */}
          {step === "otp2" && (
            <>
              {/* Live countdown timer */}
              <div style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 7,
                marginBottom: 16,
                padding: "8px 14px",
                borderRadius: 12,
                background: countdown <= 10 ? "#fef2f2" : "#f0fdf4",
                border: countdown <= 10 ? "1.5px solid #fecaca" : "1.5px solid #bbf7d0",
                color: countdown <= 10 ? "#dc2626" : "#16a34a",
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: -0.2,
                transition: "all .3s ease",
              }}>
                <Clock size={15} style={{ animation: countdown <= 10 ? "admPulse 1s ease-in-out infinite" : "none" }} />
                <span>Security window: <strong style={{ fontVariantNumeric: "tabular-nums" }}>{countdown}s</strong> remaining</span>
              </div>
              <div style={{ position: "relative", marginBottom: 18 }}>
                <input
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="••••••"
                  value={enteringOtp2}
                  onChange={(e) => setEnteringOtp2(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  onKeyDown={(e) => { if (e.key === "Enter" && enteringOtp2.length === 6 && !busy) completeLogin(enteringOtp2); }}
                  autoFocus
                  style={{
                    width: "100%", height: 56, textAlign: "center",
                    borderRadius: 14, border: "1.5px solid #e2e8f0", fontSize: 26,
                    letterSpacing: 10, fontWeight: 800, outline: "none", boxSizing: "border-box",
                    fontFamily: "monospace", transition: "all .2s ease",
                    background: "#ffffff", color: "#0f172a",
                  }}
                  onFocus={(e) => { e.target.style.borderColor = "#059669"; e.target.style.boxShadow = "0 0 0 3px rgba(5,150,105,0.15)"; }}
                  onBlur={(e) => { e.target.style.borderColor = "#e2e8f0"; e.target.style.boxShadow = "none"; }}
                />
              </div>
              {devCode2 && (
                <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10, padding: "8px 12px", marginBottom: 14, color: "#92400e", fontSize: 13, textAlign: "center" }}>
                  Dev mode code: <strong>{devCode2}</strong>
                </div>
              )}
              <button
                disabled={busy || enteringOtp2.length !== 6}
                onClick={() => completeLogin(enteringOtp2)}
                style={{
                  background: "linear-gradient(135deg, #059669 0%, #047857 100%)",
                  color: "#fff", width: "100%", border: "none",
                  height: 52, borderRadius: 14, fontWeight: 700, fontSize: 15,
                  cursor: busy || enteringOtp2.length !== 6 ? "not-allowed" : "pointer",
                  opacity: busy || enteringOtp2.length !== 6 ? 0.6 : 1, transition: "all .2s ease",
                  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
                  boxShadow: "0 6px 18px rgba(5,150,105,0.28)",
                }}
              >
                {busy ? (
                  <>
                    <RefreshCw size={17} style={{ animation: "admSpin 1s linear infinite" }} />
                    Verifying...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={18} /> Sign In
                  </>
                )}
              </button>
            </>
          )}

          {/* Security Alert / Error Box */}
          {err && (
            <div style={{
              background: "#fef2f2",
              border: "1px solid #fecaca",
              borderRadius: 12,
              padding: "12px 14px",
              marginTop: 18,
              color: "#991b1b",
              fontSize: 13,
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
              textAlign: "left",
              lineHeight: 1.45,
            }}>
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} color="#dc2626" />
              <div>
                <div style={{ fontWeight: 800, marginBottom: 2 }}>Access Denied</div>
                <div>{err}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── DASHBOARD ─────────────────────────────────────────────────
  const primaryAdminEmail = "Super Admin";

  const NAV_GROUPS = [
    {
      title: "Analytics & Telemetry",
      items: [
        { k: "overview", label: "Overview", icon: LayoutDashboard },
        { k: "mentor-tracking", label: "Mentor Tracking", icon: LineChart, badge: "Live" },
      ],
    },
    {
      title: "Platform Management",
      items: [
        { k: "mentors", label: "Mentors", icon: GraduationCap },
        { k: "users", label: "Students", icon: Users, count: total },
        { k: "payments", label: "Payments", icon: CreditCard, count: payTotal },
        { k: "payments-enrollments", label: "Payments & Enrollments", icon: ShieldCheck, badge: "Access" },
        { k: "payment-tracker", label: "Payment Tracker", icon: NotebookPen, badge: "Notes" },
      ],
    },
    {
      title: "Academics & Content",
      items: [
        { k: "cbt", label: "CBT Test Studio", icon: BookOpen, badge: "CBT" },
        { k: "community", label: "Community", icon: MessagesSquare },
        { k: "coupons", label: "Coupons", icon: Tag },
      ],
    },
  ];

  const TAB_LABELS = {
    "overview": "Overview & Business Pulse",
    "mentor-tracking": "Mentor Analytics & Tracking",
    "mentors": "Mentor Accounts & Students",
    "users": "Student User Directory",
    "payments": "Payments & Approvals",
    "payments-enrollments": "Payments & Enrollments",
    "payment-tracker": "Payment Distribution & Expense Notepad",
    "cbt": "CBT Question Bank, Tests & Mentor Codes",
    "community": "Community Moderation",
    "coupons": "Discount Coupons",
  };

  return (
    <div
      className="adm-suite-root"
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        overflow: "hidden",
        background: "#f8fafc",
        position: "relative",
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      <style>{`
        /* Invisible scrollbar: keeps smooth scrolling effect without visible orange bar */
        html.dashboard-invisible-scrollbar,
        html.dashboard-invisible-scrollbar body,
        html.dashboard-invisible-scrollbar *,
        .adm-suite-root,
        .adm-suite-root * {
          scrollbar-width: none !important;
          -ms-overflow-style: none !important;
        }
        html.dashboard-invisible-scrollbar::-webkit-scrollbar,
        html.dashboard-invisible-scrollbar body::-webkit-scrollbar,
        html.dashboard-invisible-scrollbar *::-webkit-scrollbar,
        .adm-suite-root::-webkit-scrollbar,
        .adm-suite-root *::-webkit-scrollbar {
          display: none !important;
          width: 0 !important;
          height: 0 !important;
          background: transparent !important;
        }

        /* ── GLOBAL ADMIN TYPOGRAPHY (MATCHING STUDENT DASHBOARD COMPACT SCALE) ── */
        .adm-suite-root {
          font-size: 11.5px !important;
          line-height: 1.45 !important;
        }
        .adm-suite-root h1 {
          font-size: 1.25rem !important;
          letter-spacing: -0.3px;
        }
        .adm-suite-root h2 {
          font-size: 1.12rem !important;
          letter-spacing: -0.2px;
        }
        .adm-suite-root h3 {
          font-size: 0.92rem !important;
          letter-spacing: -0.15px;
        }
        .adm-suite-root h4 {
          font-size: 0.82rem !important;
        }
        .adm-suite-root input,
        .adm-suite-root select,
        .adm-suite-root textarea {
          font-size: 11.5px !important;
        }
        .adm-suite-root table {
          font-size: 11px !important;
        }
        .adm-suite-root th {
          font-size: 9.5px !important;
          letter-spacing: 0.4px;
        }
        .adm-suite-root td {
          font-size: 11px !important;
        }

        @keyframes admUp { from { opacity:0; transform: translateY(10px); } to { opacity:1; transform: none; } }
        @keyframes admSpin { to { transform: rotate(360deg); } }
        .adm-fade { animation: admUp .3s cubic-bezier(.4,0,.2,1) both; }
        .adm-sidebar {
          width: ${sidebarCollapsed ? "68px" : "260px"};
          background: #ffffff;
          display: flex;
          flex-direction: column;
          flex-shrink: 0;
          transition: width 0.2s cubic-bezier(0.16, 1, 0.3, 1);
          box-sizing: border-box;
          overflow: hidden;
          position: relative;
          z-index: 20;
        }

        .adm-nav-side-btn {
          display: flex;
          align-items: center;
          gap: 10px;
          width: 100%;
          padding: 7px 11px;
          border-radius: 8px;
          border: 1px solid transparent;
          cursor: pointer;
          text-align: left;
          background: transparent;
          color: #475569;
          font-size: 11.5px;
          font-weight: 600;
          transition: all 0.15s ease;
          box-sizing: border-box;
        }
        .adm-nav-side-btn:hover {
          background: #f8fafc;
          color: #0f172a;
        }
        .adm-nav-side-btn.active {
          background: #fff7ed;
          color: ${ORANGE};
          border-color: rgba(255, 105, 61, 0.22);
          font-weight: 700;
          box-shadow: 0 1px 3px rgba(255, 105, 61, 0.06);
        }

        /* DESKTOP (min-width: 901px) */
        @media (min-width: 901px) {
          .adm-mobile-topbar {
            display: none !important;
          }
          .adm-sidebar {
            position: static !important;
            transform: none !important;
            box-shadow: none !important;
            display: flex !important;
            height: 100% !important;
            border-right: 1px solid #e2e8f0 !important;
            border-left: none !important;
          }
          .adm-mobile-close-btn {
            display: none !important;
          }
          .desktop-sidebar-toggle-btn {
            display: grid !important;
          }
        }

        /* MOBILE (max-width: 900px) */
        @media (max-width: 900px) {
          .adm-mobile-topbar {
            display: flex !important;
          }
          .adm-sidebar {
            position: fixed !important;
            top: 0 !important;
            right: 0 !important;
            left: auto !important;
            bottom: 0 !important;
            height: 100% !important;
            height: 100dvh !important;
            height: -webkit-fill-available !important;
            max-height: 100dvh !important;
            width: min(320px, 86vw) !important;
            box-shadow: -8px 0 32px rgba(15,23,42,0.18) !important;
            border-left: 1px solid #e2e8f0 !important;
            border-right: none !important;
            z-index: 1200 !important;
            display: flex !important;
            flex-direction: column !important;
            overflow: hidden !important;
            transition: transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), visibility 0.28s !important;
            will-change: transform;
            -webkit-backface-visibility: hidden;
            backface-visibility: hidden;
            box-sizing: border-box !important;
          }
          .adm-sidebar.closed {
            transform: translate3d(100%, 0, 0) !important;
            visibility: hidden !important;
            pointer-events: none !important;
          }
          .adm-sidebar.open {
            transform: translate3d(0, 0, 0) !important;
            visibility: visible !important;
            pointer-events: auto !important;
          }
          .adm-mobile-close-btn {
            display: grid !important;
            place-items: center;
          }
          .desktop-sidebar-toggle-btn {
            display: none !important;
          }
        }

        .adm-main-scroll {
          overflow-x: hidden !important;
          min-width: 0 !important;
          width: 100% !important;
          max-width: 100% !important;
        }
        .adm-workspace-layout {
          overflow-x: hidden !important;
          min-width: 0 !important;
          width: 100% !important;
          max-width: 100% !important;
        }
        .adm-content-area {
          padding: 20px clamp(1rem, 2.5vw, 2.2rem) 80px;
          flex: 1;
          max-width: 1400px;
          min-width: 0;
          margin: 0 auto;
          width: 100%;
          box-sizing: border-box;
        }
        @media (max-width: 640px) {
          .adm-content-area {
            padding: 14px 12px 60px !important;
            max-width: 100% !important;
            width: 100% !important;
            box-sizing: border-box !important;
          }
        }
      `}</style>

      {/* ── MOBILE TOP BAR (TOP LEFT BRAND + TOP RIGHT HAMBURGER, ONLY ON SCREENS <= 900px) ── */}
      <header
        className="adm-mobile-topbar"
        style={{
          height: 56,
          width: "100%",
          background: "#ffffff",
          borderBottom: "1px solid #e2e8f0",
          padding: "0 16px",
          boxSizing: "border-box",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexShrink: 0,
          zIndex: 1000,
        }}
      >
        {/* Top Left: Logo + Brand Name */}
        <Link
          to="/"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 9,
            textDecoration: "none",
          }}
        >
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: "50%",
              background: ORANGE,
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
              boxShadow: "0 2px 6px rgba(255,105,61,0.25)",
            }}
          >
            <span
              style={{
                color: "#fff",
                fontFamily: "'DM Sans', sans-serif",
                fontWeight: 700,
                fontSize: 12,
                lineHeight: 1,
              }}
            >
              CP
            </span>
          </span>
          <span
            style={{
              fontFamily: "'DM Sans', sans-serif",
              fontWeight: 800,
              fontSize: 16,
              color: "#0f172a",
              letterSpacing: "-0.01em",
              whiteSpace: "nowrap",
            }}
          >
            Campus Point
          </span>
        </Link>

        {/* Top Right: Hamburger Sign */}
        <button
          onClick={() => setSidebarOpen((prev) => !prev)}
          aria-label={sidebarOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={sidebarOpen}
          style={{
            width: 40,
            height: 40,
            borderRadius: 8,
            border: "1px solid #e2e8f0",
            background: sidebarOpen ? "#fff7ed" : "#ffffff",
            display: "grid",
            placeItems: "center",
            cursor: "pointer",
            color: sidebarOpen ? ORANGE : "#0f172a",
            boxShadow: "0 1px 3px rgba(15,23,42,0.04)",
            transition: "all 0.15s ease",
          }}
        >
          {sidebarOpen ? <X size={20} /> : <Menu size={22} />}
        </button>
      </header>

      {/* ── WORKSPACE LAYOUT (ROW: SIDEBAR ON LEFT / DESKTOP, MAIN SCROLL ON RIGHT) ── */}
      <div
        className="adm-workspace-layout"
        style={{
          display: "flex",
          flexDirection: "row",
          flex: 1,
          minHeight: 0,
          overflow: "hidden",
          width: "100%",
          position: "relative",
        }}
      >
        {/* ── MOBILE BACKDROP OVERLAY ── */}
        <div
          onClick={() => setSidebarOpen(false)}
          aria-hidden={!sidebarOpen}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15,23,42,0.48)",
            backdropFilter: "blur(4px)",
            WebkitBackdropFilter: "blur(4px)",
            zIndex: 1199,
            touchAction: "none",
            opacity: sidebarOpen ? 1 : 0,
            visibility: sidebarOpen ? "visible" : "hidden",
            pointerEvents: sidebarOpen ? "auto" : "none",
            transition: "opacity 0.28s cubic-bezier(0.16, 1, 0.3, 1), visibility 0.28s",
          }}
        />

        {/* ── SIDE PANEL (OPENS FROM RIGHT ON MOBILE, LEFT ON DESKTOP) ── */}
        <aside className={`adm-sidebar ${sidebarOpen ? "open" : "closed"} cp-custom-scroll`}>
          {/* ── TOP HEADER OF SIDEBAR ── */}
          <div
            style={{
              height: 56,
              padding: sidebarCollapsed ? "0" : "0 14px",
              display: "flex",
              alignItems: "center",
              justifyContent: sidebarCollapsed ? "center" : "space-between",
              flexShrink: 0,
              borderBottom: "1px solid #f1f5f9",
            }}
          >
            {sidebarCollapsed ? (
              <button
                onClick={toggleSidebar}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 8,
                  border: "none",
                  background: "transparent",
                  color: "#64748b",
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = "#fff7ed"; e.currentTarget.style.color = ORANGE; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "#64748b"; }}
                title="Expand sidebar"
              >
                <PanelLeftOpen size={18} />
              </button>
            ) : (
              <>
                <Link
                  to="/"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 9,
                    textDecoration: "none",
                    minWidth: 0,
                  }}
                  title="Campus Point Home"
                >
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: "50%",
                      background: ORANGE,
                      display: "grid",
                      placeItems: "center",
                      flexShrink: 0,
                      boxShadow: "0 2px 6px rgba(255,105,61,0.25)",
                    }}
                  >
                    <span style={{ color: "#fff", fontFamily: "'DM Sans', sans-serif", fontWeight: 700, fontSize: 11, lineHeight: 1 }}>
                      CP
                    </span>
                  </span>
                  <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                    <span style={{ fontFamily: "'DM Sans', sans-serif", fontWeight: 800, fontSize: 12.5, color: "#0f172a", lineHeight: 1.2 }}>
                      Campus Point
                    </span>
                    <span style={{ fontSize: 9.5, fontWeight: 700, color: ORANGE, letterSpacing: "0.02em", whiteSpace: "nowrap" }}>
                      Admin Console
                    </span>
                  </div>
                </Link>

                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <button
                    onClick={toggleSidebar}
                    className="desktop-sidebar-toggle-btn"
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 6,
                      border: "none",
                      background: "transparent",
                      color: "#64748b",
                      display: "grid",
                      placeItems: "center",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = "#f1f5f9"; e.currentTarget.style.color = "#0f172a"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "#64748b"; }}
                    title="Collapse sidebar"
                  >
                    <PanelLeftClose size={17} />
                  </button>

                  <button
                    onClick={() => setSidebarOpen(false)}
                    className="adm-mobile-close-btn"
                    style={{
                      width: 32,
                      height: 32,
                      background: "#f1f5f9",
                      border: "none",
                      color: "#475569",
                      cursor: "pointer",
                      borderRadius: 8,
                      placeItems: "center",
                      transition: "all 0.15s ease",
                    }}
                    title="Close menu"
                  >
                    <X size={18} />
                  </button>
                </div>
              </>
            )}
          </div>

          {/* ── MIDDLE: NAVIGATION LIST ── */}
          {sidebarCollapsed ? (
            /* Collapsed: Centered icon rail with tooltips (ChatGPT style) */
            <div style={{ padding: "12px 0", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, flex: 1, overflowY: "auto" }}>
              {NAV_GROUPS.flatMap((g) => g.items).map((item) => {
                const active = tab === item.k;
                const Icon = item.icon;
                return (
                  <button
                    key={item.k}
                    onClick={() => switchTab(item.k)}
                    title={item.label}
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 10,
                      border: active ? "1.5px solid rgba(255,105,61,0.35)" : "1px solid transparent",
                      background: active ? "#fff7ed" : "transparent",
                      color: active ? ORANGE : "#64748b",
                      display: "grid",
                      placeItems: "center",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                      position: "relative",
                    }}
                    onMouseEnter={(e) => {
                      if (!active) {
                        e.currentTarget.style.background = "#f8fafc";
                        e.currentTarget.style.color = "#0f172a";
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!active) {
                        e.currentTarget.style.background = "transparent";
                        e.currentTarget.style.color = "#64748b";
                      }
                    }}
                  >
                    <Icon size={19} color={active ? ORANGE : "currentColor"} />
                    {item.count !== undefined && item.count > 0 && (
                      <span
                        style={{
                          position: "absolute",
                          top: 4,
                          right: 4,
                          width: 6,
                          height: 6,
                          borderRadius: "50%",
                          background: ORANGE,
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            /* Expanded: Categories with items, icons, badges */
            <div
              className="cp-custom-scroll"
              style={{
                padding: "14px 10px",
                flex: "1 1 0px",
                minHeight: 0,
                overflowY: "auto",
                overflowX: "hidden",
                overscrollBehavior: "contain",
                WebkitOverflowScrolling: "touch",
                display: "flex",
                flexDirection: "column",
                gap: 16,
              }}
            >
              {NAV_GROUPS.map((group, gi) => (
                <div key={gi} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <div
                    style={{
                      fontSize: 9.5,
                      fontWeight: 800,
                      color: "#94a3b8",
                      textTransform: "uppercase",
                      letterSpacing: 0.8,
                      padding: "0 10px 4px",
                    }}
                  >
                    {group.title}
                  </div>
                  {group.items.map((item) => {
                    const active = tab === item.k;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.k}
                        onClick={() => {
                          switchTab(item.k);
                          setSidebarOpen(false);
                        }}
                        className={`adm-nav-side-btn ${active ? "active" : ""}`}
                      >
                        <Icon size={16} color={active ? ORANGE : "#64748b"} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ lineHeight: 1.25 }}>{item.label}</div>
                        </div>
                        {item.count !== undefined && (
                          <span
                            style={{
                              background: active ? "rgba(255,105,61,0.15)" : "#f1f5f9",
                              color: active ? ORANGE : "#64748b",
                              fontSize: 10,
                              fontWeight: 700,
                              padding: "1px 6px",
                              borderRadius: 20,
                            }}
                          >
                            {item.count}
                          </span>
                        )}
                        {item.badge && (
                          <span
                            style={{
                              background: active ? ORANGE : "#eff6ff",
                              color: active ? "#ffffff" : "#2563eb",
                              fontSize: 9.5,
                              fontWeight: 800,
                              padding: "1px 5px",
                              borderRadius: 4,
                            }}
                          >
                            {item.badge}
                          </span>
                        )}
                        {active && !item.count && !item.badge && (
                          <span style={{ width: 5, height: 5, borderRadius: "50%", background: ORANGE }} />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}

          {/* ── BOTTOM AREA: Admin Profile & Sign Out ── */}
          {sidebarCollapsed ? (
            /* Collapsed: Avatar + Sign Out Icon button in the bottom */
            <div style={{ padding: "12px 0 16px", borderTop: "1px solid #f1f5f9", background: "#ffffff", flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              <div
                title={`Admin (${primaryAdminEmail})`}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: "50%",
                  background: `${ORANGE}18`,
                  color: ORANGE,
                  display: "grid",
                  placeItems: "center",
                  fontWeight: 800,
                  fontSize: 13,
                  flexShrink: 0,
                  border: `1.5px solid ${ORANGE}30`,
                  cursor: "pointer",
                }}
              >
                A
              </div>

              <button
                onClick={logout}
                title="Sign Out of Console"
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  border: "1px solid #e2e8f0",
                  background: "#f8fafc",
                  color: "#64748b",
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.color = "#dc2626";
                  e.currentTarget.style.borderColor = "#fca5a5";
                  e.currentTarget.style.background = "#fef2f2";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.color = "#64748b";
                  e.currentTarget.style.borderColor = "#e2e8f0";
                  e.currentTarget.style.background = "#f8fafc";
                }}
              >
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            /* Expanded: Admin Profile Card + Sign Out Button */
            <div
              style={{
                padding: "12px 14px max(32px, calc(env(safe-area-inset-bottom, 16px) + 16px))",
                borderTop: "1px solid #f1f5f9",
                background: "#ffffff",
                flexShrink: 0,
                display: "flex",
                flexDirection: "column",
                gap: 10,
                boxSizing: "border-box",
                width: "100%",
                zIndex: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "2px 0", minWidth: 0 }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: "50%",
                    background: `${ORANGE}18`,
                    color: ORANGE,
                    display: "grid",
                    placeItems: "center",
                    fontWeight: 800,
                    fontSize: 12,
                    flexShrink: 0,
                    border: `1.5px solid ${ORANGE}30`,
                  }}
                >
                  A
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: 12, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    Platform Admin
                  </div>
                  <div style={{ fontSize: 10.5, color: "#64748b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={primaryAdminEmail}>
                    {primaryAdminEmail}
                  </div>
                </div>
              </div>

              <button
                onClick={logout}
                style={{
                  width: "100%",
                  padding: "8px 12px",
                  borderRadius: 8,
                  border: "1px solid #e2e8f0",
                  background: "#f8fafc",
                  color: "#475569",
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 7,
                  transition: "all .15s ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.color = "#dc2626";
                  e.currentTarget.style.borderColor = "#fca5a5";
                  e.currentTarget.style.background = "#fef2f2";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.color = "#475569";
                  e.currentTarget.style.borderColor = "#e2e8f0";
                  e.currentTarget.style.background = "#f8fafc";
                }}
                title="Sign Out of Console"
              >
                <LogOut size={15} />
                <span>Sign Out of Console</span>
              </button>
            </div>
          )}
        </aside>

        {/* ── MAIN CONTENT AREA (FULL WIDTH) ─────────────────────────── */}
        <div
          className="adm-main-scroll cp-custom-scroll"
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            minWidth: 0,
            overflowY: "auto",
            overflowX: "hidden",
            boxSizing: "border-box",
          }}
        >
          {/* Viewport Content */}
          <main className="adm-content-area">
          <div className="adm-fade">
            {tab === "overview" ? (
              <AdminOverview adminToken={token} onNavigateTab={switchTab} />
            ) : tab === "cbt" ? (
              <AdminCBT adminToken={token} />
            ) : tab === "mentor-tracking" ? (
              <MentorTracking adminToken={token} />
            ) : tab === "community" ? (
              <CommunityModeration token={token} />
            ) : tab === "mentors" ? (
              <Mentors token={token} />
            ) : tab === "coupons" ? (
              <CouponManager token={token} />
            ) : tab === "payments-enrollments" ? (
              <PaymentsEnrollmentsManager adminToken={token} />
            ) : tab === "payment-tracker" ? (
              <PaymentTracker adminToken={token} />
            ) : tab === "users" ? (
              <>
                {/* Users Stat Cards */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: 12, marginBottom: 18 }}>
                  <div style={{ background: "#ffffff", borderRadius: 12, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, border: "1px solid #e2e8f0", boxShadow: "0 1px 4px rgba(15,23,42,.02)" }}>
                    <div style={{ width: 36, height: 36, borderRadius: 8, background: `${ORANGE}15`, display: "grid", placeItems: "center" }}>
                      <Users size={18} color={ORANGE} />
                    </div>
                    <div>
                      <div style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, fontSize: 19, color: "#0f172a", lineHeight: 1 }}>{total}</div>
                      <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 3, fontWeight: 500 }}>Total Student Signups</div>
                    </div>
                  </div>

                  <div style={{ background: "#ffffff", borderRadius: 12, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, border: "1px solid #e2e8f0", boxShadow: "0 1px 4px rgba(15,23,42,.02)" }}>
                    <div style={{ width: 36, height: 36, borderRadius: 8, background: "#f0fdf4", display: "grid", placeItems: "center" }}>
                      <Calendar size={18} color="#16a34a" />
                    </div>
                    <div>
                      <div style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, fontSize: 19, lineHeight: 1, color: "#0f172a" }}>
                        {users.filter(u => {
                          const d = new Date(u.createdAt);
                          const now = new Date();
                          return d.toDateString() === now.toDateString();
                        }).length}
                      </div>
                      <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 3, fontWeight: 500 }}>Joined Today</div>
                    </div>
                  </div>

                  <div style={{ background: "#ffffff", borderRadius: 12, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, border: "1px solid #e2e8f0", boxShadow: "0 1px 4px rgba(15,23,42,.02)" }}>
                    <div style={{ width: 36, height: 36, borderRadius: 8, background: `${ORANGE}15`, display: "grid", placeItems: "center" }}>
                      <Clock size={18} color={ORANGE} />
                    </div>
                    <div>
                      <div style={{ fontFamily: "Sora, sans-serif", fontWeight: 800, fontSize: 19, lineHeight: 1, color: "#0f172a" }}>
                        {users.filter(u => {
                          const d = new Date(u.lastLogin);
                          const now = new Date();
                          return (now - d) < 24 * 60 * 60 * 1000;
                        }).length}
                      </div>
                      <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 3, fontWeight: 500 }}>Active in Last 24h</div>
                    </div>
                  </div>
                </div>

                {/* Users Table */}
                <div style={{ background: "#ffffff", borderRadius: 14, border: "1px solid #f0e9e0", overflow: "hidden", boxShadow: "0 1px 6px rgba(15,23,42,.02)" }}>
                  <div style={{ padding: "12px 16px", borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontWeight: 800, color: "#0f172a", fontSize: 12.5, fontFamily: "Sora, sans-serif" }}>
                        Registered Students Directory
                      </span>
                      <span style={{ background: "#f1f5f9", borderRadius: 12, padding: "2px 7px", fontSize: 10, color: "#475569", fontWeight: 700 }}>
                        {filtered.length}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <input
                        placeholder="Search student by name, phone, email, coaching…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        style={{ height: 32, padding: "0 10px", borderRadius: 7, border: "1.5px solid #cbd5e1", fontSize: 11.5, outline: "none", minWidth: 240, fontFamily: "inherit" }}
                      />
                      <button
                        onClick={downloadCsv}
                        style={{
                          height: 32, padding: "0 12px", borderRadius: 7, border: "1px solid #e2e8f0",
                          background: "#ffffff", color: "#334155", fontSize: 11.5, fontWeight: 700,
                          cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6,
                        }}
                      >
                        <Download size={13} />
                        <span>Export CSV</span>
                      </button>
                    </div>
                  </div>

                  {filtered.length === 0 ? (
                    <div style={{ padding: "40px 20px", textAlign: "center", color: "#94a3b8", fontSize: 12 }}>
                      {search ? "No students match your search." : "No signups yet."}
                    </div>
                  ) : (
                    <div className="cp-custom-scroll" style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", minWidth: 950, borderCollapse: "collapse", fontSize: 11 }}>
                        <thead>
                          <tr style={{ background: "#f8fafc", borderBottom: "1.5px solid #e2e8f0" }}>
                            {["#", "", "Student", "Email", "Phone", "Coaching", "Class", "Joined", "Last Login"].map((h, hi) => (
                              <th key={hi} style={{
                                padding: "8px 12px", textAlign: "left", fontSize: 9.5,
                                fontWeight: 800, color: "#64748b", letterSpacing: ".05em",
                                textTransform: "uppercase", whiteSpace: "nowrap",
                              }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {filtered.map((u, i) => {
                            const isOpen = expanded.has(u._id);
                            return (
                              <Fragment key={u._id}>
                                <tr style={{ borderBottom: isOpen ? "none" : "1px solid #f1f5f9", transition: "background .12s", cursor: "pointer", background: isOpen ? "#f8fafc" : "transparent" }}
                                  onClick={() => toggleRow(u._id)}
                                  onMouseEnter={e => e.currentTarget.style.background = "#f8fafc"}
                                  onMouseLeave={e => e.currentTarget.style.background = isOpen ? "#f8fafc" : "transparent"}
                                >
                                  <td style={{ padding: "9px 12px", fontSize: 10.5, color: "#94a3b8", fontFamily: "monospace", width: 36 }}>
                                    {i + 1}
                                  </td>
                                  <td style={{ padding: "9px 6px", width: 22, color: "#94a3b8" }}>
                                    {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                  </td>
                                  <td style={{ padding: "9px 12px" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                      <div style={{
                                        width: 26, height: 26, borderRadius: "50%", flexShrink: 0,
                                        background: avatarColor(u.name || u.phone),
                                        color: "#fff", display: "grid", placeItems: "center",
                                        fontSize: 11, fontWeight: 800,
                                      }}>
                                        {avatar(u.name, u.phone)}
                                      </div>
                                      <span style={{ fontWeight: 700, color: "#0f172a", fontSize: 11.5 }}>
                                        {u.name || "-"}
                                      </span>
                                    </div>
                                  </td>
                                  <td style={{ padding: "9px 12px" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 5, color: "#475569", fontSize: 11 }}>
                                      <Mail size={11} color="#94a3b8" />
                                      {u.email || "-"}
                                    </div>
                                  </td>
                                  <td style={{ padding: "9px 12px" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 5, color: "#475569", fontSize: 11 }}>
                                      <Phone size={11} color="#94a3b8" />
                                      {u.phone || "-"}
                                    </div>
                                  </td>
                                  <td style={{ padding: "9px 12px", fontSize: 11, color: "#475569" }}>
                                    {u.coaching || <span style={{ color: "#cbd5e1" }}>-</span>}
                                  </td>
                                  <td style={{ padding: "9px 12px", fontSize: 10.5, color: "#0f172a", fontWeight: 700 }}>
                                    <span style={{ background: "#f1f5f9", padding: "1px 6px", borderRadius: 4 }}>
                                      {u.studentClass || "-"}
                                    </span>
                                  </td>
                                  <td style={{ padding: "9px 12px", fontSize: 10.5, color: "#64748b", whiteSpace: "nowrap" }}>
                                    {fmtDate(u.createdAt)}
                                  </td>
                                  <td style={{ padding: "9px 12px" }}>
                                    <span style={{
                                      fontSize: 10.5, color: "#334155",
                                      background: "#f1f5f9", borderRadius: 5,
                                      padding: "2px 6px", whiteSpace: "nowrap", fontWeight: 600,
                                    }}>
                                      {fmtDate(u.lastLogin)}
                                    </span>
                                  </td>
                                </tr>
                                {isOpen && (
                                  <tr style={{ borderBottom: "1px solid #f0f0f0", background: "#fafafa" }}>
                                    <td colSpan={10} style={{ padding: "0 20px 18px 52px" }}>
                                      <div style={{ fontSize: 11, fontWeight: 700, color: "#999", letterSpacing: ".06em", textTransform: "uppercase", marginBottom: 8 }}>
                                        Full document (MongoDB Atlas)
                                      </div>
                                      <pre style={{
                                        margin: 0, padding: "14px 16px", background: "#0d1b3e", color: "#cdd6f4",
                                        borderRadius: 10, fontSize: 12.5, lineHeight: 1.6, overflowX: "auto",
                                        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                                      }}>
                                        {JSON.stringify(u, null, 2)}
                                      </pre>
                                    </td>
                                  </tr>
                                )}
                              </Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                {/* Payments Stat Cards */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: 12, marginBottom: 20 }}>
                  <div className="adm-stat" style={{ background: "linear-gradient(135deg,#1a1d42 0%,#3c2a66 100%)", borderRadius: 14, padding: "14px 18px", color: "#fff", display: "flex", alignItems: "center", gap: 12, boxShadow: "0 4px 14px rgba(60,42,102,.18)" }}>
                    <div style={{ width: 40, height: 40, borderRadius: 10, background: `${ORANGE}33`, display: "grid", placeItems: "center" }}>
                      <CreditCard size={19} color={ORANGE} />
                    </div>
                    <div>
                      <div style={{ fontFamily: "Sora", fontWeight: 800, fontSize: 19, lineHeight: 1 }}>{payTotal}</div>
                      <div style={{ fontSize: 10.5, color: "rgba(255,255,255,.65)", marginTop: 3 }}>Successful payments</div>
                    </div>
                  </div>
                  <div className="adm-stat" style={{ background: "linear-gradient(135deg,#ffffff,#fbf7f2)", borderRadius: 14, padding: "14px 18px", display: "flex", alignItems: "center", gap: 12, border: "1px solid #f0e9e0", boxShadow: "0 2px 10px rgba(13,27,62,.03)" }}>
                    <div style={{ width: 40, height: 40, borderRadius: 10, background: "#f0fdf4", display: "grid", placeItems: "center" }}>
                      <IndianRupee size={19} color="#16a34a" />
                    </div>
                    <div>
                      <div style={{ fontFamily: "Sora", fontWeight: 800, fontSize: 19, lineHeight: 1, color: "#0d1b3e" }}>
                        ₹{revenue.toLocaleString("en-IN")}
                      </div>
                      <div style={{ fontSize: 10.5, color: "#888", marginTop: 3 }}>Total revenue</div>
                    </div>
                  </div>
                  <div className="adm-stat" style={{ background: "linear-gradient(135deg,#ffffff,#fbf7f2)", borderRadius: 14, padding: "14px 18px", display: "flex", alignItems: "center", gap: 12, border: "1px solid #f0e9e0", boxShadow: "0 2px 10px rgba(13,27,62,.03)" }}>
                    <div style={{ width: 40, height: 40, borderRadius: 10, background: "#f0fdf4", display: "grid", placeItems: "center" }}>
                      <Calendar size={19} color="#16a34a" />
                    </div>
                    <div>
                      <div style={{ fontFamily: "Sora", fontWeight: 800, fontSize: 19, lineHeight: 1, color: "#0d1b3e" }}>
                        {payments.filter(p => new Date(p.createdAt).toDateString() === new Date().toDateString()).length}
                      </div>
                      <div style={{ fontSize: 10.5, color: "#888", marginTop: 3 }}>Paid today</div>
                    </div>
                  </div>
                  <div className="adm-stat" style={{ background: "linear-gradient(135deg,#ffffff,#fff7ed)", borderRadius: 14, padding: "14px 18px", display: "flex", alignItems: "center", gap: 12, border: "1px solid #fed7aa", boxShadow: "0 2px 10px rgba(13,27,62,.03)" }}>
                    <div style={{ width: 40, height: 40, borderRadius: 10, background: "#ffedd5", display: "grid", placeItems: "center" }}>
                      <Mail size={19} color="#ea580c" />
                    </div>
                    <div>
                      <div style={{ fontFamily: "Sora", fontWeight: 800, fontSize: 19, lineHeight: 1, color: "#ea580c" }}>
                        {payments.filter(p => !p.confirmationEmailSent).length}
                      </div>
                      <div style={{ fontSize: 10.5, color: "#9a3412", marginTop: 3, fontWeight: 600 }}>Awaiting email approval</div>
                    </div>
                  </div>
                </div>

                <PaymentsTable
                  payments={filteredPayments}
                  search={search}
                  setSearch={setSearch}
                  expanded={expanded}
                  toggleRow={toggleRow}
                  onApproveEmail={handleApproveEmail}
                  approvingId={approvingId}
                  onExport={downloadPaymentsCsv}
                  onSyncRazorpay={() => syncRazorpayPayments(token)}
                  syncingPay={syncingPay}
                  paySyncNote={paySyncNote}
                />
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  </div>
);
}

/* ── Payments tab: successful enrolments only ─────────────────────── */
function PaymentsTable({ payments, search, setSearch, expanded, toggleRow, onApproveEmail, approvingId, onExport, onSyncRazorpay, syncingPay, paySyncNote }) {
  const totalAmount = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const approvedCount = payments.filter((p) => p.confirmationEmailSent).length;
  const pendingCount = payments.length - approvedCount;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>


      <div style={{ background: "#ffffff", borderRadius: 14, border: "1px solid #f0e9e0", overflow: "hidden", boxShadow: "0 1px 6px rgba(15,23,42,0.02)" }}>
        {/* Search bar */}
        <div style={{ padding: "12px 16px", borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontWeight: 800, color: "#0f172a", fontSize: 12.5, fontFamily: "Sora, sans-serif" }}>
              Successful Enrollments & Payments
            </span>
            <span style={{ background: "#f1f5f9", borderRadius: 12, padding: "2px 7px", fontSize: 10, color: "#475569", fontWeight: 700 }}>
              {payments.length}
            </span>
            {paySyncNote && (
              <span style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", color: "#15803d", borderRadius: 12, padding: "2px 8px", fontSize: 10.5, fontWeight: 700 }}>
                {paySyncNote}
              </span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <input
              placeholder="Search student, email, phone or plan…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ height: 32, padding: "0 10px", borderRadius: 7, border: "1.5px solid #cbd5e1", fontSize: 11.5, outline: "none", minWidth: 240, fontFamily: "inherit" }}
            />
            {onSyncRazorpay && (
              <button
                onClick={onSyncRazorpay}
                disabled={syncingPay}
                style={{
                  height: 32, padding: "0 12px", borderRadius: 7, border: "1px solid #fed7aa",
                  background: "#fff7ed", color: "#c2410c", fontSize: 11.5, fontWeight: 700,
                  cursor: syncingPay ? "wait" : "pointer", display: "inline-flex", alignItems: "center", gap: 6,
                }}
              >
                <RefreshCw size={13} style={syncingPay ? { animation: "admSpin 1s linear infinite" } : undefined} />
                <span>{syncingPay ? "Syncing…" : "Sync Razorpay"}</span>
              </button>
            )}
            {onExport && (
              <button
                onClick={onExport}
                style={{
                  height: 32, padding: "0 12px", borderRadius: 7, border: "1px solid #e2e8f0",
                  background: "#ffffff", color: "#334155", fontSize: 11.5, fontWeight: 700,
                  cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6,
                }}
              >
                <Download size={13} />
                <span>Export CSV</span>
              </button>
            )}
          </div>
        </div>

        {payments.length === 0 ? (
          <div style={{ padding: "40px 20px", textAlign: "center", color: "#94a3b8", fontSize: 12 }}>
            {search ? "No payments match your search." : "No successful payments recorded yet."}
          </div>
        ) : (
          <div className="cp-custom-scroll" style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 980, borderCollapse: "collapse", fontSize: 11 }}>
              <thead>
                <tr style={{ background: "#f8fafc", borderBottom: "1.5px solid #e2e8f0" }}>
                  {["#", "", "Customer", "Email", "Phone", "Plan", "Amount", "Email Approval", "Status", "Paid On"].map((h, hi) => (
                    <th key={hi} style={{
                      padding: "8px 12px", textAlign: "left", fontSize: 9.5,
                      fontWeight: 800, color: "#64748b", letterSpacing: ".05em",
                      textTransform: "uppercase", whiteSpace: "nowrap",
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {payments.map((p, i) => {
                  const isOpen = expanded.has(p._id);
                  return (
                    <Fragment key={p._id}>
                      <tr
                        style={{ borderBottom: isOpen ? "none" : "1px solid #f1f5f9", transition: "background .12s", cursor: "pointer", background: isOpen ? "#f8fafc" : "transparent" }}
                        onClick={() => toggleRow(p._id)}
                        onMouseEnter={e => e.currentTarget.style.background = "#f8fafc"}
                        onMouseLeave={e => e.currentTarget.style.background = isOpen ? "#f8fafc" : "transparent"}
                      >
                        <td style={{ padding: "9px 12px", fontSize: 10.5, color: "#94a3b8", fontFamily: "monospace", width: 36 }}>{i + 1}</td>
                        <td style={{ padding: "9px 6px", width: 22, color: "#94a3b8" }}>
                          {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        </td>
                        <td style={{ padding: "9px 12px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <div style={{
                              width: 26, height: 26, borderRadius: "50%", flexShrink: 0,
                              background: avatarColor(p.name || p.phone),
                              color: "#fff", display: "grid", placeItems: "center",
                              fontSize: 11, fontWeight: 800,
                            }}>
                              {avatar(p.name, p.phone)}
                            </div>
                            <span style={{ fontWeight: 700, color: "#0f172a", fontSize: 11.5 }}>{p.name || "-"}</span>
                          </div>
                        </td>
                        <td style={{ padding: "9px 12px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 5, color: "#475569", fontSize: 11 }}>
                            <Mail size={11} color="#94a3b8" />{p.email || "-"}
                          </div>
                        </td>
                        <td style={{ padding: "9px 12px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 5, color: "#475569", fontSize: 11 }}>
                            <Phone size={11} color="#94a3b8" />{p.phone || "-"}
                          </div>
                        </td>
                        <td style={{ padding: "9px 12px", fontSize: 11, color: "#475569" }}>{p.planLabel || p.plan || "-"}</td>
                        <td style={{ padding: "9px 12px", fontSize: 11.5, color: "#0f172a", fontWeight: 800, whiteSpace: "nowrap" }}>
                          ₹{Number(p.amount || 0).toLocaleString("en-IN")}
                        </td>
                        <td style={{ padding: "9px 12px" }} onClick={(e) => e.stopPropagation()}>
                          {p.confirmationEmailSent ? (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10.5, fontWeight: 700, color: "#15803d", background: "#dcfce7", borderRadius: 5, padding: "2px 7px", whiteSpace: "nowrap" }}>
                              <CheckCircle2 size={11} /> Approved
                            </span>
                          ) : (
                            <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 10, fontWeight: 700, color: "#b45309", background: "#fef3c7", borderRadius: 5, padding: "2px 6px", whiteSpace: "nowrap" }}>
                                <Clock size={10} /> Pending
                              </span>
                              <button
                                type="button"
                                onClick={() => onApproveEmail(p._id)}
                                disabled={approvingId === p._id}
                                style={{
                                  background: "linear-gradient(135deg, #FF693D 0%, #ea580c 100%)",
                                  color: "#fff",
                                  border: "none",
                                  padding: "2px 8px",
                                  borderRadius: 5,
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  cursor: approvingId === p._id ? "not-allowed" : "pointer",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 4,
                                  whiteSpace: "nowrap",
                                }}
                              >
                                <Send size={10} />
                                {approvingId === p._id ? "Sending…" : "Approve"}
                              </button>
                            </div>
                          )}
                        </td>
                        <td style={{ padding: "9px 12px" }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10.5, fontWeight: 700, color: "#15803d", background: "#dcfce7", borderRadius: 5, padding: "2px 7px", whiteSpace: "nowrap" }}>
                            <CheckCircle2 size={11} /> Paid
                          </span>
                        </td>
                        <td style={{ padding: "9px 12px", fontSize: 10.5, color: "#64748b", whiteSpace: "nowrap" }}>{fmtDate(p.createdAt)}</td>
                      </tr>
                      {isOpen && (
                        <tr style={{ borderBottom: "1px solid #f1f5f9", background: "#f8fafc" }}>
                          <td colSpan={10} style={{ padding: "0 18px 16px 48px" }}>
                            {!p.confirmationEmailSent && (
                              <div style={{ background: "#fff7ed", border: "1.5px solid #fed7aa", borderRadius: 10, padding: "10px 14px", marginBottom: 10, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                                <div>
                                  <div style={{ fontSize: 12.5, fontWeight: 800, color: "#9a3412" }}>
                                    Student Confirmation Email Pending Approval
                                  </div>
                                  <div style={{ fontSize: 11.5, color: "#b45309", marginTop: 2 }}>
                                    Dispatch confirmation and welcome mail to <strong>{p.name}</strong> ({p.email}).
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); onApproveEmail(p._id); }}
                                  disabled={approvingId === p._id}
                                  style={{
                                    background: "#16a34a",
                                    color: "#fff",
                                    border: "none",
                                    padding: "6px 14px",
                                    borderRadius: 7,
                                    fontSize: 11.5,
                                    fontWeight: 700,
                                    cursor: approvingId === p._id ? "not-allowed" : "pointer",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 5,
                                  }}
                                >
                                  <Send size={12} />
                                  {approvingId === p._id ? "Sending…" : "Approve Now"}
                                </button>
                              </div>
                            )}
                            <div style={{ fontSize: 10.5, fontWeight: 800, color: "#64748b", letterSpacing: ".05em", textTransform: "uppercase", marginBottom: 6 }}>
                              Enrollment Data Document
                            </div>
                            <pre style={{
                              margin: 0, padding: "10px 14px", background: "#0f172a", color: "#f8fafc",
                              borderRadius: 8, fontSize: 11.5, lineHeight: 1.5, overflowX: "auto",
                              fontFamily: "ui-monospace, monospace",
                            }}>
                              {JSON.stringify(p, null, 2)}
                            </pre>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}