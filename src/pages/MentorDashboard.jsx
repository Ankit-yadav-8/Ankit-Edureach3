import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Users, LogOut, PanelLeftClose, PanelLeftOpen, PanelLeft, Lock, Loader2, ShieldCheck, AlertCircle, Zap,
  Activity, BookOpen, Trophy, ClipboardList, CheckCircle2, Menu,
  X, ArrowRight, Eye, EyeOff, Mail, RefreshCw, ChevronRight,
  Sparkles, UserCheck, Flame, Target, Award, Trash2, Plus, Tag, Search,
} from "lucide-react";
import Seo from "../components/Seo.jsx";
import StudentReport from "../components/mentor/StudentReport.jsx";
import StudentLoginTracking from "../components/mentor/StudentLoginTracking.jsx";
import AllMenteesMatrix from "../components/mentor/AllMenteesMatrix.jsx";
import MentorEmailStudio from "../components/mentor/MentorEmailStudio.jsx";
import MentorCBT from "../components/MentorCBT.jsx";
import {
  apiMentorLogin, apiMentorMe, apiMentorSetPassword, apiMentorStudents,
  apiMentorStudentProgress, apiMentorStudentTests, apiMentorStudentTasks,
  apiMentorSetStudentTasks, apiMentorStudentsOverview,
} from "../auth/api.js";
import { daysSinceEnrollment, subscribePlanAccessEvents } from "../utils/planAccess.js";

const ACCENT = "#FF693D";
const SORA = "'Sora', 'Plus Jakarta Sans', system-ui, sans-serif";
const FONT_UI = "'Plus Jakarta Sans', 'DM Sans', system-ui, -apple-system, sans-serif";

const TOKEN_KEY = "cp:mentorToken";
const readToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } };
const writeToken = (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* private mode */ } };

/* ── Modern Premium Mentor Login Page (Matches Admin Login) ─── */
function Login({ onDone }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [failCount, setFailCount] = useState(() => {
    try {
      const lockUntil = Number(sessionStorage.getItem("cp:mentorLoginLock") || 0);
      if (lockUntil > Date.now()) return 5;
      return Number(sessionStorage.getItem("cp:mentorLoginFails") || 0);
    } catch { return 0; }
  });
  const [lockedUntil, setLockedUntil] = useState(() => {
    try {
      const lockUntil = Number(sessionStorage.getItem("cp:mentorLoginLock") || 0);
      return lockUntil > Date.now() ? lockUntil : 0;
    } catch { return 0; }
  });

  const submit = async (e) => {
    e.preventDefault();
    setErr("");

    const now = Date.now();
    if (lockedUntil > now) {
      const remSec = Math.ceil((lockedUntil - now) / 1000);
      setErr(`Too many requests. Please wait ${remSec}s and try again.`);
      return;
    }

    setBusy(true);
    try {
      const { token, mentor } = await apiMentorLogin({ email, password });
      writeToken(token);
      try {
        sessionStorage.removeItem("cp:mentorLoginFails");
        sessionStorage.removeItem("cp:mentorLoginLock");
      } catch {}
      onDone(token, mentor);
    } catch (e2) {
      const is429 = e2.status === 429 || /too many/i.test(e2.message || "");
      if (is429) {
        const lockTime = Date.now() + 60000;
        setLockedUntil(lockTime);
        try { sessionStorage.setItem("cp:mentorLoginLock", String(lockTime)); } catch {}
        setErr("Too many requests. Please wait a moment and try again.");
      } else {
        const nextFails = failCount + 1;
        setFailCount(nextFails);
        try { sessionStorage.setItem("cp:mentorLoginFails", String(nextFails)); } catch {}
        if (nextFails >= 5) {
          const lockTime = Date.now() + 60000;
          setLockedUntil(lockTime);
          try { sessionStorage.setItem("cp:mentorLoginLock", String(lockTime)); } catch {}
          setErr("Too many requests. Please wait 1 minute and try again.");
        } else {
          setErr(e2.message || "Invalid mentor credentials. Please check your email and password.");
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="mentor-console-root"
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "radial-gradient(ellipse at top, #fff5f1 0%, #f8fafc 50%, #f1f5f9 100%)",
        padding: "120px 16px 60px",
        boxSizing: "border-box",
        fontFamily: "Inter, system-ui, sans-serif",
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        style={{
          width: "100%",
          maxWidth: 440,
          background: "#ffffff",
          borderRadius: 20,
          border: "1.5px solid rgba(255,105,61,0.2)",
          padding: "36px 32px",
          boxShadow: "0 24px 60px -15px rgba(15,23,42,0.08), 0 0 0 1px rgba(255,105,61,0.06)",
          boxSizing: "border-box",
        }}
      >
        {/* Floating Brand Badge */}
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 20 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 16,
              background: "linear-gradient(135deg, #FF693D 0%, #ea580c 100%)",
              display: "grid",
              placeItems: "center",
              boxShadow: "0 10px 24px -6px rgba(255,105,61,0.45)",
              color: "#fff",
            }}
          >
            <ShieldCheck size={28} />
          </div>
        </div>

        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 11,
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: 1,
              color: ACCENT,
              background: "rgba(255,105,61,0.1)",
              padding: "3px 10px",
              borderRadius: 50,
              marginBottom: 8,
            }}
          >
            <Sparkles size={12} /> Campus Point Mentorship
          </div>
          <h1
            style={{
              fontFamily: SORA,
              fontWeight: 800,
              fontSize: 22,
              color: "#0f172a",
              margin: 0,
              lineHeight: 1.25,
            }}
          >
            Mentor Console
          </h1>
          <p style={{ fontSize: 13, color: "#64748b", margin: "6px 0 0", lineHeight: 1.5 }}>
            Sign in with your verified mentor credentials to monitor mentee logins, test analytics, and assignments.
          </p>
        </div>

        {err && (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              background: "#fef2f2",
              border: "1px solid #fecaca",
              borderRadius: 12,
              padding: "11px 13px",
              fontSize: 12.5,
              color: "#b91c1c",
              marginBottom: 18,
              lineHeight: 1.45,
            }}
          >
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{err}</span>
          </div>
        )}

        <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Email input */}
          <div>
            <label
              style={{
                display: "block",
                fontSize: 12,
                fontWeight: 700,
                color: "#334155",
                marginBottom: 6,
              }}
            >
              Mentor Email Address
            </label>
            <div style={{ position: "relative" }}>
              <Mail
                size={16}
                style={{
                  position: "absolute",
                  left: 14,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "#94a3b8",
                }}
              />
              <input
                type="email"
                required
                autoComplete="username"
                placeholder="mentor@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{
                  width: "100%",
                  height: 48,
                  padding: "0 14px 0 42px",
                  borderRadius: 12,
                  border: "1.5px solid #e2e8f0",
                  fontSize: 14,
                  color: "#0f172a",
                  outline: "none",
                  boxSizing: "border-box",
                  background: "#fff",
                  transition: "all .15s ease",
                }}
                onFocus={(e) => {
                  e.target.style.borderColor = ACCENT;
                  e.target.style.boxShadow = "0 0 0 3px rgba(255,105,61,0.15)";
                }}
                onBlur={(e) => {
                  e.target.style.borderColor = "#e2e8f0";
                  e.target.style.boxShadow = "none";
                }}
              />
            </div>
          </div>

          {/* Password input */}
          <div>
            <label
              style={{
                display: "block",
                fontSize: 12,
                fontWeight: 700,
                color: "#334155",
                marginBottom: 6,
              }}
            >
              Password
            </label>
            <div style={{ position: "relative" }}>
              <Lock
                size={16}
                style={{
                  position: "absolute",
                  left: 14,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "#94a3b8",
                }}
              />
              <input
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{
                  width: "100%",
                  height: 48,
                  padding: "0 44px 0 42px",
                  borderRadius: 12,
                  border: "1.5px solid #e2e8f0",
                  fontSize: 14,
                  color: "#0f172a",
                  outline: "none",
                  boxSizing: "border-box",
                  background: "#fff",
                  transition: "all .15s ease",
                }}
                onFocus={(e) => {
                  e.target.style.borderColor = ACCENT;
                  e.target.style.boxShadow = "0 0 0 3px rgba(255,105,61,0.15)";
                }}
                onBlur={(e) => {
                  e.target.style.borderColor = "#e2e8f0";
                  e.target.style.boxShadow = "none";
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
                style={{
                  position: "absolute",
                  right: 12,
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "none",
                  border: "none",
                  color: "#94a3b8",
                  cursor: "pointer",
                  padding: 4,
                  display: "flex",
                }}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || !email || !password}
            style={{
              height: 48,
              borderRadius: 12,
              border: "none",
              background: busy
                ? `${ACCENT}99`
                : "linear-gradient(135deg, #FF693D 0%, #ea580c 100%)",
              color: "#fff",
              fontFamily: SORA,
              fontWeight: 800,
              fontSize: 14,
              cursor: busy ? "wait" : "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              boxShadow: "0 8px 20px -6px rgba(255,105,61,0.45)",
              marginTop: 6,
            }}
          >
            {busy ? (
              <>
                <Loader2 size={16} className="cp-spin" /> Verifying Credentials...
              </>
            ) : (
              <>
                Sign In to Console <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>

        <div
          style={{
            marginTop: 24,
            paddingTop: 16,
            borderTop: "1px solid #f1f5f9",
            textAlign: "center",
            fontSize: 11.5,
            color: "#94a3b8",
          }}
        >
          Protected portal · Students sign in from the{" "}
          <a href="/mentorship" style={{ color: ACCENT, textDecoration: "none", fontWeight: 700 }}>
            Mentorship Dashboard
          </a>
        </div>
      </motion.div>
    </div>
  );
}

/* ── Forced Password Change Screen ────────────────────────────── */
function SetPassword({ token, onDone }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    if (next !== confirm) return setErr("The two new passwords do not match.");
    if (next.length < 8) return setErr("Use at least 8 characters.");
    setErr("");
    setBusy(true);
    try {
      const r = await apiMentorSetPassword(token, { currentPassword: current, newPassword: next });
      writeToken(r.token);
      onDone(r.token, r.mentor);
    } catch (e2) {
      setErr(e2.message || "Could not update password");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="mentor-console-root"
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "radial-gradient(ellipse at top, #fff5f1 0%, #f8fafc 50%, #f1f5f9 100%)",
        padding: "120px 16px 60px",
        boxSizing: "border-box",
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        style={{
          width: "100%",
          maxWidth: 440,
          background: "#fff",
          borderRadius: 20,
          border: "1.5px solid rgba(255,105,61,0.2)",
          padding: "36px 32px",
          boxShadow: "0 24px 60px -15px rgba(15,23,42,0.08)",
          boxSizing: "border-box",
        }}
      >
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <div
            style={{
              width: 50,
              height: 50,
              borderRadius: 14,
              background: `${ACCENT}15`,
              color: ACCENT,
              display: "grid",
              placeItems: "center",
              margin: "0 auto 12px",
            }}
          >
            <Lock size={24} />
          </div>
          <h2 style={{ fontFamily: SORA, fontWeight: 800, fontSize: 20, color: "#0f172a", margin: 0 }}>
            Set Your Permanent Password
          </h2>
          <p style={{ fontSize: 12.5, color: "#64748b", margin: "6px 0 0" }}>
            Replace the temporary password set by your administrator to activate your workspace.
          </p>
        </div>

        {err && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              background: "#fef2f2",
              border: "1px solid #fecaca",
              borderRadius: 10,
              padding: "10px 12px",
              fontSize: 12.5,
              color: "#b91c1c",
              marginBottom: 16,
            }}
          >
            <AlertCircle size={14} style={{ flexShrink: 0 }} /> {err}
          </div>
        )}

        <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
              Temporary Admin Password
            </label>
            <input
              type="password"
              required
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              style={{
                width: "100%",
                height: 44,
                padding: "0 14px",
                borderRadius: 10,
                border: "1px solid #e2e8f0",
                fontSize: 13.5,
                boxSizing: "border-box",
              }}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
              New Permanent Password (min 8 chars)
            </label>
            <input
              type="password"
              required
              value={next}
              onChange={(e) => setNext(e.target.value)}
              style={{
                width: "100%",
                height: 44,
                padding: "0 14px",
                borderRadius: 10,
                border: "1px solid #e2e8f0",
                fontSize: 13.5,
                boxSizing: "border-box",
              }}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
              Confirm New Password
            </label>
            <input
              type="password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              style={{
                width: "100%",
                height: 44,
                padding: "0 14px",
                borderRadius: 10,
                border: "1px solid #e2e8f0",
                fontSize: 13.5,
                boxSizing: "border-box",
              }}
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            style={{
              height: 46,
              borderRadius: 11,
              border: "none",
              background: ACCENT,
              color: "#fff",
              fontFamily: SORA,
              fontWeight: 800,
              fontSize: 14,
              cursor: busy ? "wait" : "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              marginTop: 6,
            }}
          >
            {busy ? <Loader2 size={16} className="cp-spin" /> : "Save & Access Dashboard"}
          </button>
        </form>
      </motion.div>
    </div>
  );
}

/* ── Main Redesigned Mentor Dashboard ─────────────────────────── */
export default function MentorDashboard() {
  const [token, setToken] = useState(readToken);
  const [mentor, setMentor] = useState(null);
  const [booting, setBooting] = useState(!!readToken());

  // Navigation tab: "workspace" | "logins" | "assign" | "matrix"
  const [activeTab, setActiveTab] = useState("workspace");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem("cp:mentorSidebarCollapsed") === "true"; }
    catch { return false; }
  });

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem("cp:mentorSidebarCollapsed", String(next)); } catch {}
      return next;
    });
  }, []);

  // Responsive mobile screen check (<= 900px)
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window !== "undefined") {
      return window.innerWidth <= 900;
    }
    return false;
  });

  useEffect(() => {
    const handleResize = () => {
      const mob = window.innerWidth <= 900;
      setIsMobile(mob);
      if (!mob) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Lock body scroll while mobile drawer is open so there is no sliding/wobbling glitch
  useEffect(() => {
    if (mobileMenuOpen && isMobile) {
      const origOverflow = document.body.style.overflow;
      const origTouchAction = document.body.style.touchAction;
      document.body.style.overflow = "hidden";
      document.body.style.touchAction = "none";
      return () => {
        document.body.style.overflow = origOverflow;
        document.body.style.touchAction = origTouchAction;
      };
    }
  }, [mobileMenuOpen, isMobile]);

  // Close drawer on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  // Sidebar is ONLY collapsed on desktop (screen > 900px); on mobile it is always the full drawer
  const isCollapsed = sidebarCollapsed && !isMobile;

  // Student caseload data
  const [students, setStudents] = useState([]);
  const [activeId, setActiveId] = useState("");
  const [emailPreselected, setEmailPreselected] = useState("");

  const openEmailForStudent = useCallback((sid = "") => {
    setEmailPreselected(sid || activeId || "");
    setActiveTab("email");
  }, [activeId]);
  const [report, setReport] = useState({ progress: null, tests: [], tasks: [], updatedAt: null });
  const [loadingStudent, setLoadingStudent] = useState(false);
  const [err, setErr] = useState("");

  const signOut = useCallback(() => {
    writeToken("");
    setToken("");
    setMentor(null);
    setStudents([]);
    setActiveId("");
    setReport({ progress: null, tests: [], tasks: [], updatedAt: null });
  }, []);

  const [syncing, setSyncing] = useState(false);
  const refreshData = async () => {
    if (!token || syncing) return;
    setSyncing(true);
    try {
      const { mentor: m } = await apiMentorMe(token);
      setMentor(m);
      const { students: list } = await apiMentorStudents(token);
      setStudents(list);
      if (activeId) {
        const [p, t, k] = await Promise.all([
          apiMentorStudentProgress(token, activeId),
          apiMentorStudentTests(token, activeId).catch(() => ({ attempts: [] })),
          apiMentorStudentTasks(token, activeId).catch(() => ({ tasks: [] })),
        ]);
        setReport({
          progress: p.data,
          tests: t.attempts || [],
          tasks: k.tasks || [],
          updatedAt: p.updatedAt,
        });
      }
    } catch (e) {
      console.error("Refresh error:", e);
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    document.documentElement.classList.add("dashboard-invisible-scrollbar");
    document.body.classList.add("dashboard-invisible-scrollbar");
    return () => {
      document.documentElement.classList.remove("dashboard-invisible-scrollbar");
      document.body.classList.remove("dashboard-invisible-scrollbar");
    };
  }, []);

  // Resume stored mentor session
  useEffect(() => {
    if (!token) {
      setBooting(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { mentor: m } = await apiMentorMe(token);
        if (!cancelled) setMentor(m);
      } catch {
        if (!cancelled) signOut();
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, signOut]);

  // Assigned students list is loaded and kept in real-time sync below via reloadAssignedStudents.

  // Load single student data + auto-sync on focus/visibility change
  useEffect(() => {
    if (!token || !activeId) return;
    let cancelled = false;

    const loadData = async (isBackground = false) => {
      if (!isBackground) {
        setLoadingStudent(true);
        setErr("");
      }
      try {
        const [p, t, k] = await Promise.all([
          apiMentorStudentProgress(token, activeId),
          apiMentorStudentTests(token, activeId).catch(() => ({ attempts: [] })),
          apiMentorStudentTasks(token, activeId).catch(() => ({ tasks: [] })),
        ]);
        if (cancelled) return;
        setReport({
          progress: p.data,
          tests: t.attempts || [],
          tasks: k.tasks || [],
          updatedAt: p.updatedAt,
        });
      } catch (e) {
        if (!cancelled && !isBackground) setErr(e.message || "Could not load this student's data");
      } finally {
        if (!cancelled && !isBackground) setLoadingStudent(false);
      }
    };

    loadData(false);

    // Auto-refresh whenever mentor focuses window / tab becomes visible
    const onFocus = () => {
      if (document.visibilityState === "visible") {
        loadData(true);
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);

    // Periodic poll every 30s while mentor is viewing this student
    const pollInterval = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadData(true);
      }
    }, 30000);

    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      clearInterval(pollInterval);
    };
  }, [token, activeId]);

  const saveTasks = useCallback(
    async (texts) => {
      if (!token || !activeId) return;
      const { tasks } = await apiMentorSetStudentTasks(token, activeId, texts);
      setReport((r) => ({ ...r, tasks }));
      return tasks;
    },
    [token, activeId]
  );

  // Task Studio state
  const [taskStudioTab, setTaskStudioTab] = useState("mentee"); // "mentee" | "all-roster"
  const [newTaskInput, setNewTaskInput] = useState("");
  const [taskSaving, setTaskSaving] = useState(false);
  const [allMenteesTasks, setAllMenteesTasks] = useState([]);
  const [loadingAllTasks, setLoadingAllTasks] = useState(false);
  const [rosterSearch, setRosterSearch] = useState("");
  const [rosterStatusFilter, setRosterStatusFilter] = useState("all");
  const [accessRefreshTick, setAccessRefreshTick] = useState(0);

  // Load assigned students list & keep real-time sync with Admin access changes
  const reloadAssignedStudents = useCallback(async () => {
    if (!token || !mentor || mentor.mustChangePassword) return;
    try {
      const { students: list } = await apiMentorStudents(token);
      setStudents(list || []);
      setActiveId((cur) => cur || list?.[0]?.studentId || "");
    } catch (e) {
      setErr(e.message || "Could not load assigned students");
    }
  }, [token, mentor]);

  useEffect(() => {
    if (!token || !mentor || mentor.mustChangePassword) return undefined;
    reloadAssignedStudents();
    return subscribePlanAccessEvents({
      mentorToken: token,
      pollMs: 15000,
      onEvent: () => {
        reloadAssignedStudents();
        setAccessRefreshTick((t) => t + 1);
      },
    });
  }, [token, mentor, reloadAssignedStudents]);

  const fetchAllMenteesTasks = useCallback(async () => {
    if (!token) return;
    setLoadingAllTasks(true);
    try {
      const res = await apiMentorStudentsOverview(token);
      const roster = [];
      (res.students || []).forEach((st) => {
        (st.taskStats?.tasks || []).forEach((t) => {
          roster.push({
            ...t,
            studentId: st.studentId,
            studentName: st.name,
            studentEmail: st.email,
            studentGroup: st.studentGroup || "Campus-Point-1",
            plan: st.plan,
          });
        });
      });
      setAllMenteesTasks(roster);
    } catch (e) {
      console.error("Failed to fetch all mentees tasks:", e);
    } finally {
      setLoadingAllTasks(false);
    }
  }, [token]);

  useEffect(() => {
    if (activeTab === "assign") {
      fetchAllMenteesTasks();
    }
  }, [activeTab, fetchAllMenteesTasks]);

  const handleAddTask = async (e) => {
    e?.preventDefault();
    if (!newTaskInput.trim() || !activeId) return;
    setTaskSaving(true);
    try {
      const currentTexts = (report.tasks || []).map((t) => t.text);
      await saveTasks([...currentTexts, newTaskInput.trim()]);
      setNewTaskInput("");
      fetchAllMenteesTasks();
    } catch (err) {
      alert("Failed to assign task: " + (err.message || err));
    } finally {
      setTaskSaving(false);
    }
  };

  const handleDeleteTask = async (taskIdx) => {
    if (!window.confirm("Remove this assigned task?")) return;
    try {
      const remaining = (report.tasks || []).filter((_, i) => i !== taskIdx).map((t) => t.text);
      await saveTasks(remaining);
      fetchAllMenteesTasks();
    } catch (err) {
      alert("Failed to delete task: " + (err.message || err));
    }
  };

  const activeStudent = students.find((s) => s.studentId === activeId) || students[0];

  if (booting) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f8fafc" }}>
        <Loader2 size={32} className="cp-spin" color={ACCENT} />
      </div>
    );
  }

  if (!token || !mentor) {
    return (
      <>
        <Seo title="Mentor sign in · Campus Point" robots="noindex, nofollow" />
        <Login onDone={(t, m) => { setToken(t); setMentor(m); }} />
      </>
    );
  }

  if (mentor.mustChangePassword) {
    return (
      <>
        <Seo title="Set your password · Campus Point" robots="noindex, nofollow" />
        <SetPassword token={token} onDone={(t, m) => { setToken(t); setMentor(m); }} />
      </>
    );
  }

  const NAV_ITEMS = [
    { id: "workspace", label: "Student Workspace", icon: UserCheck, desc: "Study log, tests, backlog" },
    { id: "email", label: "Email Mentees", icon: Mail, desc: "Send direct guidance & announcements to mentees" },
    { id: "logins", label: "Student Login Telemetry", icon: Activity, desc: "Authentication events & pie chart" },
    { id: "assign", label: "Exam & Task Studio", icon: Zap, desc: "Question bank generator & task assigner" },
    { id: "cbt", label: "CBT Tests & Codes", icon: Award, desc: "Upload admin-built tests with mentor code & review mentees" },
    { id: "matrix", label: "All Mentees Matrix", icon: Trophy, desc: "Complete scores & comparative overview" },
  ];

  return (
    <>
      <Seo title="Mentor Console · Campus Point" robots="noindex, nofollow" />

      <div
        className="mentor-console-root"
        style={{
          display: "flex",
          flexDirection: "column",
          height: "100vh",
          overflow: "hidden",
          background: "#f8fafc",
          fontFamily: FONT_UI,
          color: "#0f172a",
          boxSizing: "border-box",
          position: "relative",
          width: "100%",
          WebkitFontSmoothing: "antialiased",
          MozOsxFontSmoothing: "grayscale",
        }}
      >
        <style>{`
          /* Invisible scrollbar: keeps smooth scrolling effect without visible orange bar */
          html.dashboard-invisible-scrollbar,
          html.dashboard-invisible-scrollbar body,
          html.dashboard-invisible-scrollbar *,
          .mentor-console-root,
          .mentor-console-root * {
            scrollbar-width: none !important;
            -ms-overflow-style: none !important;
          }
          html.dashboard-invisible-scrollbar::-webkit-scrollbar,
          html.dashboard-invisible-scrollbar body::-webkit-scrollbar,
          html.dashboard-invisible-scrollbar *::-webkit-scrollbar,
          .mentor-console-root::-webkit-scrollbar,
          .mentor-console-root *::-webkit-scrollbar {
            display: none !important;
            width: 0 !important;
            height: 0 !important;
            background: transparent !important;
          }

          @keyframes admUp { from { opacity:0; transform: translateY(10px); } to { opacity:1; transform: none; } }
          @keyframes admSpin { to { transform: rotate(360deg); } }
          @keyframes mentorShimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
          .mentor-skel {
            background: linear-gradient(90deg, #f1f5f9 25%, #fff5f1 50%, #f1f5f9 75%);
            background-size: 200% 100%;
            animation: mentorShimmer 1.4s ease-in-out infinite;
          }
          .mentor-console-root button,
          .mentor-console-root input,
          .mentor-console-root select {
            font-family: inherit;
          }
          .adm-fade { animation: admUp .3s cubic-bezier(.4,0,.2,1) both; }

          html, body {
            overflow-x: hidden !important;
            max-width: 100vw !important;
            overscroll-behavior-x: none !important;
          }

          .mentor-sidebar {
            width: ${isCollapsed ? "68px" : "260px"};
            background: #ffffff;
            border-right: 1px solid #e2e8f0;
            display: flex;
            flex-direction: column;
            height: 100%;
            flex-shrink: 0;
            box-sizing: border-box;
            transition: width 0.22s cubic-bezier(0.16, 1, 0.3, 1);
            z-index: 1050;
            overflow: hidden;
          }

          .mentor-nav-side-btn {
            display: flex;
            align-items: center;
            gap: 11px;
            width: 100%;
            padding: 9px 12px;
            border-radius: 8px;
            border: 1px solid transparent;
            cursor: pointer;
            text-align: left;
            background: transparent;
            color: #475569;
            font-size: 13px;
            font-weight: 600;
            transition: all 0.15s ease;
          }
          .mentor-nav-side-btn:hover {
            background: #f8fafc;
            color: #0f172a;
          }
          .mentor-nav-side-btn.active {
            background: #fff7ed;
            color: ${ACCENT};
            border-color: rgba(255, 105, 61, 0.22);
            font-weight: 700;
            box-shadow: 0 1px 3px rgba(255, 105, 61, 0.06);
          }

          /* DESKTOP (min-width: 901px) */
          @media (min-width: 901px) {
            .mentor-mobile-topbar {
              display: none !important;
            }
            .mentor-sidebar {
              position: static !important;
              transform: none !important;
              box-shadow: none !important;
              display: flex !important;
              height: 100% !important;
              border-right: 1px solid #e2e8f0 !important;
              border-left: none !important;
            }
            .mentor-mobile-close-btn {
              display: none !important;
            }
            .desktop-sidebar-toggle-btn {
              display: grid !important;
            }
          }

          /* MOBILE (max-width: 900px) */
          @media (max-width: 900px) {
            .mentor-mobile-topbar {
              display: flex !important;
            }
            .mentor-sidebar {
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
            .mentor-sidebar.closed {
              transform: translate3d(100%, 0, 0) !important;
              visibility: hidden !important;
              pointer-events: none !important;
            }
            .mentor-sidebar.open {
              transform: translate3d(0, 0, 0) !important;
              visibility: visible !important;
              pointer-events: auto !important;
            }
            .mentor-mobile-close-btn {
              display: grid !important;
              place-items: center;
            }
            .desktop-sidebar-toggle-btn {
              display: none !important;
            }
          }

          .mentor-main-scroll {
            overflow-x: hidden !important;
            min-width: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
          }
          .mentor-workspace-layout {
            overflow-x: hidden !important;
            min-width: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
          }
          .mentor-main-content {
            padding: 20px clamp(1rem, 2.5vw, 2.2rem) 80px;
            flex: 1;
            max-width: 1400px;
            min-width: 0;
            margin: 0 auto;
            width: 100%;
            box-sizing: border-box;
          }
          @media (max-width: 640px) {
            .mentor-main-content {
              padding: 14px 12px 60px !important;
              max-width: 100% !important;
              width: 100% !important;
              box-sizing: border-box !important;
            }
          }
        `}</style>

        {/* ── MOBILE TOP BAR (TOP LEFT BRAND + TOP RIGHT HAMBURGER, ONLY ON SCREENS <= 900px) ── */}
        <header
          className="mentor-mobile-topbar"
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
                background: ACCENT,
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
                fontFamily: SORA,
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
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileMenuOpen}
            style={{
              width: 40,
              height: 40,
              borderRadius: 8,
              border: "1px solid #e2e8f0",
              background: mobileMenuOpen ? "#fff7ed" : "#ffffff",
              display: "grid",
              placeItems: "center",
              cursor: "pointer",
              color: mobileMenuOpen ? ACCENT : "#0f172a",
              boxShadow: "0 1px 3px rgba(15,23,42,0.04)",
              transition: "all 0.15s ease",
            }}
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={22} />}
          </button>
        </header>

        {/* ── WORKSPACE LAYOUT (ROW: SIDEBAR ON LEFT / DESKTOP, MAIN SCROLL ON RIGHT) ── */}
        <div
          className="mentor-workspace-layout"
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
          {/* ── MOBILE BACKDROP OVERLAY (SYNCHRONIZED FADE) ── */}
          <div
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden={!mobileMenuOpen}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15,23,42,0.48)",
              backdropFilter: "blur(4px)",
              WebkitBackdropFilter: "blur(4px)",
              zIndex: 1199,
              touchAction: "none",
              opacity: mobileMenuOpen ? 1 : 0,
              visibility: mobileMenuOpen ? "visible" : "hidden",
              pointerEvents: mobileMenuOpen ? "auto" : "none",
              transition: "opacity 0.28s cubic-bezier(0.16, 1, 0.3, 1), visibility 0.28s",
            }}
          />

          {/* ── SIDE PANEL (OPENS FROM RIGHT ON MOBILE, LEFT ON DESKTOP) ── */}
          <aside className={`mentor-sidebar ${mobileMenuOpen ? "open" : "closed"} cp-custom-scroll`}>
          {/* ── TOP HEADER OF SIDEBAR (ChatGPT Style) ── */}
          <div
            style={{
              height: 56,
              padding: isCollapsed ? "0" : "0 14px",
              display: "flex",
              alignItems: "center",
              justifyContent: isCollapsed ? "center" : "space-between",
              flexShrink: 0,
              borderBottom: "1px solid #f1f5f9",
            }}
          >
            {isCollapsed ? (
              /* Collapsed: Expand Toggle Button (ChatGPT style) */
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
                onMouseEnter={(e) => { e.currentTarget.style.background = "#fff7ed"; e.currentTarget.style.color = ACCENT; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "#64748b"; }}
                title="Expand sidebar"
              >
                <PanelLeftOpen size={18} />
              </button>
            ) : (
              /* Expanded: Brand mark + Mentors Dashboard + ChatGPT-style Collapse Button */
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
                      background: ACCENT,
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
                    <span style={{ fontFamily: SORA, fontWeight: 800, fontSize: 13.5, color: "#0f172a", lineHeight: 1.2 }}>
                      Campus Point
                    </span>
                    <span style={{ fontSize: 10, fontWeight: 700, color: ACCENT, letterSpacing: "0.02em", whiteSpace: "nowrap" }}>
                      Mentors Dashboard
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
                    onClick={() => setMobileMenuOpen(false)}
                    className="mentor-mobile-close-btn"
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
          {isCollapsed ? (
            /* Collapsed: Centered icon rail with tooltips (ChatGPT style) */
            <div style={{ padding: "12px 0", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, flex: 1 }}>
              {NAV_ITEMS.map((item) => {
                const active = activeTab === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => setActiveTab(item.id)}
                    title={item.label}
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 10,
                      border: active ? "1.5px solid rgba(255,105,61,0.35)" : "1px solid transparent",
                      background: active ? "#fff7ed" : "transparent",
                      color: active ? ACCENT : "#64748b",
                      display: "grid",
                      placeItems: "center",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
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
                    <Icon size={19} color={active ? ACCENT : "currentColor"} />
                  </button>
                );
              })}
            </div>
          ) : (
            /* Expanded: Full items with labels, icons & Active Mentee Selector */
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
                gap: 5,
              }}
            >
              <div style={{ fontSize: 10, fontWeight: 800, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 0.8, padding: "0 10px 4px" }}>
                Console Navigation
              </div>

              {NAV_ITEMS.map((item) => {
                const active = activeTab === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`mentor-nav-side-btn ${active ? "active" : ""}`}
                  >
                    <Icon size={17} color={active ? ACCENT : "#64748b"} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ lineHeight: 1.25 }}>{item.label}</div>
                    </div>
                    {active && <span style={{ width: 6, height: 6, borderRadius: "50%", background: ACCENT }} />}
                  </button>
                );
              })}

              {/* Active Mentee Selector */}
              {students.length > 0 && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid #f1f5f9" }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 0.8, padding: "0 10px 8px" }}>
                    Active Mentee
                  </div>
                  <select
                    id="sidebar-mentor-student-select"
                    value={activeId}
                    onChange={(e) => setActiveId(e.target.value)}
                    title={activeStudent ? `${activeStudent.name} · Student ID: ${activeStudent.studentId} · ${activeStudent.plan || "Mentee"}` : "Select mentee"}
                    style={{
                      width: "100%",
                      height: 38,
                      padding: "0 10px",
                      borderRadius: 8,
                      border: "1.5px solid rgba(255,105,61,0.35)",
                      background: "#ffffff",
                      color: "#0f172a",
                      fontWeight: 700,
                      fontSize: 12.5,
                      cursor: "pointer",
                      outline: "none",
                      boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                    }}
                  >
                    {students.map((s) => (
                      <option key={s.studentId} value={s.studentId} title={`${s.name} · Student ID: ${s.studentId}`}>
                        {s.name}
                      </option>
                    ))}
                  </select>

                  {/* Clean Mentee ID hover pill */}
                  {activeStudent && (
                    <div
                      title={`Student ID: ${activeStudent.studentId} · Plan: ${activeStudent.planLabel || activeStudent.plan || "Mentee"}`}
                      style={{
                        marginTop: 6,
                        padding: "5px 8px",
                        borderRadius: 6,
                        background: activeStudent.accessStatus === "revoked" ? "#fff1f2" : "#f8fafc",
                        border: `1px solid ${activeStudent.accessStatus === "revoked" ? "#fecdd3" : "#e2e8f0"}`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 6,
                        fontSize: 11,
                        color: "#64748b",
                        cursor: "pointer",
                        transition: "all .15s ease",
                      }}
                    >
                      <span style={{ fontFamily: "monospace", fontSize: 10.5, fontWeight: 700 }}>
                        {activeStudent.studentId}
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          color: activeStudent.accessStatus === "revoked" ? "#b91c1c" : "#15803d",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <span style={{ width: 6, height: 6, borderRadius: "50%", background: activeStudent.accessStatus === "revoked" ? "#dc2626" : "#16a34a" }} />
                        {activeStudent.accessStatus === "revoked" ? "Revoked" : "Active"}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── BOTTOM AREA: User Profile & Sign Out (ChatGPT Style in both modes) ── */}
          {isCollapsed ? (
            /* Collapsed: Avatar + Sign Out Icon button in the bottom */
            <div style={{ padding: "12px 0 16px", borderTop: "1px solid #f1f5f9", background: "#ffffff", flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              {mentor && (
                <div
                  title={`${mentor.name} (${mentor.college || "Mentor"})`}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: "50%",
                    background: `${ACCENT}18`,
                    color: ACCENT,
                    display: "grid",
                    placeItems: "center",
                    fontWeight: 800,
                    fontSize: 13,
                    flexShrink: 0,
                    border: `1.5px solid ${ACCENT}30`,
                    cursor: "pointer",
                  }}
                >
                  {mentor.name?.charAt(0) || "M"}
                </div>
              )}

              <button
                onClick={signOut}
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
            /* Expanded: Mentor Profile Card + Sign Out Button */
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
              {mentor && (
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "2px 0", minWidth: 0 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: "50%",
                      background: `${ACCENT}18`,
                      color: ACCENT,
                      display: "grid",
                      placeItems: "center",
                      fontWeight: 800,
                      fontSize: 13.5,
                      flexShrink: 0,
                      border: `1.5px solid ${ACCENT}30`,
                    }}
                  >
                    {mentor.name?.charAt(0) || "M"}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 13, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {mentor.name}
                    </div>
                    <div style={{ fontSize: 11, color: "#64748b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {mentor.college ? `${mentor.college} · ${students.length} mentees` : `${students.length} active mentees`}
                    </div>
                  </div>
                </div>
              )}

              <button
                onClick={signOut}
                style={{
                  width: "100%",
                  padding: "10px 14px",
                  borderRadius: 8,
                  border: "1px solid #e2e8f0",
                  background: "#f8fafc",
                  color: "#475569",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  transition: "all 0.15s ease",
                  boxSizing: "border-box",
                  flexShrink: 0,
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
                title="Sign out of Mentor Console"
              >
                <LogOut size={15} />
                <span>Sign Out of Console</span>
              </button>
            </div>
          )}
        </aside>





        {/* ── MAIN CONTENT AREA (FULL WIDTH) ─────────────────────────── */}
        <div
          className="mentor-main-scroll cp-custom-scroll"
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            minWidth: 0,
            minHeight: 0,
            overflowY: activeTab === "workspace" ? "hidden" : "auto",
            boxSizing: "border-box",
          }}
        >
          {/* Main Body Content Container */}
          <main
            className="mentor-main-content"
            style={
              activeTab === "workspace"
                ? {
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    overflow: "hidden",
                    paddingBottom: 16,
                  }
                : undefined
            }
          >
            {err && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  marginBottom: 16,
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: 10,
                  padding: "11px 13px",
                  fontSize: 12.5,
                  color: "#b91c1c",
                }}
              >
                <AlertCircle size={14} style={{ flexShrink: 0 }} /> {err}
              </div>
            )}

            {/* TAB: Email Mentees Studio */}
            {activeTab === "email" && (
              <MentorEmailStudio
                token={token}
                mentor={mentor}
                students={students}
                preselectedStudentId={emailPreselected}
                onSent={() => {}}
              />
            )}

            {/* TAB 1: Student Workspace (Sticky Top Strip & Tabs, Middle-Only Smooth Scroll) */}
            {activeTab === "workspace" && (
              <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
                {students.length === 0 ? (
                  <div
                    style={{
                      background: "#fff",
                      border: "1px solid #e2e8f0",
                      borderRadius: 16,
                      textAlign: "center",
                      padding: "50px 20px",
                    }}
                  >
                    <Users size={32} color={ACCENT} style={{ opacity: 0.7 }} />
                    <h3 style={{ fontFamily: SORA, fontWeight: 800, fontSize: 16, color: "#0f172a", margin: "12px 0 5px" }}>
                      No Students Assigned Yet
                    </h3>
                    <p style={{ fontSize: 13, color: "#64748b", margin: 0, maxWidth: 420, marginInline: "auto" }}>
                      Your administrator assigns students by CP ID. Once assigned, their study logs, CBT tests, and fix-lists will populate here.
                    </p>
                  </div>
                ) : loadingStudent ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderLeft: `4px solid ${ACCENT}`, borderRadius: 14, padding: "16px 18px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <div className="mentor-skel" style={{ width: 40, height: 40, borderRadius: "50%" }} />
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                          <div className="mentor-skel" style={{ width: 170, height: 15, borderRadius: 6 }} />
                          <div className="mentor-skel" style={{ width: 120, height: 11, borderRadius: 6 }} />
                        </div>
                      </div>
                      <div className="mentor-skel" style={{ width: 110, height: 32, borderRadius: 8 }} />
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
                      {[1, 2, 3, 4].map((k) => (
                        <div key={k} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
                          <div className="mentor-skel" style={{ width: "60%", height: 12, borderRadius: 6 }} />
                          <div className="mentor-skel" style={{ width: "45%", height: 22, borderRadius: 6 }} />
                          <div className="mentor-skel" style={{ width: "75%", height: 10, borderRadius: 6 }} />
                        </div>
                      ))}
                    </div>
                    <div className="mentor-skel" style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, height: 220 }} />
                  </div>
                ) : (
                  <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: 12 }}>
                    {activeStudent && (
                      <div
                        style={{
                          flexShrink: 0,
                          background: "#ffffff",
                          border: "1px solid #e2e8f0",
                          borderLeft: `4px solid ${ACCENT}`,
                          borderRadius: 14,
                          padding: "13px 18px",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 12,
                          boxShadow: "0 2px 10px rgba(15, 23, 42, 0.03)",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                          <div
                            style={{
                              width: 40,
                              height: 40,
                              borderRadius: "50%",
                              background: "linear-gradient(135deg, #FF693D 0%, #FF8A65 100%)",
                              color: "#ffffff",
                              display: "grid",
                              placeItems: "center",
                              fontFamily: SORA,
                              fontWeight: 800,
                              fontSize: 15,
                              flexShrink: 0,
                              boxShadow: "0 4px 10px rgba(255, 105, 61, 0.25)",
                            }}
                          >
                            {(activeStudent.name || "S").charAt(0).toUpperCase()}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <h3 style={{ margin: 0, fontFamily: SORA, fontWeight: 800, fontSize: 16, color: "#0f172a", letterSpacing: "-0.015em" }}>
                                {activeStudent.name}
                              </h3>
                              <span style={{ fontFamily: "monospace", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: "#fff7ed", color: ACCENT, border: "1px solid #fed7aa" }}>
                                {activeStudent.studentId}
                              </span>
                              {activeStudent.plan && (
                                <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "#f1f5f9", color: "#475569", textTransform: "uppercase" }}>
                                  {activeStudent.planLabel || activeStudent.plan.replace(/^mentor-|-6m$|-intl$/g, "")}
                                </span>
                              )}
                              <span
                                style={{
                                  fontSize: 11,
                                  fontWeight: 800,
                                  padding: "2px 9px",
                                  borderRadius: 999,
                                  background: activeStudent.accessStatus === "revoked" ? "#fee2e2" : "#dcfce7",
                                  border: `1px solid ${activeStudent.accessStatus === "revoked" ? "#fecaca" : "#bbf7d0"}`,
                                  color: activeStudent.accessStatus === "revoked" ? "#b91c1c" : "#15803d",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 5,
                                }}
                              >
                                <span style={{ width: 7, height: 7, borderRadius: "50%", background: activeStudent.accessStatus === "revoked" ? "#dc2626" : "#16a34a" }} />
                                {activeStudent.accessStatus === "revoked" ? "Revoked" : "Active"}
                              </span>
                            </div>
                            <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                              {activeStudent.email || "Mentee workspace"}
                              {activeStudent.since ? ` · Enrolled ${new Date(activeStudent.since).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })} (${activeStudent.daysSinceEnrollment ?? daysSinceEnrollment(activeStudent.since)} days)` : ""}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            onClick={refreshData}
                            disabled={syncing}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                              padding: "7px 12px",
                              borderRadius: 8,
                              border: "1px solid #e2e8f0",
                              background: "#f8fafc",
                              color: "#475569",
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: syncing ? "wait" : "pointer",
                            }}
                          >
                            <RefreshCw size={13} className={syncing ? "cp-spin" : ""} /> {syncing ? "Syncing..." : "Sync"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab("cbt")}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                              padding: "7px 12px",
                              borderRadius: 8,
                              border: "1px solid #fed7aa",
                              background: "#fff7ed",
                              color: ACCENT,
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            <Award size={13} /> CBT Reports
                          </button>
                          <button
                            type="button"
                            onClick={() => openEmailForStudent(activeId)}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                              padding: "7px 13px",
                              borderRadius: 8,
                              border: "none",
                              background: ACCENT,
                              color: "#ffffff",
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                              boxShadow: "0 3px 10px rgba(255, 105, 61, 0.25)",
                            }}
                          >
                            <Mail size={13} /> Email Mentee
                          </button>
                        </div>
                      </div>
                    )}

                    <StudentReport
                      progress={report.progress}
                      tests={report.tests}
                      tasks={report.tasks}
                      updatedAt={report.updatedAt}
                      onSaveTasks={saveTasks}
                      studentId={activeId}
                      student={activeStudent}
                      token={token}
                      onOpenEmail={() => openEmailForStudent(activeId)}
                    />
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: Student Login Telemetry & Interactive Pie Chart */}
            {activeTab === "logins" && (
              <StudentLoginTracking
                token={token}
                activeStudentId={activeId}
                students={students}
                onSelectStudent={(sid) => {
                  setActiveId(sid);
                }}
                onOpenReport={(sid) => {
                  setActiveId(sid);
                  setActiveTab("workspace");
                }}
              />
            )}

            {/* TAB 3: Task Assignment Studio */}
            {activeTab === "assign" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                {/* Header Strip */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    flexWrap: "wrap",
                    background: "#fff",
                    border: "1px solid #e2e8f0",
                    borderRadius: 14,
                    padding: "12px 16px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Zap size={18} color={ACCENT} />
                    <div>
                      <h3 style={{ fontFamily: SORA, fontSize: 15, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                        Task Assignment Studio
                      </h3>
                      <p style={{ fontSize: 11.5, color: "#64748b", margin: 0 }}>
                        Assign targeted weekly tasks directly to your mentees
                      </p>
                    </div>
                  </div>
                </div>

                {/* Task Assignment Studio */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr",
                    gap: 18,
                  }}
                >
                  {/* Direct Task Assignment Studio */}
                  <div
                    style={{
                      background: "#fff",
                      border: "1.5px solid #e2e8f0",
                      borderRadius: 16,
                      padding: "20px",
                      boxShadow: "0 2px 8px rgba(15,23,42,0.03)",
                      display: "flex",
                      flexDirection: "column",
                    }}
                  >
                    {/* Header with Sub-tabs */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 10 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <ClipboardList size={16} color={ACCENT} />
                        <h4 style={{ fontFamily: SORA, fontWeight: 800, fontSize: 14.5, color: "#0f172a", margin: 0 }}>
                          Task Studio &amp; Assignment
                        </h4>
                      </div>

                      {/* Sub-tab Switcher */}
                      <div style={{ display: "flex", background: "#f1f5f9", padding: 3, borderRadius: 8, gap: 2 }}>
                        <button
                          type="button"
                          onClick={() => setTaskStudioTab("mentee")}
                          style={{
                            padding: "4px 10px",
                            borderRadius: 6,
                            border: "none",
                            background: taskStudioTab === "mentee" ? "#ffffff" : "transparent",
                            color: taskStudioTab === "mentee" ? ACCENT : "#64748b",
                            fontWeight: taskStudioTab === "mentee" ? 700 : 500,
                            fontSize: 11.5,
                            cursor: "pointer",
                            boxShadow: taskStudioTab === "mentee" ? "0 1px 3px rgba(0,0,0,0.06)" : "none",
                          }}
                        >
                          {activeStudent?.name || "Mentee"} ({report.tasks?.length || 0})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTaskStudioTab("all-roster");
                            fetchAllMenteesTasks();
                          }}
                          style={{
                            padding: "4px 10px",
                            borderRadius: 6,
                            border: "none",
                            background: taskStudioTab === "all-roster" ? "#ffffff" : "transparent",
                            color: taskStudioTab === "all-roster" ? ACCENT : "#64748b",
                            fontWeight: taskStudioTab === "all-roster" ? 700 : 500,
                            fontSize: 11.5,
                            cursor: "pointer",
                            boxShadow: taskStudioTab === "all-roster" ? "0 1px 3px rgba(0,0,0,0.06)" : "none",
                          }}
                        >
                          All Assigned Tasks ({allMenteesTasks.length})
                        </button>
                      </div>
                    </div>

                    {/* VIEW A: Current Active Mentee Task Studio */}
                    {taskStudioTab === "mentee" ? (
                      <div>
                        {/* Quick Mentee Switcher in Studio */}
                        <div style={{
                          display: "flex", alignItems: "center", justifyContent: "space-between",
                          padding: "8px 12px", background: "#f8fafc", borderRadius: 10,
                          border: "1px solid #e2e8f0", marginBottom: 14, flexWrap: "wrap", gap: 10,
                          width: "100%", boxSizing: "border-box",
                        }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0 }}>
                            <span style={{ fontSize: 11.5, fontWeight: 700, color: "#475569", whiteSpace: "nowrap", flexShrink: 0 }}>
                              Target Mentee:
                            </span>
                            <div style={{ position: "relative", display: "inline-flex", alignItems: "center" }}>
                              <select
                                value={activeId}
                                onChange={(e) => setActiveId(e.target.value)}
                                title={activeStudent ? `${activeStudent.name} · Student ID: ${activeStudent.studentId} (${activeStudent.plan || "Mentee"})` : "Select target mentee"}
                                style={{
                                  height: 32, padding: "0 10px", borderRadius: 6,
                                  border: "1.5px solid #cbd5e1", fontSize: 12.5, fontWeight: 700,
                                  color: "#0f172a", outline: "none", cursor: "pointer", background: "#fff",
                                  maxWidth: "100%",
                                }}
                              >
                                {students.map((s) => (
                                  <option key={s.studentId} value={s.studentId} title={`${s.name} · Student ID: ${s.studentId}`}>
                                    {s.name}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* Mentee ID hover pill */}
                            {activeStudent && (
                              <span
                                title={`Directly targetting mentee ID: ${activeStudent.studentId} · ${activeStudent.plan || "Mentee"}`}
                                style={{
                                  fontSize: 11,
                                  fontFamily: "monospace",
                                  fontWeight: 700,
                                  color: "#64748b",
                                  background: "#f1f5f9",
                                  border: "1px solid #e2e8f0",
                                  padding: "3px 8px",
                                  borderRadius: 6,
                                  cursor: "help",
                                  whiteSpace: "nowrap",
                                  transition: "all .15s ease",
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.borderColor = ACCENT;
                                  e.currentTarget.style.color = ACCENT;
                                  e.currentTarget.style.background = "#fff7ed";
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.borderColor = "#e2e8f0";
                                  e.currentTarget.style.color = "#64748b";
                                  e.currentTarget.style.background = "#f1f5f9";
                                }}
                              >
                                {activeStudent.studentId}
                              </span>
                            )}
                          </div>
                          <span style={{ fontSize: 11, color: "#64748b", whiteSpace: "nowrap" }}>
                            Direct syncs to student dashboard
                          </span>
                        </div>

                        {/* Inline Task Assign Form */}
                        <form onSubmit={handleAddTask} style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                          <input
                            type="text"
                            placeholder={`Assign new task to ${activeStudent?.name || "student"}...`}
                            value={newTaskInput}
                            onChange={(e) => setNewTaskInput(e.target.value)}
                            style={{
                              flex: 1,
                              height: 36,
                              padding: "0 12px",
                              borderRadius: 8,
                              border: "1.5px solid #cbd5e1",
                              fontSize: 12,
                              outline: "none",
                              boxSizing: "border-box",
                            }}
                          />
                          <button
                            type="submit"
                            disabled={taskSaving || !newTaskInput.trim()}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                              padding: "0 14px",
                              borderRadius: 8,
                              border: "none",
                              background: newTaskInput.trim() ? "linear-gradient(135deg, #FF693D 0%, #ea580c 100%)" : "#e2e8f0",
                              color: newTaskInput.trim() ? "#fff" : "#94a3b8",
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: newTaskInput.trim() ? "pointer" : "not-allowed",
                              height: 36,
                              flexShrink: 0,
                            }}
                          >
                            {taskSaving ? <RefreshCw size={12} style={{ animation: "cp-spin 1s linear infinite" }} /> : <Plus size={13} />} Assign
                          </button>
                        </form>

                        {/* Tasks List */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 320, overflowY: "auto" }}>
                          {report.tasks && report.tasks.length > 0 ? (
                            report.tasks.map((t, idx) => (
                              <div
                                key={t.id || idx}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 10,
                                  background: t.completed ? "#f0fdf4" : "#f8fafc",
                                  border: `1px solid ${t.completed ? "#bbf7d0" : "#e2e8f0"}`,
                                  borderRadius: 10,
                                  padding: "9px 12px",
                                  fontSize: 12,
                                }}
                              >
                                <span
                                  style={{
                                    width: 18,
                                    height: 18,
                                    borderRadius: "50%",
                                    display: "grid",
                                    placeItems: "center",
                                    background: t.completed ? "#16a34a" : "#fff",
                                    border: `1.5px solid ${t.completed ? "#16a34a" : "#cbd5e1"}`,
                                    color: "#fff",
                                    fontSize: 10,
                                    flexShrink: 0,
                                  }}
                                >
                                  {t.completed ? "✓" : (idx + 1)}
                                </span>

                                <span
                                  style={{
                                    flex: 1,
                                    color: t.completed ? "#166534" : "#0f172a",
                                    textDecoration: t.completed ? "line-through" : "none",
                                    fontWeight: 500,
                                  }}
                                >
                                  {t.text}
                                </span>

                                {t.completed ? (
                                  <span style={{ fontSize: 10, fontWeight: 800, color: "#16a34a", background: "#dcfce7", padding: "1px 6px", borderRadius: 4, flexShrink: 0 }}>
                                    Completed
                                  </span>
                                ) : (
                                  <span style={{ fontSize: 10, fontWeight: 700, color: "#ea580c", background: "#fff7ed", padding: "1px 6px", borderRadius: 4, flexShrink: 0 }}>
                                    Pending
                                  </span>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleDeleteTask(idx)}
                                  title="Remove task"
                                  style={{
                                    border: "none",
                                    background: "transparent",
                                    cursor: "pointer",
                                    color: "#94a3b8",
                                    padding: 3,
                                    display: "grid",
                                    placeItems: "center",
                                  }}
                                  onMouseEnter={(e) => { e.currentTarget.style.color = "#dc2626"; }}
                                  onMouseLeave={(e) => { e.currentTarget.style.color = "#94a3b8"; }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            ))
                          ) : (
                            <div style={{ padding: "26px 10px", textAlign: "center", color: "#94a3b8", fontSize: 12 }}>
                              No tasks assigned to {activeStudent?.name} yet. Use the input box above to assign one.
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      /* VIEW B: All Mentees Assigned Tasks Roster */
                      <div>
                        {/* Search & Filter Bar */}
                        <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                          <div style={{ position: "relative", flex: 1, minWidth: 160 }}>
                            <Search size={13} style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
                            <input
                              type="text"
                              placeholder="Filter by student name, CP ID, task..."
                              value={rosterSearch}
                              onChange={(e) => setRosterSearch(e.target.value)}
                              style={{
                                width: "100%",
                                height: 32,
                                paddingLeft: 28,
                                paddingRight: 8,
                                borderRadius: 7,
                                border: "1px solid #cbd5e1",
                                fontSize: 11.5,
                                outline: "none",
                                boxSizing: "border-box",
                              }}
                            />
                          </div>

                          <select
                            value={rosterStatusFilter}
                            onChange={(e) => setRosterStatusFilter(e.target.value)}
                            style={{
                              height: 32, padding: "0 8px", borderRadius: 7,
                              border: "1px solid #cbd5e1", fontSize: 11.5, outline: "none",
                              background: "#fff", cursor: "pointer",
                            }}
                          >
                            <option value="all">All Statuses</option>
                            <option value="completed">Completed Only</option>
                            <option value="pending">Pending Only</option>
                          </select>
                        </div>

                        {/* Roster Items */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 7, maxHeight: 360, overflowY: "auto" }}>
                          {loadingAllTasks ? (
                            <div style={{ padding: "30px 0", textAlign: "center", color: "#94a3b8", fontSize: 12 }}>
                              <RefreshCw size={15} style={{ animation: "cp-spin 1s linear infinite", margin: "0 auto 6px" }} />
                              Loading all mentees tasks...
                            </div>
                          ) : allMenteesTasks.length === 0 ? (
                            <div style={{ padding: "26px 10px", textAlign: "center", color: "#94a3b8", fontSize: 12 }}>
                              No assigned tasks found across any of your mentees.
                            </div>
                          ) : (
                            allMenteesTasks
                              .filter((t) => {
                                if (rosterStatusFilter === "completed" && !t.completed) return false;
                                if (rosterStatusFilter === "pending" && t.completed) return false;
                                if (rosterSearch.trim()) {
                                  const q = rosterSearch.toLowerCase().trim();
                                  return (
                                    t.studentName?.toLowerCase().includes(q) ||
                                    t.studentId?.toLowerCase().includes(q) ||
                                    t.text?.toLowerCase().includes(q)
                                  );
                                }
                                return true;
                              })
                              .map((t, idx) => (
                                <div
                                  key={t.id || idx}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    padding: "9px 12px",
                                    borderRadius: 9,
                                    background: t.completed ? "#f0fdf4" : "#ffffff",
                                    border: `1px solid ${t.completed ? "#bbf7d0" : "#e2e8f0"}`,
                                    gap: 10,
                                    fontSize: 11.5,
                                  }}
                                >
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 3 }}>
                                      <span style={{ fontWeight: 800, color: "#0f172a" }}>{t.studentName}</span>
                                      <span style={{ fontFamily: "monospace", color: "#64748b", fontSize: 10.5 }}>({t.studentId})</span>
                                      <span style={{ fontSize: 9.5, fontWeight: 700, color: "#2563eb", background: "#eff6ff", padding: "1px 5px", borderRadius: 4 }}>
                                        {t.studentGroup}
                                      </span>
                                    </div>
                                    <div style={{ color: t.completed ? "#166534" : "#334155", fontWeight: 500, lineHeight: 1.4 }}>
                                      {t.text}
                                    </div>
                                  </div>

                                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                                    {t.completed ? (
                                      <span style={{ fontSize: 10, fontWeight: 800, color: "#16a34a", background: "#dcfce7", padding: "2px 7px", borderRadius: 4 }}>
                                        Completed
                                      </span>
                                    ) : (
                                      <span style={{ fontSize: 10, fontWeight: 700, color: "#ea580c", background: "#fff7ed", padding: "2px 7px", borderRadius: 4 }}>
                                        Pending
                                      </span>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveId(t.studentId);
                                        setTaskStudioTab("mentee");
                                      }}
                                      style={{
                                        padding: "4px 8px",
                                        borderRadius: 6,
                                        border: "1px solid #e2e8f0",
                                        background: "#fff",
                                        color: ACCENT,
                                        fontWeight: 700,
                                        fontSize: 10.5,
                                        cursor: "pointer",
                                      }}
                                    >
                                      Open →
                                    </button>
                                  </div>
                                </div>
                              ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: CBT Tests & Mentor Upload Codes */}
            {activeTab === "cbt" && (
              <MentorCBT
                token={token}
                students={students}
                activeStudentId={activeId}
              />
            )}

            {/* TAB 5: All Mentees Matrix (Complete scores for all students) */}
            {activeTab === "matrix" && (
              <AllMenteesMatrix
                token={token}
                refreshSignal={accessRefreshTick}
                onSelectStudent={(sid) => {
                  setActiveId(sid);
                  setActiveTab("workspace");
                }}
                onOpenEmail={(sid) => openEmailForStudent(sid)}
              />
            )}
          </main>
        </div>
      </div>
      </div>

      <style>{`
        .cp-spin { animation: cp-spin 0.9s linear infinite; }
        @keyframes cp-spin { to { transform: rotate(360deg); } }
        @media (prefers-reduced-motion: reduce) { .cp-spin { animation-duration: 2.4s; } }
      `}</style>
    </>
  );
}
