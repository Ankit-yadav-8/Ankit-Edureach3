import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  GraduationCap, LineChart as LineIcon, Mail, Activity,
  Flame, Clock, CheckCircle2, Target, TrendingUp, TrendingDown, Plus, Sparkles,
  ShieldCheck, ArrowRight, Users, BarChart3, Rocket, Zap, Crosshair, Timer,
  ListChecks, Lock, Loader2, RotateCw, Pencil, Trash2, CalendarDays, Brain,
  BookOpen, Minus, Trophy, Send, Lightbulb, Hourglass, AlertCircle,
  Menu, X, PanelLeftClose, PanelLeftOpen, ArrowLeft, LayoutDashboard, Layers, Award, ClipboardList
} from "lucide-react";
import { useAuth } from "../auth/AuthContext.jsx";
import {
  apiMyEnrollments, apiSendOtp, apiVerifyOtp, apiLogin, apiSendParentReport,
  apiMyMentorTasks, apiMyMentor, apiGetProgress, apiSaveProgress,
} from "../auth/api.js";
import { Trend, Gauge, CenterDonut, DonutLegend, Bars } from "../components/Charts.jsx";
import { predictRank, maxPerSubject, maxTotal } from "../utils/rankPredictor.js";
import PlanExpiredModal from "../components/PlanExpiredModal.jsx";
import { purchasePathForPlan, subscribePlanAccessEvents } from "../utils/planAccess.js";

const ORANGE = "#FF693D";
const ACCENT = "#FF693D";
const GOLD = "#FF693D";
const GREEN = "#15a06e";
const NAVY = "#0d1b3e";
const INK = "#1a1a2e";
const MUTE = "#5b6472";
const SORA = "'Sora', system-ui, sans-serif";
const INTER = "'Inter', system-ui, sans-serif";
/* ── tiny localStorage helpers (per-user persistence) ─────────────── */
const load = (key, fallback) => {
  try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; }
  catch { return fallback; }
};
const save = (key, val) => { try { localStorage.setItem(key, JSON.stringify(val)); } catch {} };

// Local calendar day (YYYY-MM-DD). Deliberately NOT toISOString(), which is
// UTC - past midnight in IST (UTC+5:30) that rolls the date back a day, so
// "today" showed yesterday and the log/streak landed on the wrong date.
const isoDay = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};
// `iso` is a local YYYY-MM-DD from isoDay - parse its parts as a local date so
// the label matches the day exactly, never off by one from a UTC re-parse.
const fmtDay = (iso) => {
  if (!iso) return "-";
  const parts = String(iso).split("-").map(Number);
  if (parts.length < 3 || parts.some(isNaN)) return String(iso);
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  return isNaN(dt.getTime()) ? String(iso) : dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
};
const fmtFull = (d) => {
  if (!d) return "-";
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? "-" : dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const round1 = (n) => Math.round(Number(n || 0) * 10) / 10;
const inr = (n) => Number(n || 0).toLocaleString("en-IN");

/* ── subjects per exam track (JEE/NEET unified Chemistry) ─────── */
function subjectsFor(exam) {
  const e = String(exam || "").toLowerCase();
  if (e.includes("foundation")) return ["Maths", "Science"];
  if (e.includes("neet") && !e.includes("jee")) return ["Physics", "Chemistry", "Biology"];
  return ["Physics", "Chemistry", "Maths"]; // JEE / generic
}
const SUBJECT_COLORS = {
  Physics: "#6366f1",
  Chemistry: "#10b981",
  "Physical Chemistry": "#10b981",
  "Organic Chemistry": "#10b981",
  "Inorganic Chemistry": "#10b981",
  Maths: "#FF693D",
  Biology: "#ec4899",
  Science: "#06b6d4",
};
const subColor = (s) => SUBJECT_COLORS[s] || "#6366f1";
const SHORT = {
  Physics: "Phy",
  Chemistry: "Chem",
  "Physical Chemistry": "Chem",
  "Organic Chemistry": "Chem",
  "Inorganic Chemistry": "Chem",
  Maths: "Math",
  Biology: "Bio",
  Science: "Sci",
};
const shortName = (s) => SHORT[s] || s;
// Recharts treats dots in a dataKey as a nested path, so chart keys must be
// alphanumeric - labels can still be the pretty short names.
const keyOf = (s) => String(s).replace(/[^a-zA-Z0-9]/g, "");

/* subject hours/tasks for one day - tolerant of the old number-only shape & rolls up legacy split chemistry */
const subVal = (entry, s) => {
  if (!entry?.subjects) return { h: 0, t: 0 };
  let h = 0, t = 0;
  const direct = entry.subjects[s];
  if (direct != null) {
    if (typeof direct === "number") h += direct;
    else {
      h += Number(direct.h) || 0;
      t += Number(direct.t) || 0;
    }
  }
  // If querying "Chemistry", roll up any historical split parts
  if (s === "Chemistry") {
    for (const legKey of ["Physical Chemistry", "Organic Chemistry", "Inorganic Chemistry"]) {
      const leg = entry.subjects[legKey];
      if (leg != null) {
        if (typeof leg === "number") h += leg;
        else {
          h += Number(leg.h) || 0;
          t += Number(leg.t) || 0;
        }
      }
    }
  }
  return { h: round1(h), t };
};

const STRENGTHS = {
  weak:   { label: "Weak",   color: "#ef4444" },
  medium: { label: "Medium", color: "#f59e0b" },
  strong: { label: "Strong", color: "#22c55e" },
};
const CATEGORIES = ["General", "OBC-NCL", "EWS", "SC", "ST"];

const WEEK_TARGET_HRS = 40;
const MAX_LOGS_PER_DAY = 3; // student may add/update today's log up to 3× a day

// JEE Advanced runs as TWO 3-hour papers (P1 + P2), logged together in one
// place. Each paper carries ~60 marks/subject (180/paper · 360 combined) and
// runs 180 minutes - so the full exam is 6 hours (3h + 3h).
const isAdv = (type) => type === "adv";
const ADV_PAPER_SUB_MAX = 60;    // marks per subject in one Advanced paper
const ADV_PAPER_TOTAL   = 180;   // marks per Advanced paper
const ADV_FULL_TOTAL    = 360;   // both papers combined (indicative - varies by year)
const ADV_FULL_QUESTIONS = 102;  // typical total questions across both papers (varies by year)
const ADV_PAPER_MINUTES = 180;   // each Advanced paper is 3 hours (6h total)

/* No demo/seed data: an enrolled student's dashboard starts empty and fills in
   only as they log real work. (Earlier builds seeded the last 7 days, which then
   got persisted to the server and showed as fake hours/tests - see the
   pre-enrolment purge in the body.) */

function streakOf(entries) {
  const list = Array.isArray(entries) ? entries.filter((e) => e && e.date && Number(e.hours) > 0) : [];
  const set = new Set(list.map((e) => isoDay(e.date)));
  let streak = 0;
  const d = new Date();
  if (!set.has(isoDay(d))) d.setDate(d.getDate() - 1);
  while (set.has(isoDay(d))) { streak++; d.setDate(d.getDate() - 1); }
  return streak;
}

function weekKey(d = new Date()) {
  const dt = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const yStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const wk = Math.ceil((((dt - yStart) / 86400000) + 1) / 7);
  return `${dt.getUTCFullYear()}-W${wk}`;
}

/* ════════════════════════════════════════════════════════════════
   DEFAULT EXPORT - auth + OTP security gate, then the dashboard
   ════════════════════════════════════════════════════════════════ */
export default function MentorshipDashboard() {
  const { user, isLoggedIn, openLogin } = useAuth();
  const [searchParams] = useSearchParams();
  // Which batch's dashboard to open (a student may own several). Drives both the
  // per-plan localStorage namespace and the batch the community is scoped to.
  const urlPlan = searchParams.get("plan") || "";
  const emailKey = (user?.email || "guest").toLowerCase();
  const OTP_OK_KEY = `mdash:otpok:${emailKey}`;

  const [otpOk, setOtpOk] = useState(() => {
    // If the student is already logged in with an authenticated session, allow direct dashboard access
    if (isLoggedIn) return true;
    try { return sessionStorage.getItem(OTP_OK_KEY) === "1"; } catch { return false; }
  });

  useEffect(() => {
    if (isLoggedIn) {
      if (user?.email) {
        try { sessionStorage.setItem(`mdash:otpok:${user.email.toLowerCase()}`, "1"); } catch {}
      }
      setOtpOk(true);
    }
  }, [isLoggedIn, user?.email]);

  useEffect(() => {
    const prev = document.title;
    document.title = "Mentorship Dashboard · Campus Point";
    return () => { document.title = prev; };
  }, []);

  if (!isLoggedIn) {
    return (
      <section style={{ minHeight: "70vh", display: "grid", placeItems: "center", padding: "120px 16px 60px" }}>
        <div style={{ textAlign: "center", maxWidth: 380 }}>
          <div style={{ width: 64, height: 64, borderRadius: 20, background: `${ORANGE}15`, display: "grid", placeItems: "center", margin: "0 auto 16px" }}>
            <ShieldCheck size={30} color={ORANGE} />
          </div>
          <h2 style={{ fontFamily: "Sora", fontWeight: 800, color: NAVY, fontSize: "1.5rem", margin: "0 0 8px" }}>Please log in</h2>
          <p style={{ color: "#6b7280", marginBottom: 18 }}>Log in to open your personal mentorship dashboard.</p>
          <button onClick={openLogin} style={{ background: ORANGE, color: "#fff", border: "none", padding: "12px 22px", borderRadius: 12, fontWeight: 700, cursor: "pointer", fontFamily: "Sora" }}>Log in</button>
        </div>
      </section>
    );
  }

  if (!otpOk) {
    return (
      <OtpGate
        email={user?.email || ""}
        name={user?.name || ""}
        onVerified={() => { try { sessionStorage.setItem(OTP_OK_KEY, "1"); } catch {} setOtpOk(true); }}
      />
    );
  }

  // Remount the body when the selected batch changes so every per-plan piece
  // (localStorage namespace, study data, community) re-initialises cleanly.
  return <DashboardBody key={urlPlan || "default"} urlPlan={urlPlan} />;
}

/* ════════════════════════════════════════════════════════════════
   OTP SECURITY GATE
   ════════════════════════════════════════════════════════════════ */
function OtpGate({ email, name, onVerified }) {
  const navigate = useNavigate();
  const [step, setStep] = useState("intro"); // intro | code | password
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });

  const masked = (() => {
    const [u, d] = String(email || "").split("@");
    if (!d) return email;
    const head = u.length <= 2 ? u : u.slice(0, 2) + "•".repeat(Math.max(1, u.length - 2));
    return `${head}@${d}`;
  })();

  const send = async () => {
    setBusy(true); setMsg({ type: "", text: "" });
    try {
      const r = await apiSendOtp({ email, name });
      setMsg({ type: "ok", text: r.devCode ? `Dev OTP: ${r.devCode}` : "Code sent - check your inbox & spam folder." });
      setStep("code");
    } catch (e) {
      setMsg({ type: "err", text: e.message || "Couldn't send the code. Try again." });
    } finally { setBusy(false); }
  };

  const verify = async () => {
    if (code.length < 6) return;
    setBusy(true); setMsg({ type: "", text: "" });
    try {
      await apiVerifyOtp({ email, code });
      onVerified();
    } catch (e) {
      setMsg({ type: "err", text: e.message || "Incorrect code. Try again." });
    } finally { setBusy(false); }
  };

  // Password is a second way to prove the same thing the OTP proves: that the
  // person at the keyboard is this account's owner, not just someone on a
  // logged-in device. It re-checks the sign-up password server-side against this
  // account's own email - so it can't be used to open anyone else's dashboard.
  const verifyPassword = async () => {
    if (!password) return;
    setBusy(true); setMsg({ type: "", text: "" });
    try {
      await apiLogin({ email, password });
      onVerified();
    } catch (e) {
      setMsg({ type: "err", text: e.message || "Incorrect password. Try again." });
    } finally { setBusy(false); }
  };

  // The card is centred, so top padding only shifts it by half of what you add -
  // 120px sat it too close under the fixed header on short, wide viewports.
  // minHeight drops to 88vh so the extra headroom actually moves the card down
  // rather than just making the section taller than the screen.
  return (
    <section style={{ background: "var(--page-bg)", minHeight: "88vh", display: "grid", placeItems: "center", padding: "180px 16px 72px" }}>
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
        style={{ width: "100%", maxWidth: 440, background: "var(--page-bg)", borderRadius: 24, border: "1px solid rgba(255, 105, 61,.18)", padding: "34px 30px", boxShadow: "0 30px 70px -40px rgba(13,27,62,.5)", position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 4, background: `linear-gradient(90deg,${ORANGE},${GREEN})` }} />

        <div style={{ width: 62, height: 62, borderRadius: 18, background: `linear-gradient(135deg,${ORANGE}1a,${GREEN}1a)`, border: `1px solid ${ORANGE}33`, display: "grid", placeItems: "center", margin: "0 auto 16px" }}>
          <Lock size={28} color={ORANGE} />
        </div>
        <h2 style={{ fontFamily: "Sora", fontWeight: 800, color: NAVY, fontSize: "1.45rem", margin: 0, textAlign: "center", letterSpacing: "-0.4px" }}>
          Verify it's you
        </h2>
        <p style={{ color: MUTE, fontSize: 14, lineHeight: 1.6, textAlign: "center", margin: "10px 0 22px" }}>
          Your mentorship dashboard is private. {step === "intro"
            ? <>We'll email a 6-digit code to <strong style={{ color: NAVY }}>{masked}</strong> - or just use your password.</>
            : step === "password"
              ? <>Enter the password you use to sign in to <strong style={{ color: NAVY }}>{masked}</strong>.</>
              : <>Enter the 6-digit code we sent to <strong style={{ color: NAVY }}>{masked}</strong>.</>}
        </p>

        {step === "intro" ? (
          <>
            <button onClick={send} disabled={busy}
              style={{ width: "100%", height: 52, borderRadius: 14, border: "none", background: busy ? `${ORANGE}99` : `linear-gradient(135deg,${ORANGE},${GOLD})`, color: "#fff", fontFamily: "Sora", fontWeight: 800, fontSize: 15, cursor: busy ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 9, boxShadow: `0 12px 26px -10px ${ORANGE}` }}>
              {busy ? <><Loader2 size={18} style={{ animation: "spin .8s linear infinite" }} /> Sending code…</> : <><Mail size={18} /> Send code to my email</>}
            </button>

            {/* Waiting on an email every time is the slow path when you already
                know your password. Same proof, less friction. */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "16px 0" }}>
              <span style={{ flex: 1, height: 1, background: "#e2e8f0" }} />
              <span style={{ fontSize: 11.5, fontWeight: 700, color: "#94a3b8" }}>OR</span>
              <span style={{ flex: 1, height: 1, background: "#e2e8f0" }} />
            </div>
            <button onClick={() => { setStep("password"); setMsg({ type: "", text: "" }); }} disabled={busy}
              style={{ width: "100%", height: 48, borderRadius: 14, background: "transparent", border: `1.5px solid ${ORANGE}40`, color: ORANGE, fontFamily: "Sora", fontWeight: 800, fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
              <Lock size={16} /> Use my password instead
            </button>
          </>
        ) : step === "password" ? (
          <>
            <input
              type="password" placeholder="Your account password" value={password} autoFocus
              autoComplete="current-password"
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && verifyPassword()}
              style={{ width: "100%", fontSize: 15, color: "#1e293b", height: 54, padding: "0 16px", border: `2px solid ${password ? ORANGE : "#e2e8f0"}`, borderRadius: 14, background: password ? `${ORANGE}08` : "#f8fafc", outline: "none", boxSizing: "border-box", marginBottom: 14, fontFamily: "inherit" }}
            />
            <button onClick={verifyPassword} disabled={busy || !password}
              style={{ width: "100%", height: 52, borderRadius: 14, border: "none", background: busy || !password ? `${ORANGE}99` : `linear-gradient(135deg,${ORANGE},${GOLD})`, color: "#fff", fontFamily: "Sora", fontWeight: 800, fontSize: 15, cursor: busy || !password ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 9, boxShadow: `0 12px 26px -10px ${ORANGE}` }}>
              {busy ? <><Loader2 size={18} style={{ animation: "spin .8s linear infinite" }} /> Checking…</> : <><ShieldCheck size={18} /> Verify &amp; open dashboard</>}
            </button>
            <button onClick={() => { setStep("intro"); setPassword(""); setMsg({ type: "", text: "" }); }} disabled={busy}
              style={{ width: "100%", height: 44, marginTop: 10, borderRadius: 12, background: "transparent", border: `1.5px solid ${ORANGE}30`, color: ORANGE, fontWeight: 700, fontSize: 13.5, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7 }}>
              <Mail size={14} /> Email me a code instead
            </button>
          </>
        ) : (
          <>
            <input
              inputMode="numeric" maxLength={6} placeholder="------" value={code} autoFocus
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              onKeyDown={(e) => e.key === "Enter" && verify()}
              style={{ width: "100%", textAlign: "center", letterSpacing: "0.9em", fontSize: 32, fontWeight: 900, color: "#1e293b", height: 70, border: `2px solid ${code.length === 6 ? ORANGE : "#e2e8f0"}`, borderRadius: 16, background: code.length === 6 ? `${ORANGE}08` : "#f8fafc", outline: "none", fontFamily: "Sora, monospace", boxSizing: "border-box", marginBottom: 16 }}
            />
            <button onClick={verify} disabled={busy || code.length < 6}
              style={{ width: "100%", height: 52, borderRadius: 14, border: "none", background: busy || code.length < 6 ? `${ORANGE}99` : `linear-gradient(135deg,${ORANGE},${GOLD})`, color: "#fff", fontFamily: "Sora", fontWeight: 800, fontSize: 15, cursor: busy || code.length < 6 ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 9, boxShadow: `0 12px 26px -10px ${ORANGE}` }}>
              {busy ? <><Loader2 size={18} style={{ animation: "spin .8s linear infinite" }} /> Verifying…</> : <><ShieldCheck size={18} /> Verify & open dashboard</>}
            </button>
            <button onClick={send} disabled={busy}
              style={{ width: "100%", height: 44, marginTop: 10, borderRadius: 12, background: "transparent", border: `1.5px solid ${ORANGE}30`, color: ORANGE, fontWeight: 700, fontSize: 13.5, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7 }}>
              <RotateCw size={14} /> Resend code
            </button>
          </>
        )}

        <AnimatePresence>
          {msg.text && (
            <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              style={{ marginTop: 14, borderRadius: 12, padding: "10px 14px", fontSize: 13, fontWeight: 700, lineHeight: 1.5, background: msg.type === "ok" ? "#f0fdf4" : "#fff1f2", border: `1.5px solid ${msg.type === "ok" ? "#86efac" : "#fca5a5"}`, color: msg.type === "ok" ? "#166534" : "#991b1b" }}>
              {msg.text}
            </motion.div>
          )}
        </AnimatePresence>

        <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid #f1f5f9", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#94a3b8" }}>
            <ShieldCheck size={13} color={GREEN} /> Extra security for your data
          </span>
          <button onClick={() => navigate("/dashboard")} style={{ background: "none", border: "none", color: "#94a3b8", fontSize: 12.5, fontWeight: 600, cursor: "pointer", textDecoration: "underline", textDecorationStyle: "dotted" }}>
            Back to account
          </button>
        </div>
      </motion.div>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </section>
  );
}

/* ════════════════════════════════════════════════════════════════
   DASHBOARD BODY
   ════════════════════════════════════════════════════════════════ */
function DashboardBody({ urlPlan = "" }) {
  const { user, token } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const cachedMentors = useMemo(() => {
    try {
      const raw = localStorage.getItem("cp:plans");
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      const me = (user?.email || "").toLowerCase();
      if (!me || String(parsed?.email || "").toLowerCase() !== me) return [];
      return (Array.isArray(parsed?.plans) ? parsed.plans : []).filter((e) => String(e.plan).startsWith("mentor-"));
    } catch {
      return [];
    }
  }, [user?.email]);

  const initialMatched = useMemo(
    () => cachedMentors.find((e) => e.plan === urlPlan) || cachedMentors[0] || null,
    [cachedMentors, urlPlan]
  );

  const emailKey = (user?.email || "guest").toLowerCase();
  // Per-batch namespace so a student in more than one plan keeps separate study
  // data, tests and backlog for each. Falls back to a shared "default" slot when
  // no plan is specified (e.g. the email-link entry point).
  const planNs = urlPlan || "default";
  const TRACK_KEY = `mdash:tracking:${emailKey}:${planNs}`;
  const TEST_KEY = `mdash:tests:${emailKey}:${planNs}`;
  const BACKLOG_KEY = `mdash:backlog:${emailKey}:${planNs}`;
  const FIX_KEY = `mdash:fixdone:${emailKey}:${planNs}`;
  const WTASK_KEY = `mdash:weeklytasks:${emailKey}:${planNs}`;
  const PREFS_KEY = `mdash:reportprefs:${emailKey}:${planNs}`;
  const AUTO_KEY = `mdash:autosent:${emailKey}:${planNs}`;
  const TREM_KEY = `mdash:testremind:${emailKey}:${planNs}`; // day the test nudge was dismissed
  const CHAP_KEY = `mdash:chapters:${emailKey}:${planNs}`; // mentor chapter-strength + weekly coverage

  // One-time migration & canonical batch fallback: preserves study history across
  // legacy slots and Buy Again renewals (e.g. mentor-neet-2027 <-> mentor-neet-2027-6m).
  const canonicalNs = planNs.replace(/-(6m|intl|call)$/, "");
  const loadScoped = (scopedKey, legacyKey, fallback) => {
    const scoped = load(scopedKey, null);
    if (scoped != null) return scoped;
    if (canonicalNs && canonicalNs !== planNs) {
      const siblingKey = scopedKey.replace(`:${planNs}`, `:${canonicalNs}`);
      const sibling = load(siblingKey, null);
      if (sibling != null) { save(scopedKey, sibling); return sibling; }
    }
    const legacy = load(legacyKey, null);
    if (legacy != null) { save(scopedKey, legacy); return legacy; }
    return fallback;
  };
  const L_TRACK = `mdash:tracking:${emailKey}`;
  const L_TEST = `mdash:tests:${emailKey}`;
  const L_BACKLOG = `mdash:backlog:${emailKey}`;
  const L_FIX = `mdash:fixdone:${emailKey}`;
  const L_WTASK = `mdash:weeklytasks:${emailKey}`;
  const L_PREFS = `mdash:reportprefs:${emailKey}`;
  const L_AUTO = `mdash:autosent:${emailKey}`;

  // The batch this dashboard is scoped to (resolved from cache first, then verified against enrolments).
  const [selectedPlan, setSelectedPlan] = useState(() => initialMatched?.plan || urlPlan || "");
  const [myBatches, setMyBatches] = useState(() =>
    cachedMentors.map((e) => ({ plan: e.plan, label: e.batchLabel || e.planLabel || e.plan }))
  );

  const [planLabel, setPlanLabel] = useState(() => initialMatched?.planLabel || initialMatched?.plan || "Mentorship Program");
  const [planExam, setPlanExam] = useState(() =>
    initialMatched
      ? (initialMatched.targetExam || (String(initialMatched.plan).includes("neet") ? "NEET" : String(initialMatched.plan).includes("foundation") ? "Foundation" : "JEE"))
      : "JEE / NEET"
  );
  // Identity shown in the left ID card (student ID, batch, validity window).
  const [identity, setIdentity] = useState(() =>
    initialMatched
      ? {
          studentId: initialMatched.studentId || "",
          batchLabel: initialMatched.batchLabel || initialMatched.planLabel || initialMatched.plan,
          enrolledOn: initialMatched.firstEnrolledAt || initialMatched.createdAt || null,
          validUntil: initialMatched.validUntil || null,
          status: (initialMatched.validUntil && new Date(initialMatched.validUntil) < new Date()) ? "expired" : "active",
        }
      : { studentId: "", batchLabel: "", enrolledOn: null, validUntil: null, status: "" }
  );
  const subjects = useMemo(() => subjectsFor(planExam), [planExam]);
  const isFoundation = /foundation/i.test(planExam);
  const isNEET = /neet/i.test(planExam) && !/jee/i.test(planExam);
  const rankEnabled = /jee/i.test(planExam) && !isFoundation;

  const [entries, setEntries] = useState(() => loadScoped(TRACK_KEY, L_TRACK, []) || []);
  const [tests, setTests] = useState(() => loadScoped(TEST_KEY, L_TEST, []) || []);
  const [backlog, setBacklog] = useState(() => loadScoped(BACKLOG_KEY, L_BACKLOG, []) || []);
  const [fixDone, setFixDone] = useState(() => loadScoped(FIX_KEY, L_FIX, {}));
  const [weeklyTasks, setWeeklyTasks] = useState(() => loadScoped(WTASK_KEY, L_WTASK, []));
  // Chapter strength + this-week coverage - [{ id, subject, topic, strength, coverage }]
  const [chapterLog, setChapterLog] = useState(() => load(CHAP_KEY, []));
  const [chapForm, setChapForm] = useState({ subject: "", topic: "", strength: "weak", coverage: "" });

  const todayIso = isoDay(new Date());
  const todayEntry = (Array.isArray(entries) ? entries : []).find(
    (e) => e && (e.date === todayIso || isoDay(e.date) === todayIso)
  );

  const [logForm, setLogForm] = useState({ subjects: {}, tasksTotal: "", routine: true });
  const [editingLog, setEditingLog] = useState(false); // re-open today's log to update it
  const [testForm, setTestForm] = useState({ name: "", type: "main", total: "300", scored: "", correct: "", wrong: "", skipped: "", silly: "", sillyTopic: "", overspent: "", weak: "", mp: "", mc: "", mm: "", mp2: "", mc2: "", mm2: "", advTotal: String(ADV_FULL_TOTAL), advQuestions: String(ADV_FULL_QUESTIONS), category: "General", times: {} });
  const [blForm, setBlForm] = useState({ subject: "", topic: "", strength: "weak", targetDate: "" });
  const [wtInput, setWtInput] = useState("");
  const [wtEdit, setWtEdit] = useState({ id: null, text: "" });
  const [parentEmail, setParentEmail] = useState(() => initialMatched?.parentEmail || "");
  const [weeklyState, setWeeklyState] = useState({ sending: false, msg: { type: "", text: "" } });
  const [dailyState, setDailyState] = useState({ sending: false, msg: { type: "", text: "" } });
  const [alertState, setAlertState] = useState({ sending: false, msg: { type: "", text: "" } });
  const [reportPrefs, setReportPrefs] = useState(() => loadScoped(PREFS_KEY, L_PREFS, { autoWeekly: true, autoDaily: true, autoBacklogAlert: true }));
  const [lastAuto, setLastAuto] = useState(() => loadScoped(AUTO_KEY, L_AUTO, { weekly: "", daily: "", backlog: "" }));
  // "Did you take a test?" nudge: which day it was snoozed, and the Yes/No stage.
  const [testRemindSnooze, setTestRemindSnooze] = useState(() => load(TREM_KEY, ""));
  const [testAskStage, setTestAskStage] = useState("ask"); // "ask" → "confirm"
  // Weekly tasks the mentor/admin assigned for this student (shown as suggested).
  const [mentorTasks, setMentorTasks] = useState([]);
  // The mentor assigned to this student ID - { name, college } - for the header.
  const [mentor, setMentor] = useState(null);
  const [revokedPlanInfo, setRevokedPlanInfo] = useState(() =>
    initialMatched && initialMatched.accessStatus === "revoked"
      ? {
          plan: initialMatched.plan,
          planLabel: initialMatched.planLabel || initialMatched.plan,
          purchasePath: initialMatched.purchasePath || purchasePathForPlan(initialMatched.plan),
        }
      : null
  );
  // True once this batch's data has been pulled from the server, so the save
  // effect won't overwrite the server with local seed data before it loads.
  const [progressLoaded, setProgressLoaded] = useState(false);

  // Resolve the real plan for THIS dashboard + subscribe to real-time access changes.
  const syncEnrollments = useCallback(() => {
    if (!token) return;
    apiMyEnrollments(token)
      .then((d) => {
        const allEnr = d.enrollments || [];
        try {
          const me = (user?.email || "").toLowerCase();
          if (me) localStorage.setItem("cp:plans", JSON.stringify({ email: me, plans: allEnr }));
        } catch {}
        const mentors = allEnr.filter((e) => String(e.plan).startsWith("mentor-"));
        setMyBatches(
          mentors
            .filter((e) => e.accessStatus !== "revoked")
            .map((e) => ({ plan: e.plan, label: e.batchLabel || e.planLabel || e.plan }))
        );
        const canon = (p) => String(p || "").replace(/-(6m|intl|call)$/, "");
        const m =
          (urlPlan ? mentors.find((e) => e.plan === urlPlan && e.accessStatus !== "revoked") : null) ||
          (urlPlan ? mentors.find((e) => canon(e.plan) === canon(urlPlan) && e.accessStatus !== "revoked") : null) ||
          (urlPlan ? mentors.find((e) => e.plan === urlPlan) : null) ||
          (urlPlan ? mentors.find((e) => canon(e.plan) === canon(urlPlan)) : null) ||
          mentors.find((e) => e.accessStatus !== "revoked") ||
          mentors[0];
        if (m) {
          if (m.accessStatus === "revoked") {
            setRevokedPlanInfo({
              plan: m.plan,
              planLabel: m.planLabel || m.plan,
              enrollment: m,
            });
            return;
          }
          setRevokedPlanInfo(null);
          setSelectedPlan(m.plan);
          setPlanLabel(m.planLabel || m.plan);
          setPlanExam(m.targetExam || (String(m.plan).includes("neet") ? "NEET" : String(m.plan).includes("foundation") ? "Foundation" : "JEE"));
          setParentEmail(m.parentEmail || "");
          setIdentity({
            studentId: m.studentId || "",
            batchLabel: m.batchLabel || m.planLabel || m.plan,
            enrolledOn: m.firstEnrolledAt || m.createdAt || null,
            validUntil: m.validUntil || null,
            status: (m.validUntil && new Date(m.validUntil) < new Date()) ? "expired" : "active",
          });
        }
      })
      .catch(() => {});
  }, [token, urlPlan, user?.email]);

  useEffect(() => {
    if (!token) return;
    syncEnrollments();

    const unsub = subscribePlanAccessEvents({
      token,
      pollMs: 15000,
      onEvent: () => {
        syncEnrollments();
      },
    });

    return () => {
      unsub();
    };
  }, [token, syncEnrollments]);

  // Pull the mentor-assigned weekly tasks and mentor details, refreshing
  // whenever the batch changes, on tab focus, or every 30s so new assignments
  // appear live without needing a manual page reload.
  const refreshMentorTasksAndInfo = useCallback(() => {
    if (!token || (!identity.studentId && !selectedPlan)) return;
    apiMyMentorTasks(token, identity.studentId, selectedPlan)
      .then((d) => {
        if (Array.isArray(d?.tasks)) setMentorTasks(d.tasks);
      })
      .catch(() => {});
    apiMyMentor(token, identity.studentId, selectedPlan)
      .then((d) => {
        if (d && "mentor" in d) setMentor(d.mentor || null);
      })
      .catch(() => {});
  }, [token, identity.studentId, selectedPlan]);

  useEffect(() => {
    if (!token || (!identity.studentId && !selectedPlan)) {
      setMentorTasks([]);
      setMentor(null);
      return;
    }
    refreshMentorTasksAndInfo();
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshMentorTasksAndInfo();
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") refreshMentorTasksAndInfo();
    }, 30000);
    return () => {
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(interval);
    };
  }, [token, identity.studentId, selectedPlan, refreshMentorTasksAndInfo]);

  // Cross-device sync - LOAD this batch's saved study data from the server so
  // every device shows the same logs/tests/backlog/tasks. The server copy wins
  // over local when present; if the server has none yet, the save effect below
  // seeds it from this device.
  useEffect(() => {
    if (!token || !selectedPlan) return;
    let alive = true;
    setProgressLoaded(false);
    apiGetProgress(token, selectedPlan)
      .then((r) => {
        if (!alive) return;
        const d = r?.data;
        if (d && typeof d === "object") {
          if (Array.isArray(d.entries)) setEntries(d.entries);
          if (Array.isArray(d.tests)) setTests(d.tests);
          if (Array.isArray(d.backlog)) setBacklog(d.backlog);
          if (Array.isArray(d.weeklyTasks)) setWeeklyTasks(d.weeklyTasks);
          if (Array.isArray(d.chapterLog)) setChapterLog(d.chapterLog);
          if (d.fixDone && typeof d.fixDone === "object") setFixDone(d.fixDone);
          if (d.reportPrefs && typeof d.reportPrefs === "object") setReportPrefs(d.reportPrefs);
          if (d.lastAuto && typeof d.lastAuto === "object") setLastAuto(d.lastAuto);
        }
        setProgressLoaded(true);
      })
      .catch((err) => {
        if (!alive) return;
        if (err?.data?.code === "PLAN_REVOKED") {
          setRevokedPlanInfo({
            plan: err.data.plan || selectedPlan,
            planLabel,
            purchasePath: err.data.purchasePath || purchasePathForPlan(selectedPlan),
          });
          return;
        }
        setProgressLoaded(true);
      });
    return () => { alive = false; };
  }, [token, selectedPlan]);

  // Cross-device sync - SAVE the study data back to the server (debounced) on
  // any change, AND flush immediately if navigating away / hiding tab so no
  // study log or test score is ever lost in an un-fired debounce timer.
  const pendingSaveRef = useRef(null);
  const saveTimerRef = useRef(null);

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    if (!pending) return;
    pendingSaveRef.current = null;
    apiSaveProgress(pending.token, pending.plan, pending.data, { keepalive: true }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!token || !selectedPlan || !progressLoaded) return;
    const data = { entries, tests, backlog, weeklyTasks, chapterLog, fixDone, reportPrefs, lastAuto };
    pendingSaveRef.current = { token, plan: selectedPlan, data };
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(flushPendingSave, 350);
  }, [token, selectedPlan, progressLoaded, entries, tests, backlog, weeklyTasks, chapterLog, fixDone, reportPrefs, lastAuto, flushPendingSave]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flushPendingSave();
    };
    window.addEventListener("pagehide", flushPendingSave);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flushPendingSave);
      document.removeEventListener("visibilitychange", onHide);
      flushPendingSave();
    };
  }, [token, selectedPlan, flushPendingSave]);

  // Purge any pre-enrolment demo residue. Earlier builds seeded the last 7 days
  // and persisted it, so a student who joined on (say) Thursday could show fake
  // Mon–Wed hours and old mock tests. You can't have logged study for a batch
  // before you enrolled in it, so anything dated before the enrolment day is not
  // real - drop it. The debounced save above then writes the cleaned copy back.
  useEffect(() => {
    if (!progressLoaded || !identity.enrolledOn) return;
    const enrollDay = isoDay(identity.enrolledOn);
    setEntries((prev) => {
      const clean = prev.filter((e) => e.date && e.date >= enrollDay);
      return clean.length === prev.length ? prev : clean;
    });
    setTests((prev) => {
      const clean = prev.filter((t) => !t.date || t.date >= enrollDay);
      return clean.length === prev.length ? prev : clean;
    });
  }, [progressLoaded, identity.enrolledOn]);

  // Switch to another of the student's batches - re-points the URL, which
  // remounts the body against that batch's data + community.
  const switchBatch = (plan) => {
    if (!plan || plan === selectedPlan) return;
    navigate(`/mentorship-dashboard?plan=${encodeURIComponent(plan)}`);
  };

  useEffect(() => { save(TRACK_KEY, entries); }, [TRACK_KEY, entries]);
  useEffect(() => { save(TEST_KEY, tests); }, [TEST_KEY, tests]);
  useEffect(() => { save(BACKLOG_KEY, backlog); }, [BACKLOG_KEY, backlog]);
  useEffect(() => { save(FIX_KEY, fixDone); }, [FIX_KEY, fixDone]);
  useEffect(() => { save(WTASK_KEY, weeklyTasks); }, [WTASK_KEY, weeklyTasks]);
  useEffect(() => { save(PREFS_KEY, reportPrefs); }, [PREFS_KEY, reportPrefs]);
  useEffect(() => { save(AUTO_KEY, lastAuto); }, [AUTO_KEY, lastAuto]);
  useEffect(() => { save(TREM_KEY, testRemindSnooze); }, [TREM_KEY, testRemindSnooze]);
  useEffect(() => { save(CHAP_KEY, chapterLog); }, [CHAP_KEY, chapterLog]);

  /* ── derived tracking metrics (with complete null & missing-date safety) ── */
  const sorted = useMemo(() => {
    const list = Array.isArray(entries) ? [...entries].filter((e) => e && typeof e === "object") : [];
    return list.sort((a, b) => String(a?.date || "").localeCompare(String(b?.date || "")));
  }, [entries]);

  // Build a CONTINUOUS run of the last N calendar days rather than the last N
  // *records*. If a day was never logged (student missed an update), it surfaces
  // as a real 0-hour slot instead of being skipped - so the graph never drops a
  // day, and week totals count the miss as 0h (not "6 days only").
  const zeroDay = (iso) => ({ date: iso, hours: 0, subjects: {}, tasksDone: 0, tasksTotal: 0, routine: false, missed: true });
  const lastNDays = (n, offsetDays = 0) => {
    const valid = (Array.isArray(entries) ? entries : []).filter((e) => e && e.date);
    const byDate = new Map(valid.map((e) => [isoDay(e.date), e]));
    const base = new Date();
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(base);
      d.setDate(base.getDate() - i - offsetDays);
      const iso = isoDay(d);
      out.push(byDate.get(iso) || zeroDay(iso));
    }
    return out;
  };
  const last7 = useMemo(() => lastNDays(7), [entries]);        // today-6 … today
  const prevWeek = useMemo(() => lastNDays(7, 7), [entries]);  // today-13 … today-7
  const weekHours = last7.reduce((s, e) => s + Number(e?.hours || 0), 0);
  const prevWeekHours = prevWeek.reduce((s, e) => s + Number(e?.hours || 0), 0);
  const latestTrack = sorted[sorted.length - 1];
  const tasksLabel = latestTrack ? `${latestTrack.tasksDone ?? 0} / ${latestTrack.tasksTotal ?? 0}` : "-";
  const streak = streakOf(sorted);
  const goalPct = Math.min(100, Math.round((weekHours / WEEK_TARGET_HRS) * 100));
  const maxH = Math.max(1, ...last7.map((e) => Number(e?.hours || 0)));
  const routineDays = last7.filter((e) => e?.routine).length;
  const routinePct = last7.length ? Math.round((routineDays / last7.length) * 100) : 0;

  const subjAgg = (es, key) => {
    const m = Object.fromEntries(subjects.map((s) => [s, 0]));
    (es || []).forEach((e) => subjects.forEach((s) => { m[s] += (subVal(e, s)?.[key] || 0); }));
    return m;
  };
  const thisWkH = useMemo(() => subjAgg(last7, "h"), [last7, subjects]);
  const lastWkH = useMemo(() => subjAgg(prevWeek, "h"), [prevWeek, subjects]);
  const thisWkT = useMemo(() => subjAgg(last7, "t"), [last7, subjects]);
  const subjectPie = subjects.map((s) => ({ name: shortName(s), value: round1(thisWkH[s]) })).filter((x) => x.value > 0);
  const subjectPieColors = subjects.filter((s) => round1(thisWkH[s]) > 0).map(subColor);
  const subjectPieTotal = subjectPie.reduce((sum, x) => sum + x.value, 0);
  const subjectLines = subjects.map((s) => ({ key: keyOf(s), label: shortName(s), color: subColor(s) }));
  const subjectHourTrend = last7.map((e) => {
    const day = e?.date ? new Date(e.date).getDay() : 0;
    const row = { year: DOW[isNaN(day) ? 0 : day] || "Day" };
    subjects.forEach((s) => { row[keyOf(s)] = subVal(e, s).h; });
    return row;
  });
  const subjectTaskTrend = last7.map((e) => {
    const day = e?.date ? new Date(e.date).getDay() : 0;
    const row = { year: DOW[isNaN(day) ? 0 : day] || "Day" };
    subjects.forEach((s) => { row[keyOf(s)] = subVal(e, s).t; });
    return row;
  });
  const lowestSubject = subjects.length ? subjects.reduce((lo, s) => (thisWkH[s] < thisWkH[lo] ? s : lo), subjects[0]) : null;

  /* ── derived test metrics (safe against missing date, score, total) ── */
  const testsSorted = useMemo(() => {
    const list = Array.isArray(tests) ? [...tests].filter((t) => t && typeof t === "object") : [];
    return list.sort((a, b) => {
      const da = String(a?.date || "");
      const db = String(b?.date || "");
      if (da !== db) return da.localeCompare(db);
      return Number(a?.id || 0) - Number(b?.id || 0);
    });
  }, [tests]);
  const latest = testsSorted[testsSorted.length - 1];
  const prev = testsSorted[testsSorted.length - 2];

  const daysSinceLastTest = latest && latest.date ? Math.round((new Date(todayIso) - new Date(latest.date)) / 86400000) : Infinity;
  const showTestReminder = daysSinceLastTest >= 7 && testRemindSnooze !== todayIso;
  useEffect(() => { if (!showTestReminder) setTestAskStage("ask"); }, [showTestReminder]);
  const acc = (t) => {
    if (!t) return 0;
    const c = Number(t.correct ?? 0);
    const w = Number(t.wrong ?? 0);
    const att = c + w;
    return att ? Math.round((c / att) * 100) : 0;
  };
  const pct = (t) => {
    if (!t) return 0;
    const scored = Number(t.scored ?? t.score ?? 0);
    const total = Number(t.total ?? t.maxMarks ?? 1);
    return Math.round((scored / Math.max(1, total)) * 100);
  };
  const improvement = latest && prev && Number(prev.scored ?? prev.score) > 0
    ? Math.round(((Number(latest.scored ?? latest.score) - Number(prev.scored ?? prev.score)) / Number(prev.scored ?? prev.score)) * 100)
    : null;
  const scoreTrend = testsSorted.map((t, i) => ({
    year: t?.name || `T${i + 1}`,
    you: Number(t?.scored ?? t?.score ?? 0),
    target: Math.round(Number(t?.total ?? t?.maxMarks ?? 300) * 0.75),
  }));
  const accTrend = testsSorted.map((t, i) => ({
    year: t?.name || `T${i + 1}`,
    accuracy: acc(t),
  }));
  const sillyTrend = testsSorted.map((t, i) => {
    const nm = String(t?.name || `T${i + 1}`);
    return { name: nm.length > 9 ? `${nm.slice(0, 8)}…` : nm, silly: Number(t?.silly || 0) };
  });
  const avgSkipped = testsSorted.length ? Math.round(testsSorted.reduce((s, t) => s + Number(t?.skipped || 0), 0) / testsSorted.length) : 0;
  const latestRankTest = [...testsSorted].reverse().find((t) => t?.rank);

  /* ── weak-chapter heatmap (tests + open backlog + silly topics) ── */
  const weakRanked = useMemo(() => {
    const freq = {};
    testsSorted.forEach((t) => {
      if (!t) return;
      (t.weak || []).forEach((c) => { freq[c] = (freq[c] || 0) + 1; });
      if (t.sillyTopic) freq[t.sillyTopic] = (freq[t.sillyTopic] || 0) + 1;
    });
    (Array.isArray(backlog) ? backlog : []).filter((b) => b && !b.done && b.strength !== "strong").forEach((b) => {
      if (!b?.topic) return;
      freq[b.topic] = (freq[b.topic] || 0) + (b.strength === "weak" ? 2 : 1);
    });
    return Object.entries(freq).sort((a, b) => b[1] - a[1]);
  }, [testsSorted, backlog]);
  const maxWeak = Math.max(1, ...weakRanked.map(([, n]) => n));

  /* ── silly-mistake topics ── */
  const sillyTopics = useMemo(() => {
    const freq = {};
    testsSorted.forEach((t) => { if (t?.sillyTopic) freq[t.sillyTopic] = (freq[t.sillyTopic] || 0) + 1; });
    return Object.entries(freq).sort((a, b) => b[1] - a[1]);
  }, [testsSorted]);

  /* ── time-management review ── */
  // The paper's sections + the ideal minutes for each (all add up to a 180-min paper).
  const examSections = useMemo(() =>
    isFoundation ? ["Maths", "Science"]
    : isNEET ? ["Physics", "Chemistry", "Biology"]
    : ["Physics", "Chemistry", "Maths"], [isFoundation, isNEET]);
  const idealPace = useMemo(() =>
    isFoundation ? { Maths: 90, Science: 90 }
    : isNEET ? { Physics: 45, Chemistry: 45, Biology: 90 }
    : { Physics: 60, Chemistry: 60, Maths: 60 }, [isFoundation, isNEET]);
  const examTotalMin = useMemo(() => examSections.reduce((s, k) => s + (idealPace[k] || 0), 0), [examSections, idealPace]);

  const timeRanked = useMemo(() => {
    const freq = {};
    testsSorted.forEach((t) => { if (t?.overspent) freq[t.overspent] = (freq[t.overspent] || 0) + 1; });
    return Object.entries(freq).sort((a, b) => b[1] - a[1]);
  }, [testsSorted]);

  // Average minutes ACTUALLY spent per section, from tests where the student
  // logged their per-section time. null ⇒ no timed tests yet.
  const timedTests = useMemo(
    () => testsSorted.filter((t) => t?.times && examSections.some((sec) => Number(t.times[sec]) > 0)),
    [testsSorted, examSections]);
  const avgTimePer = useMemo(() => {
    if (!timedTests.length) return null;
    const m = Object.fromEntries(examSections.map((sec) => [sec, 0]));
    timedTests.forEach((t) => examSections.forEach((sec) => { m[sec] += Number(t?.times?.[sec]) || 0; }));
    examSections.forEach((sec) => { m[sec] = Math.round(m[sec] / timedTests.length); });
    return m;
  }, [timedTests, examSections]);

  // Bars: real "you vs target" minutes when we have timed tests; else the old
  // over-spend frequency so the card is never empty.
  const timeBars = useMemo(() =>
    avgTimePer
      ? examSections.map((sec) => ({ name: shortName(sec), you: avgTimePer[sec], target: idealPace[sec] }))
      : timeRanked.map(([s, n]) => ({ name: shortName(s), over: n })),
    [avgTimePer, examSections, idealPace, timeRanked]);
  const timeBarSeries = avgTimePer
    ? [{ key: "you", label: "You (avg)", color: "#06b6d4" }, { key: "target", label: "Target", color: "#22c55e" }]
    : [{ key: "over", label: "Over-spent (tests)", color: "#06b6d4" }];

  /* suggested pacing for the next paper */
  const pacing = useMemo(() => examSections.map((sec) => {
    const ideal = idealPace[sec];
    const spent = avgTimePer ? avgTimePer[sec] : null;
    const over = spent != null ? Math.max(0, spent - ideal) : 0;
    return { s: sec, min: ideal, base: ideal, spent, over, cap: over > 0 };
  }), [examSections, idealPace, avgTimePer]);

  // "Better timings → better paper" - what reclaiming the over-run time buys you.
  const timeInsight = useMemo(() => {
    if (!avgTimePer) return null;
    const overrun = examSections.reduce((s, sec) => s + Math.max(0, (avgTimePer[sec] || 0) - (idealPace[sec] || 0)), 0);
    const worst = examSections
      .map((sec) => [sec, (avgTimePer[sec] || 0) - (idealPace[sec] || 0)])
      .sort((a, b) => b[1] - a[1])[0];
    const minPerQ = isNEET ? 1 : 2; // ~2 min/q (JEE), ~1 min/q (NEET)
    const extraQ = Math.round(overrun / minPerQ);
    const sillyAvg = testsSorted.length
      ? Math.round(testsSorted.reduce((s, t) => s + Number(t?.silly || 0), 0) / testsSorted.length) : 0;
    const totalSpent = examSections.reduce((s, sec) => s + (avgTimePer[sec] || 0), 0);
    return { overrun, worst: worst && worst[1] > 0 ? worst[0] : null, extraQ, sillyAvg, totalSpent };
  }, [avgTimePer, examSections, idealPace, isNEET, testsSorted]);

  /* ── weekly fix-list completion (mentor-assigned tasks only) ── */
  const wk = weekKey();
  const fixDoneSet = fixDone[wk] || [];
  const toggleFix = (label) => setFixDone((prev) => {
    const cur = new Set(prev[wk] || []);
    cur.has(label) ? cur.delete(label) : cur.add(label);
    return { ...prev, [wk]: [...cur] };
  });

  /* ── chapters by strength + weekly coverage (for the parent report) ── */
  const chaptersByStrength = useMemo(() => {
    const fmt = (c) => `${c?.topic || ""} (${shortName(c?.subject)})${c?.coverage ? ` · ${c.coverage}% covered` : ""}`;
    const list = Array.isArray(chapterLog) ? chapterLog.filter(Boolean) : [];
    return {
      weak: list.filter((c) => c?.strength === "weak").map(fmt),
      medium: list.filter((c) => c?.strength === "medium").map(fmt),
      strong: list.filter((c) => c?.strength === "strong").map(fmt),
    };
  }, [chapterLog]);

  /* ── AI insights (rule-based) ── */
  const insights = useMemo(() => {
    const out = [];
    if (latest && prev) {
      const dS = Number(latest.scored) - Number(prev.scored);
      const pctTxt = improvement == null ? "" : ` (${improvement >= 0 ? "+" : ""}${improvement}%)`;
      out.push({ tone: dS >= 0 ? "up" : "down", text: dS >= 0
        ? `Score up ${dS} marks${pctTxt} - ${latest.name} beat ${prev.name}. Momentum is building.`
        : `Score dropped ${Math.abs(dS)} marks${pctTxt} vs ${prev.name}. Flag the weak chapters below with your mentor this week.` });
      const dA = acc(latest) - acc(prev);
      if (dA !== 0) out.push({ tone: dA > 0 ? "up" : "down", text: `${dA > 0 ? "Accuracy improved" : "Accuracy slipped"} ${Math.abs(dA)}% (${acc(prev)}% → ${acc(latest)}%).` });
      const dM = Number(prev.silly) - Number(latest.silly);
      if (Number(prev.silly) || Number(latest.silly)) out.push({ tone: dM >= 0 ? "up" : "down", text: dM >= 0
        ? `Silly mistakes down from ${prev.silly} to ${latest.silly} - careful checking is paying off.`
        : `Silly mistakes rose from ${prev.silly} to ${latest.silly}. Slow down on the last 10 minutes of every paper.` });
    }
    if (weekHours && prevWeekHours) {
      const d = round1(weekHours - prevWeekHours);
      out.push({ tone: d >= 0 ? "up" : "down", text: `${d >= 0 ? "Study time up" : "Study time down"} ${Math.abs(d)}h vs last week (${round1(prevWeekHours)}h → ${round1(weekHours)}h).` });
    }
    if (weakRanked[0]) out.push({ tone: "down", text: `${weakRanked[0][0]} is your #1 recurring weak area (${weakRanked[0][1]}× flagged). Prioritise it this week.` });
    if (lowestSubject) out.push({ tone: "flat", text: `${shortName(lowestSubject)} got the least time this week (${round1(thisWkH[lowestSubject])}h). Balance it before the next test.` });
    return out;
  }, [latest, prev, improvement, weekHours, prevWeekHours, weakRanked, lowestSubject, thisWkH]);

  /* ── strategies (fills the white space under the test form) ── */
  const strategies = useMemo(() => {
    const out = [];
    if (lowestSubject) out.push({ tag: "Subject Effort Balance", icon: Target, color: subColor(lowestSubject), text: `Balance your effort: add ~1 hr/day to ${lowestSubject} - it's your least-studied subject this week.` });
    if (weakRanked[0]) out.push({ tag: "Priority Topic Attack", icon: Zap, color: "#FF693D", text: `Attack ${weakRanked[0][0]} first - your most recurring weak chapter. Aim for 30 PYQs this week.` });
    if (latest && Number(latest.silly) >= 3) out.push({ tag: "Silly Error Audit", icon: Crosshair, color: "#ef4444", text: `Reserve the last 10 min of every paper to recheck - you lost ~${latest.silly} marks to silly errors.` });
    if (latest && acc(latest) < 80) out.push({ tag: "Negative Marking Shield", icon: ShieldCheck, color: "#0891b2", text: `Accuracy is ${acc(latest)}% - skip low-confidence questions to dodge negative marking.` });
    out.push({ tag: "Spaced Active Revision", icon: RotateCw, color: GREEN, text: "Revise within 24 hrs, then again at 7 days - spaced revision beats re-reading." });
    out.push({ tag: "Exam Stamina & Pacing", icon: Hourglass, color: ORANGE, text: "Sit one full-length timed paper every week to build exam-day stamina & pacing." });
    return out.slice(0, 5);
  }, [lowestSubject, weakRanked, latest, thisWkH]);

  /* ── daily-log edit budget (up to 3 saves a day) ── */
  // A legacy entry saved before this feature has no `edits` field → counts as 1.
  const editsUsed = todayEntry ? (todayEntry.edits ?? 1) : 0;
  const editsLeft = Math.max(0, MAX_LOGS_PER_DAY - editsUsed);
  const canLogMore = editsLeft > 0;

  /* ── actions ── */
  function addLog(e) {
    e.preventDefault();
    if (todayEntry && !canLogMore) return; // budget exhausted for today
    const subj = {};
    let totalH = 0, totalT = 0;
    subjects.forEach((s) => {
      const h = Number(logForm.subjects?.[s]?.h) || 0;
      const t = Number(logForm.subjects?.[s]?.t) || 0;
      subj[s] = { h, t }; totalH += h; totalT += t;
    });
    if (totalH <= 0) return;
    const entry = {
      date: todayIso, hours: round1(totalH), subjects: subj,
      tasksDone: totalT,
      tasksTotal: Number(logForm.tasksTotal) || totalT,
      routine: !!logForm.routine,
      edits: editsUsed + 1, // 1 on first save, up to MAX_LOGS_PER_DAY
    };
    setEntries((prevE) => [...prevE.filter((x) => x.date !== todayIso), entry]);
    setLogForm({ subjects: {}, tasksTotal: "", routine: true });
    setEditingLog(false);
  }

  // Re-open today's log pre-filled so the student can update it.
  function startEditLog() {
    if (!todayEntry || !canLogMore) return;
    const subs = {};
    subjects.forEach((s) => { const v = subVal(todayEntry, s); subs[s] = { h: v.h || "", t: v.t || "" }; });
    setLogForm({ subjects: subs, tasksTotal: todayEntry.tasksTotal ?? "", routine: !!todayEntry.routine });
    setEditingLog(true);
  }

  // Every field is required - a test is only analysed once all details are in.
  const testFormComplete = () => {
    const has = (v) => String(v ?? "").trim() !== "";
    if (!has(testForm.name)) return false;
    if (!has(testForm.correct) || !has(testForm.wrong) || !has(testForm.skipped)) return false;
    if (!has(testForm.silly) || !has(testForm.sillyTopic) || !has(testForm.overspent)) return false;
    if (rankEnabled && isAdv(testForm.type)) return ["mp", "mc", "mm", "mp2", "mc2", "mm2", "advTotal", "advQuestions"].every((k) => has(testForm[k]));
    if (rankEnabled && testForm.type === "main") return ["mp", "mc", "mm"].every((k) => has(testForm[k]));
    return has(testForm.total) && has(testForm.scored);
  };

  const getLiveRank = () => {
    if (!rankEnabled) return null;
    const has = (v) => String(v ?? "").trim() !== "";
    
    if (testForm.type === "main" && (has(testForm.mp) || has(testForm.mc) || has(testForm.mm))) {
      const p = Number(testForm.mp) || 0, c = Number(testForm.mc) || 0, m = Number(testForm.mm) || 0;
      const r = predictRank({ physics: p, chemistry: c, maths: m, category: testForm.category || "General", advanced: false });
      return { name: testForm.name || "Live preview", rank: { ...r, type: "main", total: p + c + m } };
    }
    if (isAdv(testForm.type) && (has(testForm.mp) || has(testForm.mp2))) {
      const p = Number(testForm.mp) || 0, c = Number(testForm.mc) || 0, m = Number(testForm.mm) || 0;
      const p2 = Number(testForm.mp2) || 0, c2 = Number(testForm.mc2) || 0, m2 = Number(testForm.mm2) || 0;
      const total = p + p2 + c + c2 + m + m2;
      const r = predictRank({ physics: p + p2, chemistry: c + c2, maths: m + m2, category: testForm.category || "General", advanced: true });
      return { name: testForm.name || "Live preview", rank: { ...r, type: testForm.type, total, examMax: Number(testForm.advTotal) || ADV_FULL_TOTAL, paper1: p+c+m, paper2: p2+c2+m2 } };
    }
    return null;
  };

  function addTest(e) {
    e.preventDefault();
    if (!testFormComplete()) return; // block until every field is filled
    const advPaper = isAdv(testForm.type);
    let total, scored, rank = null;

    if (rankEnabled && (testForm.type === "main" || advPaper)) {
      const p = Number(testForm.mp) || 0, c = Number(testForm.mc) || 0, m = Number(testForm.mm) || 0;
      const aggregate = p + c + m;
      if (advPaper) {
        const p2 = Number(testForm.mp2) || 0, c2 = Number(testForm.mc2) || 0, m2 = Number(testForm.mm2) || 0;
        const combPhy = p + p2, combChem = c + c2, combMath = m + m2;
        const combTotal = combPhy + combChem + combMath;
        total = Number(testForm.advTotal) || ADV_FULL_TOTAL;
        scored = combTotal;
        const r = predictRank({ physics: combPhy, chemistry: combChem, maths: combMath, category: testForm.category || "General", advanced: true });
        rank = {
          type: testForm.type, advanced: true,
          questions: Number(testForm.advQuestions) || null, examMax: total,
          paper1: aggregate, paper2: p2 + c2 + m2,
          category: testForm.category || "General", total: combTotal,
          ranked: r.ranked, crl: r.crl, crlLo: r.crlLo ?? null, crlHi: r.crlHi ?? null,
          rank: r.rank, low: r.low, high: r.high,
          percentile: r.percentile, categoryRank: r.categoryRank, isGeneral: r.isGeneral,
          branches: (r.branches || []).slice(0, 3), advice: r.advice || "",
          cutoffNeeded: r.cutoffNeeded != null ? r.cutoffNeeded : null,
        };
      } else {
        total = maxTotal(false); // 300 - JEE Main
        scored = aggregate;
        const r = predictRank({ physics: p, chemistry: c, maths: m, category: testForm.category || "General", advanced: false });
        rank = {
          type: testForm.type, advanced: false, category: testForm.category || "General", total: aggregate,
          ranked: r.ranked, crl: r.crl, crlLo: r.crlLo ?? null, crlHi: r.crlHi ?? null,
          rank: r.rank, low: r.low, high: r.high,
          percentile: r.percentile, categoryRank: r.categoryRank, isGeneral: r.isGeneral,
          branches: (r.branches || []).slice(0, 3), advice: r.advice || "",
          cutoffNeeded: r.cutoffNeeded ?? null,
        };
      }
    } else {
      total = Number(testForm.total) || 0;
      scored = Number(testForm.scored);
      if (!Number.isFinite(scored)) return;
    }
    if (!testForm.name.trim()) return;
    // per-section minutes spent (0 when the student didn't log it)
    const times = Object.fromEntries(examSections.map((sec) => [sec, Number(testForm.times?.[sec]) || 0]));
    const timeTotal = Object.values(times).reduce((s, v) => s + v, 0);
    let subjectScores = null;
    if (rankEnabled && (testForm.type === "main" || advPaper)) {
      const p = Number(testForm.mp) || 0, c = Number(testForm.mc) || 0, m = Number(testForm.mm) || 0;
      subjectScores = advPaper
        ? {
            Physics: p + (Number(testForm.mp2) || 0),
            Chemistry: c + (Number(testForm.mc2) || 0),
            Mathematics: m + (Number(testForm.mm2) || 0),
          }
        : { Physics: p, Chemistry: c, Mathematics: m };
    }
    const t = {
      id: `${Date.now()}`, name: testForm.name.trim(), type: testForm.type, date: todayIso, total, scored,
      correct: Number(testForm.correct) || 0,
      wrong: Number(testForm.wrong) || 0,
      skipped: Number(testForm.skipped) || 0,
      silly: Number(testForm.silly) || 0,
      sillyTopic: testForm.sillyTopic.trim(),
      overspent: testForm.overspent.trim(),
      weak: testForm.weak.split(",").map((x) => x.trim()).filter(Boolean),
      subjects: subjectScores,
      times, timeTotal,
      rank,
    };
    setTests((prevT) => [...prevT, t]);
    setTestForm({ name: "", type: "main", total: "300", scored: "", correct: "", wrong: "", skipped: "", silly: "", sillyTopic: "", overspent: "", weak: "", mp: "", mc: "", mm: "", mp2: "", mc2: "", mm2: "", advTotal: String(ADV_FULL_TOTAL), advQuestions: String(ADV_FULL_QUESTIONS), category: "General", times: {} });
  }
  function setTestType(type) {
    const autoName = { main: "JEE Mains", adv: "JEE Advanced (Paper 1 + 2)" };
    const wasAuto = (s) => s.name === "JEE Mains" || /^JEE Advanced/.test(s.name);
    setTestForm((s) => ({
      ...s, type,
      name: autoName[type] ? autoName[type] : wasAuto(s) ? "" : s.name,
      total: isAdv(type) ? String(ADV_FULL_TOTAL) : "300",
    }));
  }

  function addBacklog(e) {
    e.preventDefault();
    if (!blForm.topic.trim()) return;
    const item = {
      id: `${Date.now()}`,
      subject: blForm.subject || subjects[0] || "General",
      topic: blForm.topic.trim(),
      strength: blForm.strength,
      targetDate: blForm.targetDate || "",
      done: false,
    };
    setBacklog((prev) => [item, ...prev]);
    setBlForm({ subject: "", topic: "", strength: "weak", targetDate: "" });
  }
  const toggleBacklog = (id) => setBacklog((prev) => prev.map((b) => (b.id === id ? { ...b, done: !b.done } : b)));
  const removeBacklog = (id) => setBacklog((prev) => prev.filter((b) => b.id !== id));
  const backlogDone = (Array.isArray(backlog) ? backlog : []).filter((b) => b && b.done).length;
  const backlogPct = (Array.isArray(backlog) && backlog.length) ? Math.round((backlogDone / backlog.length) * 100) : 0;
  // target date (back-compat with older items that used planDate) + overdue detection
  const blDate = (b) => b?.targetDate || b?.planDate || "";
  const overdueBacklog = (Array.isArray(backlog) ? backlog : []).filter((b) => b && !b.done && blDate(b) && blDate(b) < todayIso);
  const studyIrregular = streak < 2 || routinePct < 50;

  /* ── weekly tasks (add + complete only · no delete) ── */
  function addWeeklyTask(e) {
    e.preventDefault();
    const text = wtInput.trim();
    if (!text) return;
    setWeeklyTasks((prev) => [...(Array.isArray(prev) ? prev : []), { id: `${Date.now()}`, text, done: false, week: wk, createdAt: todayIso }]);
    setWtInput("");
  }
  const toggleWeeklyTask = (id) => setWeeklyTasks((prev) => (Array.isArray(prev) ? prev : []).map((t) => (t?.id === id ? { ...t, done: !t.done } : t)));

  /* ── chapter strength + weekly coverage (feeds the parent chapter report) ── */
  function addChapter(e) {
    e?.preventDefault();
    const subject = chapForm.subject || subjects[0];
    const topic = chapForm.topic.trim();
    if (!subject || !topic) return;
    const coverage = Math.max(0, Math.min(100, Number(chapForm.coverage) || 0));
    setChapterLog((prev) => [
      // replace an existing entry for the same subject+topic, else add
      ...(Array.isArray(prev) ? prev : []).filter((c) => !(c?.subject === subject && String(c?.topic || '').toLowerCase() === topic.toLowerCase())),
      { id: `${Date.now()}`, subject, topic, strength: chapForm.strength, coverage },
    ]);
    setChapForm({ subject: "", topic: "", strength: "weak", coverage: "" });
  }
  const removeChapter = (id) => setChapterLog((prev) => (Array.isArray(prev) ? prev : []).filter((c) => c?.id !== id));
  const saveWeeklyEdit = () => {
    const text = wtEdit.text.trim();
    if (text) setWeeklyTasks((prev) => (Array.isArray(prev) ? prev : []).map((t) => (t?.id === wtEdit.id ? { ...t, text } : t)));
    setWtEdit({ id: null, text: "" });
  };
  const weeklyDone = (Array.isArray(weeklyTasks) ? weeklyTasks : []).filter((t) => t && t.done).length;

  /* ── parent report builders + send (daily & weekly) ── */
  const todayTest = (Array.isArray(tests) ? tests : []).find(
    (t) => t && (t.date === todayIso || isoDay(t.date) === todayIso)
  );
  // Predicted JEE rank (latest Main/Advanced test) - shared by both reports so
  // parents always see where their child currently stands.
  function buildRankSummary() {
    const r = latestRankTest?.rank;
    if (!rankEnabled || !r || !r.ranked) return null;
    return {
      exam: r.advanced ? "JEE Advanced" : "JEE Main",
      testName: latestRankTest.name || null,
      marks: r.total,
      crl: r.advanced ? `${inr(r.crlLo ?? r.low)} – ${inr(r.crlHi ?? r.high)}` : inr(r.crl),
      band: r.advanced ? null : `${inr(r.low)} – ${inr(r.high)}`,
      percentile: !r.advanced && r.percentile != null ? r.percentile : null,
      categoryRank: !r.isGeneral && r.categoryRank ? `${r.category}: ${inr(r.categoryRank)}` : null,
    };
  }
  function buildWeeklyReport() {
    return {
      week: wk,
      stats: {
        hours: round1(weekHours), streak, routinePct, tasks: tasksLabel,
        weeklyTasksDone: `${weeklyDone}/${weeklyTasks.length}`,
        latestTest: latest ? `${latest.name}: ${latest.scored}/${latest.total} (${pct(latest)}%)` : "-",
        improvement: improvement == null ? "-" : `${improvement >= 0 ? "+" : ""}${improvement}%`,
        backlog: `${backlogDone}/${backlog.length}`,
      },
      chapters: chaptersByStrength,
      weeklyTasks: weeklyTasks.map((t) => ({ text: t.text, done: t.done })),
      rank: buildRankSummary(),
    };
  }
  function buildDailyReport() {
    const latestTestData = latest ? {
      name: latest.name || "Test", scored: Number(latest.scored) || 0, total: Number(latest.total) || 0,
      pct: pct(latest), accuracy: acc(latest), date: fmtDay(latest.date),
      correct: Number(latest.correct || 0), wrong: Number(latest.wrong || 0), skipped: Number(latest.skipped || 0),
    } : null;
    const prevTestData = prev ? {
      name: prev.name || "Test", scored: Number(prev.scored) || 0, total: Number(prev.total) || 0,
      pct: pct(prev), accuracy: acc(prev),
    } : null;
    return {
      date: fmtDay(todayIso),
      daily: {
        hours: todayEntry?.hours ?? 0,
        subjects: subjects.map((s) => ({ name: shortName(s), h: subVal(todayEntry, s).h, t: subVal(todayEntry, s).t })),
        tasksDone: todayEntry?.tasksDone ?? 0,
        tasksTotal: todayEntry?.tasksTotal ?? 0,
        routine: !!todayEntry?.routine,
        todayTest: todayTest ? `${todayTest.name}: ${todayTest.scored}/${todayTest.total}` : null,
      },
      latestTest: latestTestData,
      prevTest: prevTestData,
      improvement,
      rank: buildRankSummary(),
    };
  }
  // Alert report - sent to the parent when backlog is falling behind / study is irregular.
  function buildBacklogReport() {
    return {
      backlog: {
        cleared: backlogDone, total: backlog.length, pct: backlogPct,
        overdue: overdueBacklog.map((b) => ({ topic: b.topic, subject: shortName(b.subject), date: fmtDay(blDate(b)) })),
        pending: backlog.filter((b) => !b.done).map((b) => `${b.topic} (${shortName(b.subject)})`),
        streak, routinePct, irregular: studyIrregular,
        hoursThisWeek: round1(weekHours),
      },
    };
  }

  async function sendReport(kind, isAuto = false) {
    if (!token) return;
    const setState = kind === "daily" ? setDailyState : kind === "backlog" ? setAlertState : setWeeklyState;
    if (isAuto) setLastAuto((p) => ({ ...p, [kind]: kind === "daily" ? todayIso : wk }));
    if (!isAuto) setState({ sending: true, msg: { type: "", text: "" } });
    const report = kind === "daily" ? buildDailyReport() : kind === "backlog" ? buildBacklogReport() : buildWeeklyReport();
    try {
      const r = await apiSendParentReport(token, { kind, report, plan: selectedPlan || undefined });
      const label = kind === "daily" ? "Daily report" : kind === "backlog" ? "Backlog alert" : "Weekly report";
      const text = r.dev
        ? `${label} queued (dev mode - logged on the server).`
        : `${label} ${isAuto ? "auto-sent" : "on its way"} to your parent (${r.to}) - arrives in a few seconds.`;
      setState({ sending: false, msg: { type: "ok", text } });
    } catch (e) {
      if (!isAuto) setState({ sending: false, msg: { type: "err", text: e.message || "Couldn't send the report. Try again." } });
    }
  }

  // Auto-send: weekly every Sunday. Plus a backlog alert (≤ once/week) when chapters are overdue
  // or study is irregular. Each fires once per period, when the dashboard opens.
  // Daily auto-send is handled entirely by the server cron job at 11 PM.
  useEffect(() => {
    if (!token) return;
    const isSunday = new Date().getDay() === 0;
    if (isSunday && lastAuto.weekly !== wk) sendReport("weekly", true);
    if (reportPrefs.autoBacklogAlert && lastAuto.backlog !== wk && (overdueBacklog.length > 0 || (backlogPct < 100 && studyIrregular))) sendReport("backlog", true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, reportPrefs.autoBacklogAlert, lastAuto.weekly, lastAuto.backlog, overdueBacklog.length, backlogPct, studyIrregular]);

  


  const initial = (user?.name || user?.email || "U").charAt(0).toUpperCase();

  const [activeTab, setActiveTab] = useState(() => {
    const fromUrl = searchParams.get("tab");
    const validIds = ["overview", "tracking", "analysis", "backlog", "mentor", "reports"];
    return validIds.includes(fromUrl) ? fromUrl : "overview";
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Sync activeTab when user presses Browser Back/Forward across dashboard tabs
  useEffect(() => {
    const fromUrl = searchParams.get("tab");
    const validIds = ["overview", "tracking", "analysis", "backlog", "mentor", "reports"];
    const nextTab = validIds.includes(fromUrl) ? fromUrl : "overview";
    setActiveTab(nextTab);
  }, [searchParams]);

  // Refresh mentor-assigned tasks immediately when opening Mentor & Fix-List or Overview
  useEffect(() => {
    if (activeTab === "mentor" || activeTab === "overview") {
      refreshMentorTasksAndInfo();
    }
  }, [activeTab, refreshMentorTasksAndInfo]);

  const [isCollapsed, setIsCollapsed] = useState(() => {
    try {
      return localStorage.getItem("student_console_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });

  const toggleSidebar = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("student_console_sidebar_collapsed", String(next));
      } catch {}
      return next;
    });
  };

  const handleTabChange = useCallback((tabId) => {
    setActiveTab((prev) => (prev === tabId ? prev : tabId));
    setMobileMenuOpen(false);
    const nextParams = new URLSearchParams(searchParams);
    if (nextParams.get("tab") !== tabId) {
      if (tabId === "overview") nextParams.delete("tab");
      else nextParams.set("tab", tabId);
      setSearchParams(nextParams);
    }
    const mainScroll = document.querySelector(".student-main-scroll");
    if (mainScroll) mainScroll.scrollTo({ top: 0, behavior: "smooth" });
  }, [searchParams, setSearchParams]);

  const tabMap = {
    "live-tracking": "tracking",
    "subject-analysis": "analysis",
    "test-analysis": "analysis",
    "mentor-tools": "mentor",
    "backlog": "backlog",
    "parent-report": "reports",
  };
  const scrollTo = (id) => {
    const targetTab = tabMap[id];
    if (targetTab) {
      handleTabChange(targetTab);
    } else {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const exitToDashboard = () => {
    setMobileMenuOpen(false);
    navigate("/dashboard");
  };

  const NAV_ITEMS = [
    { id: "overview", label: "Console Overview", icon: LayoutDashboard, desc: "Welcome, quick stats & highlights" },
    { id: "tracking", label: "Live Study Log", icon: Clock, desc: "Daily hours per subject, tasks & habit streak" },
    { id: "analysis", label: "Subject & Test Analysis", icon: TrendingUp, desc: "Hours breakdown, mock tests & predicted rank" },
    { id: "backlog", label: "Backlog Clearing", icon: Layers, desc: "Chapter sprint targets & strength ratings" },
    { id: "mentor", label: "Mentor & Fix-List", icon: ClipboardList, desc: "Tasks assigned by your mentor & feedback" },
    { id: "reports", label: "Daily & Weekly Reports", icon: Mail, desc: "Previous day's report (10 AM) & weekly booklet" },
    { id: "cbt", label: "CBT Test Portal", icon: Award, desc: "Attend NTA mock tests, Mistake Notebook & analytics", route: "/cbt" },
  ];
  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  if (revokedPlanInfo) {
    return (
      <PlanExpiredModal
        open={true}
        blocking={true}
        plan={revokedPlanInfo.plan}
        planLabel={revokedPlanInfo.planLabel}
        enrollment={revokedPlanInfo.enrollment}
        onReactivated={syncEnrollments}
        secondaryLabel="Back to Dashboard"
        onSecondary={() => navigate("/dashboard")}
      />
    );
  }

  return (
    <div
      className="student-console-root"
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        overflow: "hidden",
        background: "#f8fafc",
        fontFamily: "Inter, system-ui, sans-serif",
        color: "#0f172a",
        boxSizing: "border-box",
        position: "relative",
        width: "100%",
      }}
    >
      <style>{`
        /* Invisible scrollbar: keeps smooth scrolling effect without visible scroll bar */
        html.dashboard-invisible-scrollbar,
        html.dashboard-invisible-scrollbar body,
        html.dashboard-invisible-scrollbar *,
        .student-console-root,
        .student-console-root * {
          scrollbar-width: none !important;
          -ms-overflow-style: none !important;
        }
        html.dashboard-invisible-scrollbar::-webkit-scrollbar,
        html.dashboard-invisible-scrollbar body::-webkit-scrollbar,
        html.dashboard-invisible-scrollbar *::-webkit-scrollbar,
        .student-console-root::-webkit-scrollbar,
        .student-console-root *::-webkit-scrollbar {
          display: none !important;
          width: 0 !important;
          height: 0 !important;
          background: transparent !important;
        }

        .student-console-root {
          font-size: 11.5px !important;
          line-height: 1.45 !important;
        }
        .student-console-root h1 {
          font-size: 1.25rem !important;
          letter-spacing: -0.3px;
        }
        .student-console-root h2 {
          font-size: 1.12rem !important;
          letter-spacing: -0.2px;
        }
        .student-console-root h3 {
          font-size: 0.92rem !important;
        }
        .student-console-root input,
        .student-console-root select,
        .student-console-root textarea {
          font-size: 11.5px !important;
        }

        @keyframes admUp { from { opacity:0; transform: translateY(10px); } to { opacity:1; transform: none; } }
        @keyframes admSpin { to { transform: rotate(360deg); } }
        .adm-fade { animation: admUp .3s cubic-bezier(.4,0,.2,1) both; }

        html, body {
          overflow-x: hidden !important;
          max-width: 100vw !important;
          overscroll-behavior-x: none !important;
        }

        .student-sidebar {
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

        .student-nav-side-btn {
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
          font-size: 11.5px;
          font-weight: 600;
          transition: all 0.15s ease;
        }
        .student-nav-side-btn:hover {
          background: #f8fafc;
          color: #0f172a;
        }
        .student-nav-side-btn.active {
          background: #fff7ed;
          color: ${ORANGE};
          border-color: rgba(255, 105, 61, 0.22);
          font-weight: 700;
          box-shadow: 0 1px 3px rgba(255, 105, 61, 0.06);
        }

        
        /* Responsive Grid Breakpoints for Console Tools & Booklet */
        @media (max-width: 900px) {
          .md-tools-grid {
            grid-template-columns: 1fr !important;
          }
          .md-track-grid {
            grid-template-columns: 1fr !important;
          }
          .md-booklet {
            grid-template-columns: 1fr !important;
          }
          .md-donut-row {
            grid-template-columns: 1fr !important;
            justify-items: center !important;
            text-align: center !important;
          }
        }
        @media (max-width: 500px) {
          .md-form-2col {
            grid-template-columns: 1fr !important;
          }
          .md-stat-3col {
            grid-template-columns: 1fr !important;
          }
        }

        /* DESKTOP (min-width: 901px) */
        @media (min-width: 901px) {
          .student-mobile-topbar {
            display: none !important;
          }
          .student-sidebar {
            position: static !important;
            transform: none !important;
            box-shadow: none !important;
            display: flex !important;
            height: 100% !important;
            border-right: 1px solid #e2e8f0 !important;
            border-left: none !important;
          }
          .student-mobile-close-btn {
            display: none !important;
          }
          .desktop-sidebar-toggle-btn {
            display: grid !important;
          }
        }

        /* MOBILE (max-width: 900px) */
        @media (max-width: 900px) {
          .student-mobile-topbar {
            display: flex !important;
          }
          .student-sidebar {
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
          .student-sidebar.closed {
            transform: translate3d(100%, 0, 0) !important;
            visibility: hidden !important;
            pointer-events: none !important;
          }
          .student-sidebar.open {
            transform: translate3d(0, 0, 0) !important;
            visibility: visible !important;
            pointer-events: auto !important;
          }
          .student-mobile-close-btn {
            display: grid !important;
            place-items: center;
          }
          .desktop-sidebar-toggle-btn {
            display: none !important;
          }
        }

        .student-main-scroll {
          overflow-x: hidden !important;
          min-width: 0 !important;
          width: 100% !important;
          max-width: 100% !important;
        }
        .student-workspace-layout {
          overflow-x: hidden !important;
          min-width: 0 !important;
          width: 100% !important;
          max-width: 100% !important;
        }
        .student-main-content {
          padding: 10px clamp(0.8rem, 2vw, 1.8rem) 40px;
          flex: 1;
          max-width: 1400px;
          min-width: 0;
          margin: 0 auto;
          width: 100%;
          box-sizing: border-box;
        }
        @media (max-width: 640px) {
          .student-main-content {
            padding: 14px 12px 60px !important;
            max-width: 100% !important;
            width: 100% !important;
            box-sizing: border-box !important;
          }
        }
      `}</style>

      {/* ── MOBILE TOP BAR (TOP LEFT BRAND + TOP RIGHT HAMBURGER, ONLY ON SCREENS <= 900px) ── */}
      <header
        className="student-mobile-topbar"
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
        className="student-workspace-layout"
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
        <aside className={`student-sidebar ${mobileMenuOpen ? "open" : "closed"} cp-custom-scroll`}>
          {/* Top Header of Sidebar */}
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
                    <span style={{ fontFamily: INTER, fontWeight: 700, fontSize: 12.5, color: "#0f172a", lineHeight: 1.2 }}>
                      Campus Point
                    </span>
                    <span style={{ fontSize: 9.5, fontWeight: 600, color: ACCENT, letterSpacing: "0.02em", whiteSpace: "nowrap" }}>
                      Student Mentorship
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
                    className="student-mobile-close-btn"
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

          {/* Middle: Navigation List & Batch Info */}
          {isCollapsed ? (
            <div style={{ padding: "12px 0", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, flex: 1 }}>
              {NAV_ITEMS.map((item) => {
                const active = activeTab === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      if (item.route) {
                        const targetPlan = selectedPlan || urlPlan;
                        navigate(`${item.route}${targetPlan ? `?plan=${encodeURIComponent(targetPlan)}` : ""}`);
                      } else {
                        handleTabChange(item.id);
                      }
                    }}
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
              {/* Batch Selector / Student ID Card in Sidebar */}
              <div style={{ marginBottom: 12, paddingBottom: 12, borderBottom: "1px solid #f1f5f9" }}>
                {myBatches.length > 1 ? (
                  <>
                    <div style={{ fontSize: 9, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 0.8, padding: "0 10px 5px" }}>
                      Enrolled Batch
                    </div>
                    <select
                      value={selectedPlan}
                      onChange={(e) => switchBatch(e.target.value)}
                      style={{
                        width: "100%",
                        height: 36,
                        padding: "0 10px",
                        borderRadius: 8,
                        border: "1.5px solid rgba(255,105,61,0.35)",
                        background: "#ffffff",
                        color: "#0f172a",
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: "pointer",
                        outline: "none",
                      }}
                    >
                      {myBatches.map((b) => (
                        <option key={b.plan} value={b.plan}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                  </>
                ) : (
                  <div style={{ padding: "0 10px" }}>
                    <div style={{ fontSize: 9, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 3 }}>
                      Enrolled Batch
                    </div>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: "#0f172a", lineHeight: 1.3 }}>
                      {identity.batchLabel || planLabel}
                    </div>
                  </div>
                )}

                {identity.studentId && (
                  <div
                    style={{
                      marginTop: 8,
                      marginInline: 4,
                      padding: "5px 8px",
                      borderRadius: 6,
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontSize: 11,
                      color: "#64748b",
                    }}
                  >
                    <span style={{ fontFamily: "monospace", fontSize: 10.5, fontWeight: 700 }}>
                      {identity.studentId}
                    </span>
                    <span style={{ fontSize: 10, fontWeight: 700, color: identity.status === "expired" ? "#dc2626" : "#15a06e", textTransform: "capitalize" }}>
                      {identity.status || "Active"}
                    </span>
                  </div>
                )}
              </div>

              <div style={{ fontSize: 9, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 0.8, padding: "0 10px 4px" }}>
                Console Navigation
              </div>

              {NAV_ITEMS.map((item) => {
                const active = activeTab === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      if (item.route) {
                        const targetPlan = selectedPlan || urlPlan;
                        navigate(`${item.route}${targetPlan ? `?plan=${encodeURIComponent(targetPlan)}` : ""}`);
                      } else {
                        handleTabChange(item.id);
                      }
                      setMobileMenuOpen(false);
                    }}
                    className={`student-nav-side-btn ${active ? "active" : ""}`}
                  >
                    <Icon size={17} color={active ? ACCENT : "#64748b"} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ lineHeight: 1.25 }}>{item.label}</div>
                    </div>
                    {active && <span style={{ width: 6, height: 6, borderRadius: "50%", background: ACCENT }} />}
                  </button>
                );
              })}
            </div>
          )}

          {/* Bottom Area: Student Profile & Sign Out (ChatGPT Style in both modes) */}
          {isCollapsed ? (
            <div style={{ padding: "12px 0 16px", borderTop: "1px solid #f1f5f9", background: "#ffffff", flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              <div
                title={`${user?.name || "Student"} (${identity.studentId || "Student"})`}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: "50%",
                  background: "rgba(255,105,61,0.12)",
                  color: ACCENT,
                  display: "grid",
                  placeItems: "center",
                  fontWeight: 800,
                  fontSize: 13,
                  flexShrink: 0,
                  border: "1.5px solid rgba(255,105,61,0.25)",
                  cursor: "pointer",
                }}
              >
                {initial}
              </div>

              <button
                onClick={exitToDashboard}
                title="Back to Dashboard"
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
                  e.currentTarget.style.color = ACCENT;
                  e.currentTarget.style.borderColor = "#fdba74";
                  e.currentTarget.style.background = "#fff7ed";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.color = "#64748b";
                  e.currentTarget.style.borderColor = "#e2e8f0";
                  e.currentTarget.style.background = "#f8fafc";
                }}
              >
                <ArrowLeft size={16} />
              </button>
            </div>
          ) : (
            <div
              style={{
                padding: "12px 14px max(24px, calc(env(safe-area-inset-bottom, 16px) + 16px))",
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
                    width: 36,
                    height: 36,
                    borderRadius: "50%",
                    background: "rgba(255,105,61,0.12)",
                    color: ACCENT,
                    display: "grid",
                    placeItems: "center",
                    fontWeight: 800,
                    fontSize: 13.5,
                    flexShrink: 0,
                    border: "1.5px solid rgba(255,105,61,0.25)",
                  }}
                >
                  {initial}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 11, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {user?.name || "Student"}
                  </div>
                  <div style={{ fontSize: 10, color: "#b0b8c4", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {user?.email || identity.studentId || "Mentee"}
                  </div>
                </div>
              </div>

              <button
                onClick={exitToDashboard}
                style={{
                  width: "100%",
                  padding: "10px 14px",
                  borderRadius: 8,
                  border: "1px solid #e2e8f0",
                  background: "#f8fafc",
                  color: "#475569",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  transition: "all 0.15s ease",
                  boxSizing: "border-box",
                  flexShrink: 0,
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.color = ACCENT;
                  e.currentTarget.style.borderColor = "#fdba74";
                  e.currentTarget.style.background = "#fff7ed";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.color = "#475569";
                  e.currentTarget.style.borderColor = "#e2e8f0";
                  e.currentTarget.style.background = "#f8fafc";
                }}
                title="Back to Student Dashboard"
              >
                <ArrowLeft size={15} />
                <span>Back to Dashboard</span>
              </button>
            </div>
          )}
        </aside>

        {/* ── MAIN CONTENT AREA (FULL VIEWPORT) ── */}
        <div
          className="student-main-scroll cp-custom-scroll"
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            minWidth: 0,
            overflowY: "auto",
            boxSizing: "border-box",
          }}
        >

          {/* Main Body Content Container */}
          <main className="student-main-content">
            {/* ── TAB 1: CONSOLE OVERVIEW ── */}
            {activeTab === "overview" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {/* Welcome & Student Hero Card */}
                <div
                  style={{
                    background: "linear-gradient(135deg, #ffffff 0%, #fff7ed 100%)",
                    border: "1px solid rgba(255,105,61,0.22)",
                    borderRadius: 14,
                    padding: "18px 18px",
                    boxShadow: "0 2px 12px rgba(15,23,42,0.03)",
                    position: "relative",
                    overflow: "hidden",
                  }}
                >
                  <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: "linear-gradient(90deg, #15a06e, #FF693D)" }} />
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 20, flexWrap: "wrap" }}>
                    <div style={{ maxWidth: 620 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 9,
                            fontWeight: 700,
                            borderRadius: 50,
                            padding: "3px 9px",
                            color: identity.status === "expired" ? "#dc2626" : "#FF693D",
                            background: identity.status === "expired" ? "rgba(220,38,38,.08)" : "rgba(255,105,61,.1)",
                          }}
                        >
                          <span style={{ width: 7, height: 7, borderRadius: "50%", background: identity.status === "expired" ? "#dc2626" : "#FF693D" }} />
                          <span style={{ textTransform: "capitalize" }}>{identity.status || "Active Student"}</span>
                          {identity.studentId && <span>·</span>}
                          {identity.studentId && <span style={{ fontFamily: "monospace" }}>{identity.studentId}</span>}
                        </span>

                        {identity.batchLabel && (
                          <span style={{ fontSize: 9, fontWeight: 600, color: "#94a3b8", background: "#f1f5f9", padding: "2px 7px", borderRadius: 4 }}>
                            {identity.batchLabel}
                          </span>
                        )}
                      </div>

                      <h2 style={{ fontFamily: INTER, fontWeight: 700, fontSize: "clamp(1rem, 2vw, 1.3rem)", color: "#0f172a", margin: "0 0 5px", lineHeight: 1.25 }}>
                        Welcome back, <span style={{ color: "#FF693D" }}>{(user?.name || "Student").trim().split(/\s+/)[0]}</span> 👋
                      </h2>
                      <p style={{ color: "#94a3b8", fontSize: 11, lineHeight: 1.5, margin: 0 }}>
                        Track your daily study hours, mock test scores, chapter sprint backlogs and weekly reports in one place.
                      </p>

                      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 18 }}>
                        <button
                          onClick={() => handleTabChange("tracking")}
                          style={{
                            background: "#FF693D",
                            color: "#fff",
                            border: "none",
                            padding: "6px 12px",
                            borderRadius: 6,
                            fontFamily: INTER,
                            fontWeight: 600,
                            fontSize: 10.5,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 7,
                            boxShadow: "0 4px 12px rgba(255,105,61,0.25)",
                          }}
                        >
                          <Clock size={15} />
                          <span>Log Today's Work</span>
                        </button>
                        <button
                          onClick={() => handleTabChange("analysis")}
                          style={{
                            background: "#fff",
                            color: "#0f172a",
                            border: "1px solid #e2e8f0",
                            padding: "6px 12px",
                            borderRadius: 6,
                            fontFamily: INTER,
                            fontWeight: 600,
                            fontSize: 10.5,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 7,
                          }}
                        >
                          <TrendingUp size={15} color="#FF693D" />
                          <span>Add Mock Test</span>
                        </button>
                        <button
                          onClick={() => {
                            const targetPlan = selectedPlan || urlPlan;
                            navigate(`/cbt${targetPlan ? `?plan=${encodeURIComponent(targetPlan)}` : ""}`);
                          }}
                          style={{
                            background: "#1d4ed8",
                            color: "#fff",
                            border: "none",
                            padding: "6px 12px",
                            borderRadius: 6,
                            fontFamily: INTER,
                            fontWeight: 600,
                            fontSize: 10.5,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 7,
                          }}
                        >
                          <Award size={15} color="#fff" />
                          <span>CBT Test Portal</span>
                        </button>
                      </div>
                    </div>

                    {/* Assigned Mentor Card */}
                    {mentor && (
                      <div
                        style={{
                          background: "#fff",
                          border: "1px solid #e2e8f0",
                          borderRadius: 14,
                          padding: "12px 14px",
                          minWidth: 190,
                          maxWidth: 280,
                          boxShadow: "0 2px 8px rgba(0,0,0,0.03)",
                        }}
                      >
                        <div style={{ fontSize: 9, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 6 }}>
                          Assigned Mentor
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <div
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: "50%",
                              background: "rgba(255,105,61,0.12)",
                              color: "#FF693D",
                              display: "grid",
                              placeItems: "center",
                              fontWeight: 700,
                              fontSize: 12,
                              flexShrink: 0,
                              border: "1.5px solid rgba(255,105,61,0.25)",
                            }}
                          >
                            {mentor.name?.charAt(0) || "M"}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 12, color: "#0f172a" }}>{mentor.name}</div>
                            <div style={{ fontSize: 10.5, color: "#94a3b8" }}>{mentor.college || "IIT / NIT Mentor"}</div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Key Stats Row (4 Cards) */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                    gap: 12,
                  }}
                >
                  {/* 1. Habit Streak */}
                  <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", boxShadow: "0 1px 3px rgba(0,0,0,0.02)" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                      <span style={{ fontSize: 8.5, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 0.6 }}>Habit Streak</span>
                      <div style={{ width: 24, height: 24, borderRadius: 6, background: "#fff7ed", display: "grid", placeItems: "center" }}>
                        <Flame size={14} color="#ea580c" />
                      </div>
                    </div>
                    <div style={{ fontFamily: INTER, fontWeight: 700, fontSize: 15, color: "#0f172a" }}>
                      {streak} <span style={{ fontSize: 10, fontWeight: 500, color: "#94a3b8" }}>days</span>
                    </div>
                    <div style={{ fontSize: 9.5, color: streak > 0 ? "#15a06e" : "#94a3b8", fontWeight: 600, marginTop: 3 }}>
                      {streak > 0 ? "🔥 Consistency on track" : "Log today to build streak"}
                    </div>
                  </div>

                  {/* 2. Weekly Hours */}
                  <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", boxShadow: "0 1px 3px rgba(0,0,0,0.02)" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                      <span style={{ fontSize: 8.5, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 0.6 }}>Weekly Study</span>
                      <div style={{ width: 24, height: 24, borderRadius: 6, background: "#f0fdf4", display: "grid", placeItems: "center" }}>
                        <Clock size={14} color="#15a06e" />
                      </div>
                    </div>
                    <div style={{ fontFamily: INTER, fontWeight: 700, fontSize: 15, color: "#0f172a" }}>
                      {round1(weekHours)} <span style={{ fontSize: 10, fontWeight: 500, color: "#94a3b8" }}>/ 40 hrs</span>
                    </div>
                    <div style={{ width: "100%", height: 4, background: "#f1f5f9", borderRadius: 10, marginTop: 7, overflow: "hidden" }}>
                      <div style={{ width: `${Math.min(100, Math.round((weekHours / 40) * 100))}%`, height: "100%", background: "#15a06e", borderRadius: 10 }} />
                    </div>
                  </div>

                  {/* 3. Tests Logged */}
                  <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", boxShadow: "0 1px 3px rgba(0,0,0,0.02)" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                      <span style={{ fontSize: 8.5, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 0.6 }}>Tests Logged</span>
                      <div style={{ width: 24, height: 24, borderRadius: 6, background: "#eef2ff", display: "grid", placeItems: "center" }}>
                        <Trophy size={14} color="#6366f1" />
                      </div>
                    </div>
                    <div style={{ fontFamily: INTER, fontWeight: 700, fontSize: 15, color: "#0f172a" }}>
                      {testsSorted.length} <span style={{ fontSize: 10, fontWeight: 500, color: "#94a3b8" }}>tests</span>
                    </div>
                    <div style={{ fontSize: 9.5, color: latest ? "#6366f1" : "#94a3b8", fontWeight: 600, marginTop: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {latest ? `Latest: ${latest.scored ?? latest.score ?? 0}/${latest.total ?? latest.maxMarks ?? 300} (${pct(latest)}%)` : "No tests added yet"}
                    </div>
                  </div>

                  {/* 4. Pending Backlog */}
                  <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", boxShadow: "0 1px 3px rgba(0,0,0,0.02)" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                      <span style={{ fontSize: 8.5, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 0.6 }}>Active Backlog</span>
                      <div style={{ width: 24, height: 24, borderRadius: 6, background: "#fef2f2", display: "grid", placeItems: "center" }}>
                        <Rocket size={14} color="#ef4444" />
                      </div>
                    </div>
                    {(() => {
                      const openCount = (Array.isArray(backlog) ? backlog.filter((b) => !b.done) : []).length;
                      return (
                        <>
                          <div style={{ fontFamily: INTER, fontWeight: 700, fontSize: 15, color: "#0f172a" }}>
                            {openCount} <span style={{ fontSize: 10, fontWeight: 500, color: "#94a3b8" }}>topics</span>
                          </div>
                          <div style={{ fontSize: 9.5, color: openCount > 0 ? "#ef4444" : "#15a06e", fontWeight: 600, marginTop: 3 }}>
                            {openCount > 0 ? "Target dates active" : "Zero pending backlogs"}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>

                {/* Today's Study Log Card */}
                <div
                  style={{
                    background: "#fff",
                    border: "1px solid #e2e8f0",
                    borderRadius: 14,
                    padding: "13px 15px",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 14,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 3 }}>
                      <span style={{ width: 7, height: 7, borderRadius: "50%", background: todayEntry ? "#15a06e" : "#f59e0b" }} />
                      <span style={{ fontSize: 9, fontWeight: 700, color: todayEntry ? "#15a06e" : "#d97706", textTransform: "uppercase", letterSpacing: 0.6 }}>
                        {todayEntry ? "Today's Study Logged" : "Today's Study Pending"}
                      </span>
                      <span style={{ fontSize: 9, color: "#94a3b8" }}>• {fmtDay(todayIso)}</span>
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0f172a" }}>
                      {todayEntry
                        ? `${todayEntry.hours || 0} hours studied · ${todayEntry.tasksTotal || 0} tasks finished · ${todayEntry.routine ? "Routine maintained" : "Flexible schedule"}`
                        : "You have not logged your study hours for today yet."}
                    </div>
                    {todayEntry?.subjects && Object.keys(todayEntry.subjects).length > 0 && (
                      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 6 }}>
                        {subjects.map((s) => {
                          const v = subVal(todayEntry, s);
                          if (!v.h) return null;
                          return (
                            <span
                              key={s}
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: "2px 7px",
                                borderRadius: 5,
                                background: "#f8fafc",
                                border: "1px solid #e2e8f0",
                                color: subColor(s),
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <span style={{ width: 5, height: 5, borderRadius: "50%", background: subColor(s) }} />
                              {s}: {v.h}h{v.t ? ` · ${v.t}✓` : ""}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => handleTabChange("tracking")}
                    style={{
                      background: todayEntry ? "#f8fafc" : "#FF693D",
                      color: todayEntry ? "#0f172a" : "#fff",
                      border: todayEntry ? "1px solid #e2e8f0" : "none",
                      padding: "5px 11px",
                      borderRadius: 6,
                      fontSize: 9.5,
                      fontWeight: 600,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    <Pencil size={12} />
                    <span>{todayEntry ? "Update Today's Log" : "Log Today's Work"}</span>
                  </button>
                </div>

                {/* Console Feature Navigation Grid (6 Cards) */}
                <div>
                  <div style={{ fontSize: 9, fontWeight: 600, color: "#b0b8c4", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 8 }}>
                    Console Quick Access
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                      gap: 14,
                    }}
                  >
                    {NAV_ITEMS.filter((n) => n.id !== "overview").map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          onClick={() => {
                            if (item.route) {
                              const targetPlan = selectedPlan || urlPlan;
                              navigate(`${item.route}${targetPlan ? `?plan=${encodeURIComponent(targetPlan)}` : ""}`);
                            } else {
                              handleTabChange(item.id);
                            }
                          }}
                          style={{
                            textAlign: "left",
                            background: "#ffffff",
                            border: "1px solid #e2e8f0",
                            borderRadius: 14,
                            padding: "13px 14px",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "flex-start",
                            gap: 12,
                            transition: "all 0.15s ease",
                            boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.borderColor = "rgba(255,105,61,0.4)";
                            e.currentTarget.style.boxShadow = "0 4px 12px rgba(255,105,61,0.08)";
                            e.currentTarget.style.transform = "translateY(-1px)";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.borderColor = "#e2e8f0";
                            e.currentTarget.style.boxShadow = "0 1px 3px rgba(0,0,0,0.02)";
                            e.currentTarget.style.transform = "none";
                          }}
                        >
                          <div
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: 8,
                              background: "#fff7ed",
                              color: "#FF693D",
                              display: "grid",
                              placeItems: "center",
                              flexShrink: 0,
                            }}
                          >
                            <Icon size={18} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontFamily: INTER, fontWeight: 600, fontSize: 11, color: "#0f172a", marginBottom: 2 }}>
                              {item.label}
                            </div>
                            <div style={{ fontSize: 10, color: "#b0b8c4", lineHeight: 1.4 }}>
                              {item.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* ── TAB 2: LIVE STUDY TRACKING ── */}
            {activeTab === "tracking" && (
              <div>
                        <Section id="live-tracking" kicker={`Always on · up to ${MAX_LOGS_PER_DAY}× a day`} title="Live Student Tracking" tColor="#ef4444"
          sub={`Log each subject's study hours and tasks - and update them up to ${MAX_LOGS_PER_DAY} times a day. The charts refresh instantly so nothing slips through the cracks.`}>
          <div style={{ background: "var(--page-bg)", border: "1px solid rgba(255, 105, 61,.18)", borderRadius: 20, padding: "24px", boxShadow: "0 20px 46px -28px rgba(26,26,46,.4)", position: "relative", overflow: "hidden" }}>
            <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 4, background: `linear-gradient(90deg,${GREEN},${ORANGE})` }} />

            {/* header */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
              <div style={{ width: 38, height: 38, borderRadius: "50%", background: `linear-gradient(135deg,${ORANGE},${GOLD})`, color: "#fff", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 15 }}>{initial}</div>
              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ fontFamily: "Sora", fontWeight: 800, fontSize: "0.95rem", color: INK }}>{user?.name || "Student"} · {planExam}</div>
                <div style={{ fontSize: 11, color: MUTE }}>
                  {mentor?.name
                    ? <>Mentor: <strong style={{ color: NAVY, fontWeight: 700 }}>{mentor.name}</strong>{mentor.college ? ` · ${mentor.college}` : ""}</>
                    : "Mentor: Assigned · 1-on-1"}
                </div>
              </div>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 10.5, fontWeight: 800, color: "#16a34a", background: "rgba(34,197,94,.12)", border: "1px solid rgba(34,197,94,.3)", padding: "4px 10px", borderRadius: 50 }}>
                <motion.span animate={{ opacity: [1, .3, 1] }} transition={{ duration: 1.4, repeat: Infinity }} style={{ width: 7, height: 7, borderRadius: "50%", background: "#16a34a", display: "block" }} />
                LIVE · Active now
              </span>
            </div>

            {/* stat tiles */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(110px, 100%), 1fr))", gap: 10, marginBottom: 16 }}>
              {[
                { icon: Clock, c: ORANGE, v: todayEntry ? `${todayEntry.hours}h` : "0h", l: "Today" },
                { icon: Activity, c: "#6366f1", v: `${round1(weekHours)}h`, l: "This week" },
                { icon: Flame, c: "#ef4444", v: `${streak} day${streak === 1 ? "" : "s"}`, l: "Streak" },
                { icon: CheckCircle2, c: "#22c55e", v: tasksLabel, l: "Tasks done" },
                { icon: Target, c: "#FF693D", v: `${routinePct}%`, l: "Routine kept" },
              ].map(({ icon: Icon, c, v, l }) => (
                <div key={l} style={{ background: "var(--page-bg)", border: "1px solid rgba(255, 105, 61,.16)", borderRadius: 12, padding: "11px 10px", textAlign: "center" }}>
                  <Icon size={16} color={c} style={{ marginBottom: 4 }} />
                  <div style={{ fontFamily: "Sora", fontWeight: 800, fontSize: 14.5, color: INK }}>{v}</div>
                  <div style={{ fontSize: 10, color: MUTE, marginTop: 1 }}>{l}</div>
                </div>
              ))}
            </div>

            {/* log today - up to 3 updates a day, then locked till tomorrow */}
            {todayEntry && !editingLog ? (
              <div style={{ background: "#f0faf4", border: "1px solid rgba(34,197,94,.3)", borderRadius: 12, padding: "13px 15px", marginBottom: 18 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 800, color: "#15803d" }}>
                    <CheckCircle2 size={15} /> Logged for today ({fmtDay(todayIso)})
                    {/* updates-used pips */}
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 3, marginLeft: 2 }}>
                      {Array.from({ length: MAX_LOGS_PER_DAY }).map((_, i) => (
                        <span key={i} style={{ width: 6, height: 6, borderRadius: "50%", background: i < editsUsed ? "#15803d" : "#bbf7d0" }} />
                      ))}
                    </span>
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: "#15803d" }}>{editsUsed}/{MAX_LOGS_PER_DAY}</span>
                  </span>
                  {canLogMore ? (
                    <button type="button" onClick={startEditLog}
                      style={{ display: "inline-flex", alignItems: "center", gap: 5, background: `linear-gradient(135deg,${ORANGE},${GOLD})`, border: "none", borderRadius: 8, padding: "6px 12px", fontSize: 11, fontWeight: 800, color: "#fff", cursor: "pointer", fontFamily: "Sora", boxShadow: `0 8px 18px -10px ${ORANGE}` }}>
                      <Pencil size={12} /> Edit / update hours · {editsLeft} left
                    </button>
                  ) : (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "var(--page-bg)", border: "1px solid #cbd5e1", borderRadius: 8, padding: "5px 10px", fontSize: 10.5, fontWeight: 700, color: MUTE }}>
                      <Lock size={12} /> All {MAX_LOGS_PER_DAY} updates used · locked till tomorrow
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {subjects.map((s) => (
                    <span key={s} style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "var(--page-bg)", border: `1px solid ${subColor(s)}33`, borderRadius: 7, padding: "4px 9px", fontSize: 11, fontWeight: 700, color: NAVY }}>
                      <span style={{ width: 6, height: 6, borderRadius: "50%", background: subColor(s) }} /> {shortName(s)}: {subVal(todayEntry, s).h}h · {subVal(todayEntry, s).t}✓
                    </span>
                  ))}
                  <span style={{ background: "var(--page-bg)", border: "1px solid #e5e7eb", borderRadius: 7, padding: "4px 9px", fontSize: 11, fontWeight: 700, color: NAVY }}>Tasks: {todayEntry.tasksDone}/{todayEntry.tasksTotal}</span>
                  <span style={{ background: "var(--page-bg)", border: "1px solid #e5e7eb", borderRadius: 7, padding: "4px 9px", fontSize: 11, fontWeight: 700, color: todayEntry.routine ? "#15803d" : "#b91c1c" }}>Routine: {todayEntry.routine ? "Followed ✓" : "Missed"}</span>
                </div>
              </div>
            ) : (
              <form onSubmit={addLog} style={{ background: "#fffaf5", border: "1px solid rgba(255, 105, 61,.22)", borderRadius: 12, padding: "14px 16px", marginBottom: 18 }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: "#9a3412", marginBottom: 10 }}>
                  {editingLog ? "Update today" : "Log today"} ({fmtDay(todayIso)}) · hours & tasks completed per subject
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: 10, marginBottom: 12 }}>
                  {subjects.map((s) => (
                    <SubjectDualField key={s} subject={s}
                      hours={logForm.subjects?.[s]?.h ?? ""} tasks={logForm.subjects?.[s]?.t ?? ""}
                      onHours={(v) => setLogForm((st) => ({ ...st, subjects: { ...st.subjects, [s]: { ...st.subjects?.[s], h: v } } }))}
                      onTasks={(v) => setLogForm((st) => ({ ...st, subjects: { ...st.subjects, [s]: { ...st.subjects?.[s], t: v } } }))} />
                  ))}
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
                  <NumField label="Tasks planned (total)" value={logForm.tasksTotal} onChange={(v) => setLogForm((s) => ({ ...s, tasksTotal: v }))} placeholder="e.g. 21" />
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: "#6b7280" }}>Followed routine?</span>
                    <div style={{ display: "flex", gap: 5 }}>
                      {[["Yes", true], ["No", false]].map(([lbl, val]) => (
                        <button type="button" key={lbl} onClick={() => setLogForm((s) => ({ ...s, routine: val }))}
                          style={{ padding: "7px 13px", borderRadius: 8, border: `1.5px solid ${logForm.routine === val ? ORANGE : "#e5e7eb"}`, background: logForm.routine === val ? `${ORANGE}10` : "#fff", color: logForm.routine === val ? "#9a3412" : "#6b7280", fontWeight: 700, fontSize: 11.5, cursor: "pointer" }}>
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button type="submit" style={{ padding: "8px 14px", borderRadius: 9, border: "none", background: `linear-gradient(135deg,${ORANGE},${GOLD})`, color: "#fff", fontFamily: "Sora", fontWeight: 800, fontSize: 11.5, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Plus size={14} /> {editingLog ? "Save changes" : "Save today's log"}
                  </button>
                  {editingLog && (
                    <button type="button" onClick={() => { setEditingLog(false); setLogForm({ subjects: {}, tasksTotal: "", routine: true }); }}
                      style={{ padding: "8px 14px", borderRadius: 9, border: "1.5px solid #e5e7eb", background: "var(--page-bg)", color: MUTE, fontFamily: "Sora", fontWeight: 700, fontSize: 11.5, cursor: "pointer" }}>
                      Cancel
                    </button>
                  )}
                </div>
                <div style={{ fontSize: 10.5, color: MUTE, marginTop: 8, display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <RotateCw size={11} /> You can update today's log up to {MAX_LOGS_PER_DAY} times a day{editingLog ? ` - ${editsLeft} update${editsLeft === 1 ? "" : "s"} left after this` : ""}. It locks till tomorrow once used up.
                </div>
              </form>
            )}

            {/* weekly hours bars + goal gauge */}
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.5fr) minmax(0,1fr)", gap: 18, alignItems: "center" }} className="md-track-grid">
              {/* weekly-hours bar chart - premium card with gridlines */}
              <div style={{ background: "var(--page-bg)", border: "1px solid rgba(255, 105, 61,.18)", borderRadius: 14, padding: "14px 14px 12px", boxShadow: "0 16px 40px -30px rgba(255, 105, 61,.8)" }}>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 800, color: NAVY }}>Total study hours · last 7 days</span>
                  <span style={{ fontSize: 10, fontWeight: 800, color: ORANGE, background: `${ORANGE}12`, borderRadius: 50, padding: "2px 8px" }}>{round1(weekHours)}h total</span>
                </div>
                {/* plot: gridlines layer + bars layer share the same box.
                    Gridlines are bottom-anchored on the SAME scale as the bars
                    (bar max = 132px) so labels line up with the bar tops. */}
                <div style={{ position: "relative", height: 168 }}>
                  {/* horizontal gridlines + scale labels */}
                  {[0, 1, 2, 3].map((g) => {
                    const val = round1((maxH * g) / 3);
                    return (
                      <div key={g} style={{ position: "absolute", left: 0, right: 0, bottom: `${(g / 3) * 132}px`, display: "flex", alignItems: "center", gap: 6, pointerEvents: "none" }}>
                        <span style={{ fontSize: 9, color: "#b6bdc7", fontWeight: 700, width: 22, flexShrink: 0, textAlign: "right", transform: "translateY(50%)" }}>{val}h</span>
                        <span style={{ flex: 1, borderTop: g === 0 ? "2px solid #e7ebf0" : "1px dashed #eef1f5" }} />
                      </div>
                    );
                  })}
                  {/* bars */}
                  <div style={{ position: "absolute", inset: "0 0 0 28px", display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 7 }}>
                    {last7.map((e, i) => {
                      const h = Number(e.hours) || 0;
                      const isToday = i === last7.length - 1;
                      const isMissing = h === 0 && !isToday;
                      const dow = DOW[new Date(e.date).getDay()];
                      const barPx = h > 0 ? Math.max(5, Math.round((h / maxH) * 132)) : 3;

                      return (
                        <div key={e.date} title={isMissing ? `No study log for ${dow} - recorded as 0h` : `${h}h on ${dow}`}
                          style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", gap: 4 }}>

                          <span style={{ fontSize: 10, fontWeight: 800, color: isMissing ? "#9aa0aa" : (isToday ? ORANGE : INK) }}>
                            {h}h
                          </span>

                          <motion.div initial={{ height: 0 }} animate={{ height: barPx }} transition={{ type: "spring", stiffness: 120, damping: 18, delay: i * 0.06 }}
                            style={{ width: "100%", maxWidth: 28, borderRadius: "6px 6px 2px 2px",
                              background: isMissing ? "#e7ebf0" : (isToday ? `linear-gradient(180deg,${ORANGE},${GOLD})` : "linear-gradient(180deg,rgba(255, 105, 61,.6),rgba(255, 105, 61,.26))"),
                              boxShadow: isToday ? `0 8px 18px -8px ${ORANGE}` : "none" }} />
                        </div>
                      );
                    })}
                  </div>
                </div>
                {/* day labels row (aligned under the bars) */}
                <div style={{ display: "flex", justifyContent: "space-between", gap: 7, marginTop: 8, paddingLeft: 28 }}>
                  {last7.map((e, i) => (
                    <span key={e.date} style={{ flex: 1, minWidth: 0, textAlign: "center", fontSize: 10, fontWeight: 700, color: i === last7.length - 1 ? ORANGE : MUTE }}>
                      {DOW[new Date(e.date).getDay()]}
                    </span>
                  ))}
                </div>
                {/* subtle note so a 0h bar reads as "missed update", not a bug */}
                {last7.some((e, i) => Number(e.hours) === 0 && i !== last7.length - 1) && (
                  <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 7, fontSize: 10, fontWeight: 600, color: "#9aa0aa" }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: "#e7ebf0", flexShrink: 0 }} />
                    Days with no log are counted as 0h.
                  </div>
                )}
              </div>
              <div style={{ background: "var(--page-bg)", border: "1px solid rgba(34,197,94,.22)", borderRadius: 14, padding: "14px 12px 10px", boxShadow: "0 16px 40px -30px rgba(34,197,94,.9)", textAlign: "center" }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: NAVY, marginBottom: 2 }}>Weekly goal ({WEEK_TARGET_HRS}h)</div>
                <Gauge value={goalPct} label="of target" color="#22c55e" height={160} />
                <div style={{ fontSize: 10.5, color: MUTE, fontWeight: 600, marginTop: -2 }}>
                  {round1(weekHours)}h of {WEEK_TARGET_HRS}h · {Math.max(0, round1(WEEK_TARGET_HRS - weekHours))}h to go
                </div>
              </div>
            </div>
          </div>
        </Section>
              </div>
            )}

            {/* ── TAB 3: SUBJECT & TEST ANALYSIS ── */}
            {activeTab === "analysis" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        <Section id="subject-analysis" kicker="Every subject counts" title="Subject-wise Analysis" tColor={ORANGE}
          sub="Compare study velocity, weekly delta, and balance across Physics, Chemistry, and Maths.">
          
          {/* Top 3 Subject Performance Power Cards */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 12, marginBottom: 16 }}>
            {subjects.map((s) => {
              const now = round1(thisWkH[s]);
              const was = round1(lastWkH[s]);
              const d = round1(now - was);
              const c = subColor(s);
              const tasks = Math.round(thisWkT[s]);
              const sharePct = subjectPieTotal > 0 ? Math.round((now / subjectPieTotal) * 100) : 0;
              return (
                <motion.div
                  key={s}
                  whileHover={{ y: -2, boxShadow: "0 8px 20px -6px rgba(0,0,0,0.06)" }}
                  transition={{ duration: 0.18 }}
                  style={{
                    background: "#ffffff",
                    border: "1px solid #e2e8f0",
                    borderTop: `3px solid ${c}`,
                    borderRadius: 14,
                    padding: "13px 15px",
                    boxShadow: "0 4px 14px rgba(15,23,42,0.03)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      <span style={{ width: 8, height: 8, borderRadius: "50%", background: c, boxShadow: `0 0 0 3px ${c}25` }} />
                      <span style={{ fontFamily: INTER, fontWeight: 700, fontSize: 12.5, color: NAVY }}>{s}</span>
                    </div>
                    <span style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: c,
                      background: `${c}12`,
                      padding: "2px 7px",
                      borderRadius: 50,
                    }}>
                      {sharePct}% of study
                    </span>
                  </div>

                  <div>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                      <span style={{ fontFamily: SORA, fontWeight: 900, fontSize: 21, color: NAVY, lineHeight: 1 }}>{now}</span>
                      <span style={{ fontFamily: SORA, fontWeight: 700, fontSize: 11, color: MUTE }}>hrs</span>
                    </div>
                    {/* Progress track */}
                    <div style={{ width: "100%", height: 5, background: "#f1f5f9", borderRadius: 4, marginTop: 8, overflow: "hidden" }}>
                      <div style={{ width: `${Math.min(100, (now / Math.max(1, weekHours)) * 100)}%`, height: "100%", background: c, borderRadius: 4, transition: "width 0.5s ease" }} />
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 7, borderTop: "1px solid #f1f5f9" }}>
                    <span style={{ fontSize: 10.5, color: MUTE, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Clock size={11} color={c} /> {round1(now / 7)}h / day
                    </span>
                    <span style={{ fontSize: 10.5, color: MUTE, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <CheckCircle2 size={11} color={c} /> {tasks} tasks
                    </span>
                  </div>

                  <div style={{ marginTop: -4 }}>
                    <DeltaPill d={d} unit="h" subtext="vs last week" />
                  </div>
                </motion.div>
              );
            })}
          </div>

          {/* 7-Day Trend Visualizations */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))", gap: 18, marginBottom: 18 }}>
            <ChartCard title="Study hours per subject · last 7 days" hint="Compare daily hours for Physics, Chemistry & Maths" accent={ORANGE}>
              <Trend data={subjectHourTrend} lines={subjectLines} height={230} fmt={(v) => `${v}h`} />
            </ChartCard>
            <ChartCard title="Tasks completed per subject · last 7 days" hint="Total tasks and practice questions solved by subject" accent={ORANGE}>
              <Trend data={subjectTaskTrend} lines={subjectLines} height={230} />
            </ChartCard>
          </div>

          {/* Time Split Donut & Subject Equilibrium Audit */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))", gap: 18, alignItems: "start" }} className="md-track-grid">
            <ChartCard title="Time split this week" hint="Percentage share of total hours studied" accent={ORANGE}>
              {subjectPie.length ? (
                <div className="md-donut-row" style={{ display: "grid", gridTemplateColumns: "minmax(150px,auto) minmax(0,1fr)", gap: 16, alignItems: "center" }}>
                  <CenterDonut
                    data={subjectPie}
                    colors={subjectPieColors}
                    centerLabel={`${round1(subjectPieTotal)}h`}
                    centerSub="total"
                    height={200}
                    fmt={(v) => `${v}h`}
                  />
                  <DonutLegend data={subjectPie} colors={subjectPieColors} fmt={(v) => `${v}h`} />
                </div>
              ) : <ChartHint text="Log today's subject hours to see your split." />}
            </ChartCard>

            <ChartCard title="Subject Equilibrium Audit" hint="AI balance check across subjects" accent="#10b981">
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {subjects.map((s) => {
                  const now = round1(thisWkH[s]);
                  const pctShare = subjectPieTotal > 0 ? Math.round((now / subjectPieTotal) * 100) : 0;
                  const c = subColor(s);
                  return (
                    <div key={s} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ width: 8, height: 8, borderRadius: "50%", background: c }} />
                          <span style={{ color: NAVY }}>{s}</span>
                        </div>
                        <span style={{ color: c }}>{now}h ({pctShare}%)</span>
                      </div>
                      <div style={{ width: "100%", height: 7, background: "#f1f5f9", borderRadius: 4, overflow: "hidden" }}>
                        <div style={{ width: `${pctShare}%`, height: "100%", background: c, borderRadius: 4, transition: "width 0.5s ease" }} />
                      </div>
                    </div>
                  );
                })}

                <div style={{
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: 12,
                  padding: "12px 14px",
                  marginTop: 4,
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 10,
                }}>
                  <Lightbulb size={16} color="#FF693D" style={{ flexShrink: 0, marginTop: 2 }} />
                  <div style={{ fontSize: 12, color: "#475569", lineHeight: 1.55 }}>
                    {lowestSubject && weekHours > 0 && thisWkH[lowestSubject] < weekHours * 0.22 ? (
                      <>
                        <strong style={{ color: NAVY }}>Effort imbalance detected:</strong> {lowestSubject} received only {subjectPieTotal > 0 ? Math.round((thisWkH[lowestSubject] / subjectPieTotal) * 100) : 0}% of your total time this week. Reallocate 45–60 min to {lowestSubject} daily to avoid score dips.
                      </>
                    ) : (
                      <>
                        <strong style={{ color: "#16a34a" }}>Healthy subject balance:</strong> Your hours are well distributed across {subjects.join(", ")}. Maintain this tempo for upcoming mock tests.
                      </>
                    )}
                  </div>
                </div>
              </div>
            </ChartCard>
          </div>
        </Section>

        {/* ── SECTION: TEST ANALYSIS & RANK ENGINE ── */}
        <Section id="test-analysis" kicker="Every test counts" title="Test Analysis" tColor="#FF693D"
          sub={rankEnabled
            ? "Enter your marks, silly mistakes and weak chapters. Pick JEE Mains/Advanced to get a predicted rank - everything else is analysed automatically."
            : "Enter your marks, silly mistakes and weak chapters - we analyse accuracy, score and week-on-week change automatically."}>
          {/* Nudge: no test logged in a week */}
          {showTestReminder && (
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", background: "linear-gradient(135deg,#fff5f1,#fff4ef)", border: "1px solid rgba(255,105,61,.28)", borderRadius: 14, padding: "13px 16px", marginBottom: 16 }}>
              {testAskStage === "ask" ? (
                <>
                  <AlertCircle size={18} color="#FF693D" style={{ flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 180, fontSize: 13.5, fontWeight: 700, color: NAVY }}>
                    Have you taken a test since your last update? Keep your analysis up to date.
                  </span>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="button" onClick={() => setTestAskStage("confirm")}
                      style={{ background: "#FF693D", color: "#fff", border: "none", borderRadius: 10, padding: "8px 16px", fontFamily: "Sora", fontWeight: 800, fontSize: 12.5, cursor: "pointer", boxShadow: "0 8px 18px -10px #FF693D" }}>
                      Yes, I did
                    </button>
                    <button type="button" onClick={() => { setTestRemindSnooze(todayIso); setTestAskStage("ask"); }}
                      style={{ background: "var(--page-bg)", color: MUTE, border: "1.5px solid #e5e7eb", borderRadius: 10, padding: "8px 16px", fontFamily: "Sora", fontWeight: 700, fontSize: 12.5, cursor: "pointer" }}>
                      No, not yet
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <Sparkles size={18} color="#FF693D" style={{ flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 180, fontSize: 13.5, fontWeight: 700, color: NAVY }}>
                    Great - add its marks below and we'll refresh your score, accuracy{rankEnabled ? " and rank" : ""} instantly.
                  </span>
                  <button type="button" onClick={() => scrollTo("add-test-form")}
                    style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "#FF693D", color: "#fff", border: "none", borderRadius: 10, padding: "8px 16px", fontFamily: "Sora", fontWeight: 800, fontSize: 12.5, cursor: "pointer", boxShadow: "0 8px 18px -10px #FF693D" }}>
                    <Plus size={14} /> Update the test
                  </button>
                </>
              )}
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(330px, 100%), 1fr))", gap: 16 }}>
            {/* left column - Add Test Form + Rank Prediction */}
            <div id="add-test-form" style={{ background: "#ffffff", border: "1.5px solid rgba(255,105,61,.2)", borderRadius: 16, padding: "16px 18px", boxShadow: "0 10px 30px -15px rgba(26,26,46,.08)", position: "relative", overflow: "hidden" }}>
              <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: `linear-gradient(90deg,${ORANGE},${GOLD})` }} />
              
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 28, height: 28, borderRadius: 8, background: "#fff7ed", display: "grid", placeItems: "center" }}>
                    <Trophy size={15} color="#FF693D" />
                  </div>
                  <div>
                    <h3 style={{ fontFamily: INTER, fontWeight: 800, fontSize: 13.5, color: INK, margin: 0 }}>Add a test result</h3>
                    <div style={{ fontSize: 10, color: MUTE, marginTop: 1 }}>Test score breakdown & error analysis</div>
                  </div>
                </div>
                <span style={{ fontSize: 9.5, fontWeight: 800, color: "#FF693D", background: "rgba(255,105,61,0.1)", border: "1px solid rgba(255,105,61,0.2)", borderRadius: 50, padding: "2px 8px", textTransform: "uppercase", letterSpacing: 0.5 }}>
                  AI Diagnostics
                </span>
              </div>

              {/* JEE-only test type toggle */}
              {rankEnabled && (
                <div style={{ display: "flex", background: "#f1f5f9", padding: 3, borderRadius: 10, gap: 3, marginBottom: 12 }}>
                  {[["main", "JEE Mains (300 Marks)"], ["adv", "JEE Advanced (360 Marks)"]].map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTestType(val)}
                      style={{
                        flex: 1,
                        padding: "6px 10px",
                        borderRadius: 7,
                        border: "none",
                        background: testForm.type === val ? "#ffffff" : "transparent",
                        color: testForm.type === val ? "#0f172a" : "#64748b",
                        fontFamily: INTER,
                        fontWeight: 700,
                        fontSize: 10.5,
                        cursor: "pointer",
                        boxShadow: testForm.type === val ? "0 2px 6px rgba(0,0,0,0.06)" : "none",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 5,
                        transition: "all 0.15s ease",
                      }}
                    >
                      <Trophy size={11} color={testForm.type === val ? "#FF693D" : "#94a3b8"} />
                      {lbl}
                    </button>
                  ))}
                </div>
              )}

              <form onSubmit={addTest} style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                <TextField label="Test Name / Series" value={testForm.name} onChange={(v) => setTestForm((s) => ({ ...s, name: v }))} placeholder="e.g. Mock 4" icon={Award} />

                {rankEnabled && isAdv(testForm.type) ? (
                  <>
                    <div style={{ background: "#fff5f1", border: "1px solid #fecfbf", borderRadius: 10, padding: "8px 10px", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <Timer size={13} color="#E0421F" />
                      <span style={{ fontSize: 10.5, fontWeight: 800, color: "#E0421F" }}>Full exam · 6 hours total</span>
                      <span style={{ fontSize: 10, color: "#FF693D" }}>Paper 1 (3h) + Paper 2 (3h) - enter both papers below</span>
                    </div>

                    <div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: "#E0421F", marginBottom: 5, textTransform: "uppercase", letterSpacing: 0.4 }}>
                        Paper 1 · Marks per section (out of {ADV_PAPER_SUB_MAX} each · {ADV_PAPER_TOTAL} total)
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                        <NumField label="Physics" value={testForm.mp} onChange={(v) => setTestForm((s) => ({ ...s, mp: v }))} placeholder="0" full />
                        <NumField label="Chemistry" value={testForm.mc} onChange={(v) => setTestForm((s) => ({ ...s, mc: v }))} placeholder="0" full />
                        <NumField label="Maths" value={testForm.mm} onChange={(v) => setTestForm((s) => ({ ...s, mm: v }))} placeholder="0" full />
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: "#E0421F", marginBottom: 5, textTransform: "uppercase", letterSpacing: 0.4 }}>
                        Paper 2 · Marks per section (out of {ADV_PAPER_SUB_MAX} each · {ADV_PAPER_TOTAL} total)
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                        <NumField label="Physics" value={testForm.mp2} onChange={(v) => setTestForm((s) => ({ ...s, mp2: v }))} placeholder="0" full />
                        <NumField label="Chemistry" value={testForm.mc2} onChange={(v) => setTestForm((s) => ({ ...s, mc2: v }))} placeholder="0" full />
                        <NumField label="Maths" value={testForm.mm2} onChange={(v) => setTestForm((s) => ({ ...s, mm2: v }))} placeholder="0" full />
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <NumField label="Total marks of exam" value={testForm.advTotal} onChange={(v) => setTestForm((s) => ({ ...s, advTotal: v }))} placeholder={String(ADV_FULL_TOTAL)} full />
                      <NumField label="Total questions in exam" value={testForm.advQuestions} onChange={(v) => setTestForm((s) => ({ ...s, advQuestions: v }))} placeholder={String(ADV_FULL_QUESTIONS)} full />
                    </div>
                    <SelectField label="Category (Quota Pool)" value={testForm.category} onChange={(v) => setTestForm((s) => ({ ...s, category: v }))} options={CATEGORIES} icon={Users} />
                  </>
                ) : rankEnabled && testForm.type === "main" ? (
                  <>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 5 }}>
                        <span style={{ fontSize: 10, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: 0.4 }}>
                          Marks per section (out of {maxPerSubject(false)} each · total {maxTotal(false)})
                        </span>
                        <span style={{ fontSize: 10, fontWeight: 800, color: (Number(testForm.mp)||0)+(Number(testForm.mc)||0)+(Number(testForm.mm)||0) > 0 ? "#FF693D" : "#94a3b8" }}>
                          Total: {(Number(testForm.mp)||0) + (Number(testForm.mc)||0) + (Number(testForm.mm)||0)} / 300
                        </span>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                        <div style={{ border: "1.5px solid rgba(99,102,241,0.25)", background: "#fbfbfe", borderRadius: 10, padding: "8px 8px 6px" }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#6366f1" }} />
                              <span style={{ fontSize: 10.5, fontWeight: 800, color: NAVY }}>Physics</span>
                            </div>
                            <span style={{ fontSize: 9, fontWeight: 700, color: "#6366f1", background: "rgba(99,102,241,0.1)", borderRadius: 4, padding: "1px 4px" }}>/ 100</span>
                          </div>
                          <input
                            value={testForm.mp}
                            onChange={(e) => setTestForm((s) => ({ ...s, mp: e.target.value }))}
                            placeholder="0"
                            inputMode="decimal"
                            style={{
                              width: "100%", padding: "5px 7px", borderRadius: 6, border: "1px solid #e2e8f0",
                              fontSize: 12, fontFamily: SORA, fontWeight: 800, color: NAVY, outline: "none", boxSizing: "border-box", background: "#fff"
                            }}
                            onFocus={(e) => { e.target.style.borderColor = "#6366f1"; }}
                            onBlur={(e) => { e.target.style.borderColor = "#e2e8f0"; }}
                          />
                        </div>

                        <div style={{ border: "1.5px solid rgba(16,185,129,0.25)", background: "#fbfefe", borderRadius: 10, padding: "8px 8px 6px" }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#10b981" }} />
                              <span style={{ fontSize: 10.5, fontWeight: 800, color: NAVY }}>Chemistry</span>
                            </div>
                            <span style={{ fontSize: 9, fontWeight: 700, color: "#10b981", background: "rgba(16,185,129,0.1)", borderRadius: 4, padding: "1px 4px" }}>/ 100</span>
                          </div>
                          <input
                            value={testForm.mc}
                            onChange={(e) => setTestForm((s) => ({ ...s, mc: e.target.value }))}
                            placeholder="0"
                            inputMode="decimal"
                            style={{
                              width: "100%", padding: "5px 7px", borderRadius: 6, border: "1px solid #e2e8f0",
                              fontSize: 12, fontFamily: SORA, fontWeight: 800, color: NAVY, outline: "none", boxSizing: "border-box", background: "#fff"
                            }}
                            onFocus={(e) => { e.target.style.borderColor = "#10b981"; }}
                            onBlur={(e) => { e.target.style.borderColor = "#e2e8f0"; }}
                          />
                        </div>

                        <div style={{ border: "1.5px solid rgba(255,105,61,0.25)", background: "#fffbfa", borderRadius: 10, padding: "8px 8px 6px" }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#FF693D" }} />
                              <span style={{ fontSize: 10.5, fontWeight: 800, color: NAVY }}>Maths</span>
                            </div>
                            <span style={{ fontSize: 9, fontWeight: 700, color: "#FF693D", background: "rgba(255,105,61,0.1)", borderRadius: 4, padding: "1px 4px" }}>/ 100</span>
                          </div>
                          <input
                            value={testForm.mm}
                            onChange={(e) => setTestForm((s) => ({ ...s, mm: e.target.value }))}
                            placeholder="0"
                            inputMode="decimal"
                            style={{
                              width: "100%", padding: "5px 7px", borderRadius: 6, border: "1px solid #e2e8f0",
                              fontSize: 12, fontFamily: SORA, fontWeight: 800, color: NAVY, outline: "none", boxSizing: "border-box", background: "#fff"
                            }}
                            onFocus={(e) => { e.target.style.borderColor = "#FF693D"; }}
                            onBlur={(e) => { e.target.style.borderColor = "#e2e8f0"; }}
                          />
                        </div>
                      </div>
                    </div>
                    <SelectField label="Category (Quota Pool)" value={testForm.category} onChange={(v) => setTestForm((s) => ({ ...s, category: v }))} options={CATEGORIES} icon={Users} />
                  </>
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <NumField label="Total marks" value={testForm.total} onChange={(v) => setTestForm((s) => ({ ...s, total: v }))} placeholder="300" full />
                    <NumField label="Marks scored" value={testForm.scored} onChange={(v) => setTestForm((s) => ({ ...s, scored: v }))} placeholder="178" full />
                  </div>
                )}

                {/* Question Diagnostics Scorecard */}
                <div>
                  <span style={{ fontSize: 10, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: 0.4, display: "block", marginBottom: 5 }}>
                    Question Diagnostics (Accuracy Scorecard)
                  </span>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                    <div style={{ border: "1px solid #bbf7d0", background: "#f0fdf4", borderRadius: 8, padding: "6px 8px" }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: "#166534", marginBottom: 3 }}>Correct (+4)</div>
                      <input
                        value={testForm.correct}
                        onChange={(e) => setTestForm((s) => ({ ...s, correct: e.target.value }))}
                        placeholder="64"
                        inputMode="numeric"
                        style={{ width: "100%", padding: "5px 6px", borderRadius: 5, border: "1px solid #bbf7d0", fontSize: 12, fontWeight: 700, color: "#166534", background: "#fff", outline: "none", boxSizing: "border-box" }}
                      />
                    </div>
                    <div style={{ border: "1px solid #fecaca", background: "#fef2f2", borderRadius: 8, padding: "6px 8px" }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: "#991b1b", marginBottom: 3 }}>Wrong (-1)</div>
                      <input
                        value={testForm.wrong}
                        onChange={(e) => setTestForm((s) => ({ ...s, wrong: e.target.value }))}
                        placeholder="14"
                        inputMode="numeric"
                        style={{ width: "100%", padding: "5px 6px", borderRadius: 5, border: "1px solid #fecaca", fontSize: 12, fontWeight: 700, color: "#991b1b", background: "#fff", outline: "none", boxSizing: "border-box" }}
                      />
                    </div>
                    <div style={{ border: "1px solid #e2e8f0", background: "#f8fafc", borderRadius: 8, padding: "6px 8px" }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: "#475569", marginBottom: 3 }}>Skipped (0)</div>
                      <input
                        value={testForm.skipped}
                        onChange={(e) => setTestForm((s) => ({ ...s, skipped: e.target.value }))}
                        placeholder="12"
                        inputMode="numeric"
                        style={{ width: "100%", padding: "5px 6px", borderRadius: 5, border: "1px solid #cbd5e1", fontSize: 12, fontWeight: 700, color: "#475569", background: "#fff", outline: "none", boxSizing: "border-box" }}
                      />
                    </div>
                  </div>
                </div>

                {/* Silly Mistakes & Quick Chips */}
                <div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr", gap: 8, marginBottom: 6 }}>
                    <NumField label="Silly mistakes count" value={testForm.silly} onChange={(v) => setTestForm((s) => ({ ...s, silly: v }))} placeholder="e.g. 4" full />
                    <TextField label="Silly mistake root cause" value={testForm.sillyTopic} onChange={(v) => setTestForm((s) => ({ ...s, sillyTopic: v }))} placeholder="e.g. Sign errors" />
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 9.5, fontWeight: 600, color: "#94a3b8" }}>Quick pick:</span>
                    {["Calculation error", "Sign error", "Question misread", "Formula slip"].map((topic) => (
                      <button
                        key={topic}
                        type="button"
                        onClick={() => setTestForm((s) => ({ ...s, sillyTopic: topic }))}
                        style={{
                          background: testForm.sillyTopic === topic ? "#fff7ed" : "#f1f5f9",
                          border: `1px solid ${testForm.sillyTopic === topic ? "#fed7aa" : "#e2e8f0"}`,
                          borderRadius: 5,
                          padding: "2px 7px",
                          fontSize: 9.5,
                          fontWeight: 600,
                          color: testForm.sillyTopic === topic ? "#c2410c" : "#475569",
                          cursor: "pointer",
                        }}
                      >
                        {topic}
                      </button>
                    ))}
                  </div>
                </div>

                <SelectField label="Time bottleneck (over-spent on)" value={testForm.overspent} onChange={(v) => setTestForm((s) => ({ ...s, overspent: v }))} options={["", ...subjects]} placeholders={{ "": "Select subject" }} labels={Object.fromEntries(subjects.map((s) => [s, s]))} icon={Timer} />
                
                <button
                  type="submit"
                  disabled={!testFormComplete()}
                  style={{
                    marginTop: 2,
                    padding: "10px 16px",
                    borderRadius: 10,
                    border: "none",
                    background: testFormComplete() ? "linear-gradient(135deg, #FF693D 0%, #E0421F 100%)" : "#fed7aa",
                    color: "#ffffff",
                    fontFamily: SORA,
                    fontWeight: 800,
                    fontSize: 11.5,
                    cursor: testFormComplete() ? "pointer" : "not-allowed",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 7,
                    boxShadow: testFormComplete() ? "0 6px 18px -6px rgba(255,105,61,0.5)" : "none",
                    transition: "all 0.15s ease",
                  }}
                >
                  <Sparkles size={14} />
                  {rankEnabled && (testForm.type === "main" || isAdv(testForm.type)) ? "Analyse Test & Predict Rank" : "Analyse Test Performance"}
                </button>

                {!testFormComplete() && (
                  <div style={{ fontSize: 10.5, color: "#9a3412", background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 8, padding: "6px 10px", display: "flex", alignItems: "center", gap: 6, lineHeight: 1.4 }}>
                    <AlertCircle size={13} color="#ea580c" style={{ flexShrink: 0 }} /> Fill in every field above - a test is only analysed once all details are entered.
                  </div>
                )}
              </form>

              {/* improvement / decline report */}
              {latest && (
                <div style={{
                  marginTop: 14,
                  background: improvement == null ? "#f8fafc" : improvement >= 0 ? "#f0fdf4" : "#fef2f2",
                  border: `1px solid ${improvement == null ? "#e2e8f0" : improvement >= 0 ? "#bbf7d0" : "#fecaca"}`,
                  borderRadius: 12,
                  padding: "11px 13px",
                  boxShadow: "0 2px 8px rgba(0,0,0,0.02)",
                }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 5 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {improvement == null ? <BarChart3 size={14} color="#64748b" />
                        : improvement >= 0 ? <TrendingUp size={14} color="#16a34a" /> : <TrendingDown size={14} color="#dc2626" />}
                      <span style={{ fontFamily: INTER, fontWeight: 700, fontSize: 12, color: INK }}>
                        {latest.name} · {pct(latest)}% Score
                      </span>
                    </div>
                    <span style={{ fontSize: 10, fontWeight: 700, color: acc(latest) >= 75 ? "#16a34a" : "#d97706", background: "#fff", padding: "1px 6px", borderRadius: 5, border: "1px solid #e2e8f0" }}>
                      {acc(latest)}% Accuracy
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: "#374151", lineHeight: 1.45 }}>
                    {improvement == null
                      ? "Add one more test and we'll track your score trajectory automatically."
                      : improvement >= 0
                        ? `Great momentum - your score is up ${improvement}% vs ${prev.name}. Keep this pacing steady.`
                        : `Your score dropped ${Math.abs(improvement)}% vs ${prev.name}. Review your weak topics with your mentor this week.`}
                  </div>
                </div>
              )}

              {/* rank prediction (JEE only) */}
              {rankEnabled && (() => {
                const live = getLiveRank();
                if (live && testForm.name) {
                  return <RankCard r={live.rank} name={live.name} />;
                }
                return latestRankTest?.rank ? <RankCard r={latestRankTest.rank} name={latestRankTest.name} /> : null;
              })()}
            </div>

            {/* right column - charts + strategies */}
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <ChartCard title="Score trend" hint="Your marks across every test (vs 75% target)" accent="#FF693D">
                <Trend data={scoreTrend} lines={[{ key: "you", label: "You", color: ORANGE }, { key: "target", label: "Target (75%)", color: "#94a3b8" }]} height={190} />
              </ChartCard>
              
              <ChartCard title="Accuracy trend" hint="Correct ÷ attempted, test over test" accent="#22c55e">
                <Trend data={accTrend} lines={[{ key: "accuracy", label: "Accuracy %", color: "#22c55e" }]} height={170} fmt={(v) => `${v}%`} />
              </ChartCard>

              {/* Modern AI Diagnostic Strategies Panel */}
              <div style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                background: "#ffffff",
                border: "1.5px solid rgba(255,105,61,0.2)",
                borderRadius: 16,
                padding: "16px 18px",
                boxShadow: "0 6px 24px -10px rgba(15,23,42,0.05)",
              }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                    <div style={{ width: 28, height: 28, borderRadius: 8, background: "#fff7ed", display: "grid", placeItems: "center" }}>
                      <Lightbulb size={15} color="#FF693D" />
                    </div>
                    <div>
                      <span style={{ fontFamily: INTER, fontWeight: 800, fontSize: 13, color: INK }}>AI Mentorship Strategies</span>
                      <div style={{ fontSize: 10, color: MUTE, marginTop: 1 }}>Tailored recommendations from your test trends</div>
                    </div>
                  </div>
                  <span style={{ fontSize: 9.5, fontWeight: 700, color: "#16a34a", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 50, padding: "2px 8px" }}>
                    Action Plan
                  </span>
                </div>

                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8, justifyContent: "space-around" }}>
                  {strategies.map((st, i) => (
                    <div
                      key={i}
                      style={{
                        display: "flex",
                        gap: 10,
                        alignItems: "flex-start",
                        padding: "8px 10px",
                        borderRadius: 10,
                        background: "#f8fafc",
                        border: "1px solid #f1f5f9",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <span style={{
                        width: 28,
                        height: 28,
                        borderRadius: 7,
                        background: `${st.color}14`,
                        border: `1px solid ${st.color}30`,
                        display: "grid",
                        placeItems: "center",
                        flexShrink: 0,
                        marginTop: 1,
                      }}>
                        <st.icon size={14} color={st.color} />
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        {st.tag && (
                          <span style={{
                            fontSize: 9,
                            fontWeight: 700,
                            color: st.color,
                            textTransform: "uppercase",
                            letterSpacing: 0.5,
                            display: "block",
                            marginBottom: 2,
                          }}>
                            {st.tag}
                          </span>
                        )}
                        <span style={{ fontSize: 11.5, color: "#334155", lineHeight: 1.45, fontWeight: 500 }}>
                          {st.text}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </Section>
              </div>
            )}

            {/* ── TAB 4: BACKLOG CLEARING ── */}
            {activeTab === "backlog" && (
              <div>
                        <Section id="backlog" kicker="Catch up without burning out" title="Backlog Clearing Sprints" tColor="#FF693D"
          sub="A structured catch-up system that clears months of pending chapters - list them, rate your strength, and set a plan date.">
          <div style={{ background: "var(--page-bg)", border: "1px solid rgba(255,105,61,.18)", borderRadius: 16, padding: "18px 20px", boxShadow: "0 16px 40px -28px rgba(26,26,46,.35)", position: "relative", overflow: "hidden" }}>
            <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: "linear-gradient(90deg,#FF693D,#E0421F)" }} />

            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
              <span style={{ width: 38, height: 38, borderRadius: 10, background: "#fff5f1", border: "1px solid #fecfbf", display: "grid", placeItems: "center" }}><Rocket size={18} color="#FF693D" /></span>
              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ fontFamily: "Sora", fontWeight: 800, fontSize: "0.95rem", color: INK }}>Your backlog · {backlogDone}/{backlog.length} cleared</div>
                <div style={{ height: 7, borderRadius: 5, background: "#f1f5f9", overflow: "hidden", marginTop: 6, maxWidth: 300 }}>
                  <motion.div initial={{ width: 0 }} animate={{ width: `${backlogPct}%` }} style={{ height: "100%", borderRadius: 5, background: "linear-gradient(90deg,#FF693D,#E0421F)" }} />
                </div>
              </div>
              <div style={{ fontFamily: "Sora", fontWeight: 900, fontSize: 20, color: "#FF693D" }}>{backlogPct}%</div>
            </div>

            <form onSubmit={addBacklog} style={{ background: "#fff8f4", border: "1px solid #ffe0d4", borderRadius: 12, padding: "13px 15px", marginBottom: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(130px, 100%), 1fr))", gap: 8, alignItems: "flex-end" }}>
              <SelectField label="Subject" value={blForm.subject} onChange={(v) => setBlForm((s) => ({ ...s, subject: v }))} options={subjects} labels={Object.fromEntries(subjects.map((s) => [s, s]))} />
              <TextField label="Topic / chapter" value={blForm.topic} onChange={(v) => setBlForm((s) => ({ ...s, topic: v }))} placeholder="e.g. Rotational Motion" />
              <SelectField label="How strong are you?" value={blForm.strength} onChange={(v) => setBlForm((s) => ({ ...s, strength: v }))} options={["weak", "medium", "strong"]} labels={{ weak: "Weak", medium: "Medium", strong: "Strong" }} />
              <DateField label="Target date" value={blForm.targetDate} onChange={(v) => setBlForm((s) => ({ ...s, targetDate: v }))} />
              <button type="submit" style={{ padding: "8px 14px", borderRadius: 9, border: "none", background: "linear-gradient(135deg,#FF693D,#E0421F)", color: "#fff", fontFamily: "Sora", fontWeight: 800, fontSize: 11.5, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, height: 36 }}>
                <Plus size={14} /> Add
              </button>
            </form>

            {backlog.length ? (
              <motion.div style={{ display: "flex", flexDirection: "column", gap: 8 }}
                initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.05 } } }}>
                <AnimatePresence initial={false}>
                {backlog.map((b) => {
                  const st = STRENGTHS[b.strength] || STRENGTHS.weak;
                  const date = blDate(b);
                  const overdue = !b.done && date && date < todayIso;
                  return (
                    <motion.div key={b.id} layout
                      variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}
                      exit={{ opacity: 0, x: -14, transition: { duration: 0.18 } }}
                      whileHover={{ x: 3 }}
                      transition={{ type: "spring", stiffness: 320, damping: 28 }}
                      style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", background: b.done ? "#f8fafc" : overdue ? "#fff5f5" : "#fff", border: `1px solid ${overdue ? "#fecaca" : "#eef2f7"}`, borderRadius: 10, padding: "10px 12px", opacity: b.done ? 0.72 : 1 }}>
                      <button onClick={() => toggleBacklog(b.id)} title={b.done ? "Mark as pending" : "Mark cleared"}
                        style={{ width: 22, height: 22, borderRadius: 6, border: `1.5px solid ${b.done ? GREEN : "#cbd5e1"}`, background: b.done ? GREEN : "#fff", display: "grid", placeItems: "center", cursor: "pointer", flexShrink: 0 }}>
                        {b.done && <CheckCircle2 size={14} color="#fff" />}
                      </button>
                      <span style={{ width: 8, height: 8, borderRadius: "50%", background: subColor(b.subject), flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 140 }}>
                        <div style={{ fontFamily: "Sora", fontWeight: 700, fontSize: 12, color: NAVY, textDecoration: b.done ? "line-through" : "none" }}>{b.topic}</div>
                        <div style={{ fontSize: 10.5, color: MUTE }}>{shortName(b.subject)}</div>
                      </div>
                      <span style={{ background: `${st.color}14`, border: `1px solid ${st.color}40`, color: st.color, borderRadius: 50, padding: "3px 9px", fontSize: 10, fontWeight: 800 }}>{st.label}</span>
                      {date && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10.5, color: overdue ? "#dc2626" : "#6b7280", fontWeight: overdue ? 800 : 600 }}>
                          <CalendarDays size={12} /> {overdue ? "Overdue · " : "Target "}{fmtDay(date)}
                        </span>
                      )}
                      <button onClick={() => removeBacklog(b.id)} title="Remove" style={{ width: 26, height: 26, borderRadius: 7, border: "1px solid #fee2e2", background: "var(--page-bg)", color: "#ef4444", display: "grid", placeItems: "center", cursor: "pointer", flexShrink: 0 }}>
                        <Trash2 size={13} />
                      </button>
                    </motion.div>
                  );
                })}
                </AnimatePresence>
              </motion.div>
            ) : (
              <div style={{ textAlign: "center", padding: "20px 0", color: "#9ca3af", fontSize: 11.5 }}>
                <BookOpen size={22} style={{ marginBottom: 6, opacity: .6 }} /><br />No backlog yet - add your pending chapters above.
              </div>
            )}
          </div>
        </Section>
              </div>
            )}

            {/* ── TAB 6: MENTOR GUIDANCE & TASKS ── */}
            {activeTab === "mentor" && (
              <div>
                        <Section id="mentor-tools" kicker="Proof, not guesswork" title="What Your Mentor Breaks Down" tColor={GOLD}
          sub="Every number you enter is automatically turned into the exact breakdowns your mentor reviews - and an action list for the week.">

          {/* AI insights banner */}
          <div style={{ background: "linear-gradient(135deg,#fffaf0,#fff)", border: `1px solid ${GOLD}44`, borderRadius: 16, padding: "16px 18px", marginBottom: 16, boxShadow: "0 16px 40px -30px rgba(245,166,35,.8)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <span style={{ width: 32, height: 32, borderRadius: 9, background: `${GOLD}1a`, border: `1px solid ${GOLD}44`, display: "grid", placeItems: "center" }}><Brain size={16} color={GOLD} /></span>
              <div>
                <div style={{ fontFamily: "Sora", fontWeight: 800, fontSize: "0.95rem", color: INK }}>AI auto-analysis</div>
                <div style={{ fontSize: 10.5, color: MUTE }}>Improvement & decline report, updated from your latest log & test</div>
              </div>
            </div>
            <div style={{ display: "grid", gap: 6 }}>
              {insights.length ? insights.map((ins, i) => (
                <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start", background: "var(--page-bg)", border: "1px solid #f1f5f9", borderRadius: 10, padding: "8px 11px" }}>
                  {ins.tone === "up" ? <TrendingUp size={14} color="#16a34a" style={{ flexShrink: 0, marginTop: 1 }} />
                    : ins.tone === "down" ? <TrendingDown size={14} color="#dc2626" style={{ flexShrink: 0, marginTop: 1 }} />
                    : <Minus size={14} color="#64748b" style={{ flexShrink: 0, marginTop: 1 }} />}
                  <span style={{ fontSize: 11.5, color: "#374151", lineHeight: 1.45 }}>{ins.text}</span>
                </div>
              )) : <span style={{ fontSize: 11.5, color: MUTE }}>Add a couple of tests and daily logs to unlock your improvement & decline report.</span>}
            </div>
          </div>

          <div className="md-tools-grid" style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 14 }}>
            {/* Silly-mistake audit */}
            <ToolCard icon={Crosshair} color="#ef4444" title="Silly-mistake audit" desc="Marks lost to silly errors - tracked, by topic, and killed.">
              {sillyTrend.length ? (
                <>
                  <Bars data={sillyTrend.slice(-8)} bars={[{ key: "silly", label: "Silly mistakes", color: "#ef4444" }]} height={170} angle={-25} />
                  {latest && prev && (
                    <DeltaPill d={Number(latest?.silly || 0) - Number(prev?.silly || 0)} lowerIsBetter subtext={`${prev?.silly ?? 0} → ${latest?.silly ?? 0} this test`} />
                  )}
                  {sillyTopics.length > 0 && (
                    <div style={{ marginTop: 10 }}>
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: MUTE, marginBottom: 5 }}>Where silly mistakes happen</div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                        {sillyTopics.slice(0, 5).map(([c, n]) => (
                          <span key={c} style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", borderRadius: 50, padding: "3px 8px", fontSize: 10, fontWeight: 700 }}>{c}{n > 1 ? ` ×${n}` : ""}</span>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : <ChartHint text="Add tests with silly-mistake counts & topics." />}
            </ToolCard>

            {/* Chapter strength & weekly coverage - feeds the parent chapter report */}
            <ToolCard icon={BookOpen} color="#FF693D" title="Add a chapter" desc="Tag each chapter weak / medium / strong and how much you covered this week - it appears in your Chapter-strength report.">
              <form onSubmit={addChapter} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div className="md-form-2col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <SelectField label="Subject" value={chapForm.subject || subjects[0]} onChange={(v) => setChapForm((s) => ({ ...s, subject: v }))} options={subjects} labels={Object.fromEntries(subjects.map((s) => [s, shortName(s)]))} />
                  <NumField label="Covered this week (%)" value={chapForm.coverage} onChange={(v) => setChapForm((s) => ({ ...s, coverage: v }))} placeholder="e.g. 60" full />
                </div>
                <TextField label="Chapter" value={chapForm.topic} onChange={(v) => setChapForm((s) => ({ ...s, topic: v }))} placeholder="e.g. Rotational Motion" />
                <div>
                  <span style={{ fontSize: 10.5, fontWeight: 700, color: "#6b7280" }}>Strength</span>
                  <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                    {["weak", "medium", "strong"].map((k) => {
                      const st = STRENGTHS[k]; const on = chapForm.strength === k;
                      return (
                        <button type="button" key={k} onClick={() => setChapForm((s) => ({ ...s, strength: k }))}
                          style={{ flex: 1, padding: "7px", borderRadius: 8, border: `1.5px solid ${on ? st.color : "#e5e7eb"}`, background: on ? `${st.color}12` : "#fff", color: on ? st.color : "#6b7280", fontWeight: 800, fontSize: 11, cursor: "pointer" }}>
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <button type="submit" style={{ padding: "8px 12px", borderRadius: 9, border: "none", background: "linear-gradient(135deg,#FF693D,#E0421F)", color: "#fff", fontFamily: "Sora", fontWeight: 800, fontSize: 11.5, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                  <Plus size={14} /> Add chapter
                </button>
              </form>
              <div style={{ marginTop: 10, fontSize: 10.5, color: MUTE, lineHeight: 1.45, background: "#f8fafc", border: "1px solid #eef2f7", borderRadius: 8, padding: "7px 10px" }}>
                Added chapters {chapterLog.length ? <><strong style={{ color: NAVY }}>({chapterLog.length})</strong> </> : ""}appear in your <strong style={{ color: "#E0421F" }}>Chapter-strength report</strong> - where you can review and remove them.
              </div>
            </ToolCard>


            {/* Weekly fix-list - the mentor's assigned tasks + the student's own
                tasks (both roll up into the weekly parent report). */}
            <ToolCard icon={ListChecks} color={GREEN} title="Your weekly fix-list" desc="Your mentor's tasks plus your own - all summarised in the weekly parent report.">
              {/* tasks your mentor assigned for this student */}
              {mentorTasks.length > 0 ? (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10, fontWeight: 800, color: "#E0421F", background: "#fff5f1", border: "1px solid #ffe0d4", borderRadius: 50, padding: "2px 8px", marginBottom: 6 }}>
                    <Brain size={11} /> From your mentor
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {mentorTasks.map((t, idx) => {
                      const label = typeof t === "string" ? t.trim() : String(t?.text || "").trim();
                      if (!label) return null;
                      const done = fixDoneSet.includes(label);
                      return (
                        <button key={t?.id || `${label}-${idx}`} onClick={() => toggleFix(label)}
                          style={{ display: "flex", gap: 8, alignItems: "flex-start", textAlign: "left", background: done ? "#fff5f1" : "#fff", border: `1px solid ${done ? "#fecfbf" : "#eef2f7"}`, borderRadius: 9, padding: "8px 10px", cursor: "pointer" }}>
                          <span style={{ width: 17, height: 17, borderRadius: 5, border: `1.5px solid ${done ? "#FF693D" : "#cbd5e1"}`, background: done ? "#FF693D" : "#fff", display: "grid", placeItems: "center", flexShrink: 0, marginTop: 1 }}>
                            {done && <CheckCircle2 size={12} color="#fff" />}
                          </span>
                          <span style={{ fontSize: 11.5, color: done ? "#E0421F" : "#374151", lineHeight: 1.4, textDecoration: done ? "line-through" : "none" }}>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: 10.5, color: MUTE, marginTop: 6, lineHeight: 1.45 }}>
                    Tick these off as you finish them - your mentor sees your progress live. They reset each week.
                  </div>
                </div>
              ) : (
                <div style={{ marginBottom: 12, padding: "10px 12px", background: "#fff7f3", border: "1px dashed #fecfbf", borderRadius: 9, fontSize: 11, color: "#E0421F", lineHeight: 1.45 }}>
                  <strong>No mentor tasks yet.</strong> When your mentor assigns tasks, they'll appear here as your must-do list.
                </div>
              )}

              {/* the student's own weekly tasks - add + edit + complete (no delete) */}
              <div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: MUTE, textTransform: "uppercase", letterSpacing: ".05em" }}>Your tasks</div>
                  <span style={{ fontSize: 10, fontWeight: 800, color: GREEN, background: "#dcfce7", borderRadius: 50, padding: "2px 8px" }}>{weeklyDone}/{weeklyTasks.length} done</span>
                </div>
                <form onSubmit={addWeeklyTask} style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                  <input value={wtInput} onChange={(e) => setWtInput(e.target.value)} placeholder="Add your own task - e.g. Finish Rotational Motion DPP"
                    style={{ flex: 1, minWidth: 0, padding: "8px 10px", borderRadius: 8, border: "1.5px solid #e5e7eb", fontSize: 12, color: NAVY, outline: "none", boxSizing: "border-box" }}
                    onFocus={(e) => { e.target.style.borderColor = GREEN; }} onBlur={(e) => { e.target.style.borderColor = "#e5e7eb"; }} />
                  <button type="submit" style={{ flexShrink: 0, padding: "8px 12px", borderRadius: 8, border: "none", background: `linear-gradient(135deg,${GREEN},#22c55e)`, color: "#fff", fontFamily: "Sora", fontWeight: 800, fontSize: 11.5, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Plus size={13} /> Add
                  </button>
                </form>
                {weeklyTasks.length ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {weeklyTasks.map((t) => (
                      <div key={t.id} style={{ display: "flex", gap: 8, alignItems: "center", background: t.done ? "#f0faf4" : "#fff", border: `1px solid ${t.done ? "#bbf7d0" : "#eef2f7"}`, borderRadius: 9, padding: "8px 10px" }}>
                        <button onClick={() => toggleWeeklyTask(t.id)} title={t.done ? "Mark incomplete" : "Mark complete"}
                          style={{ width: 19, height: 19, borderRadius: 5, border: `1.5px solid ${t.done ? GREEN : "#cbd5e1"}`, background: t.done ? GREEN : "#fff", display: "grid", placeItems: "center", flexShrink: 0, cursor: "pointer" }}>
                          {t.done && <CheckCircle2 size={12} color="#fff" />}
                        </button>
                        {wtEdit.id === t.id ? (
                          <>
                            <input value={wtEdit.text} autoFocus onChange={(e) => setWtEdit((s) => ({ ...s, text: e.target.value }))}
                              onKeyDown={(e) => e.key === "Enter" && saveWeeklyEdit()}
                              style={{ flex: 1, padding: "5px 8px", borderRadius: 6, border: `1.5px solid ${GREEN}`, fontSize: 11.5, color: NAVY, outline: "none", minWidth: 0 }} />
                            <button onClick={saveWeeklyEdit} style={{ background: GREEN, color: "#fff", border: "none", borderRadius: 6, padding: "5px 9px", fontSize: 11, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>Save</button>
                          </>
                        ) : (
                          <>
                            <span style={{ flex: 1, fontSize: 11.5, color: t.done ? "#15803d" : "#374151", lineHeight: 1.4, textDecoration: t.done ? "line-through" : "none" }}>{t.text}</span>
                            {!t.done && (
                              <button onClick={() => setWtEdit({ id: t.id, text: t.text })} title="Edit" style={{ width: 24, height: 24, borderRadius: 6, border: "1px solid #e5e7eb", background: "var(--page-bg)", color: "#6b7280", display: "grid", placeItems: "center", cursor: "pointer", flexShrink: 0 }}>
                                <Pencil size={11} />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 10.5, color: "#9ca3af", lineHeight: 1.45 }}>No tasks yet - add your first one above. Tasks stay for accountability and can't be deleted.</div>
                )}
              </div>
            </ToolCard>

            {/* Chapter-strength report - the live chapter list (add via the card
                above); this is exactly what goes into the weekly parent email. */}
            <ToolCard icon={BarChart3} color="#f59e0b" title="Chapter-strength report" desc="Your weak / medium / strong chapters and weekly coverage - this list is included in the weekly parent email.">
              {chapterLog.length ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {["weak", "medium", "strong"].map((k) => {
                    const st = STRENGTHS[k];
                    const items = chapterLog.filter((c) => c.strength === k);
                    return (
                      <div key={k}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                          <span style={{ width: 8, height: 8, borderRadius: "50%", background: st.color }} />
                          <span style={{ fontSize: 11, fontWeight: 800, color: st.color }}>{st.label}</span>
                          <span style={{ fontSize: 9.5, fontWeight: 800, color: st.color, background: `${st.color}14`, borderRadius: 50, padding: "1px 6px" }}>{items.length}</span>
                        </div>
                        {items.length ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {items.map((c) => (
                              <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 8, background: `${st.color}0d`, border: `1px solid ${st.color}2e`, borderRadius: 9, padding: "7px 9px" }}>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ fontSize: 11.5, fontWeight: 700, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.topic} <span style={{ color: MUTE, fontWeight: 600 }}>· {shortName(c.subject)}</span></div>
                                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                                    <div style={{ flex: 1, height: 5, borderRadius: 3, background: "#eef2f7", overflow: "hidden" }}>
                                      <div style={{ width: `${c.coverage || 0}%`, height: "100%", background: st.color, borderRadius: 3 }} />
                                    </div>
                                    <span style={{ fontSize: 10, fontWeight: 800, color: st.color, width: 30, textAlign: "right" }}>{c.coverage || 0}%</span>
                                  </div>
                                </div>
                                <button onClick={() => removeChapter(c.id)} title="Remove chapter" style={{ width: 24, height: 24, borderRadius: 6, border: "1px solid #fee2e2", background: "#fff5f5", color: "#ef4444", display: "grid", placeItems: "center", cursor: "pointer", flexShrink: 0 }}>
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            ))}
                          </div>
                        ) : <div style={{ fontSize: 10.5, color: "#9ca3af", paddingLeft: 14 }}>None yet.</div>}
                      </div>
                    );
                  })}
                </div>
              ) : <ChartHint text="Add a chapter on the left to build your strength report." />}
            </ToolCard>
          </div>
        </Section>
              </div>
            )}

            {/* ── TAB 7: DAILY & WEEKLY REPORTS ── */}
            {activeTab === "reports" && (
              <div>
                        <Section id="parent-report" kicker="Parents stay in the loop" title="Daily & Weekly Reports" tColor={GREEN}
          sub="Your previous day's complete study report is auto-emailed to your parent every morning between 10:00 AM – 10:30 AM IST, and a weekly progress booklet every Sunday. You can also send an update anytime.">

          {/* ── WEEKLY PROGRESS BOOKLET ── */}
          <ProgressBooklet
            title="Weekly Progress Booklet"
            subtitle="A clear, jargon-free summary of your child's week - effort, tests, improvement and what's next."
            studentName={user?.name || "Student"}
            studentSub={`${planExam} · CampusPoint Mentorship`}
            heroPoints={["Study hours, streak & routine", "Test scores & predicted rank", "Weak / medium / strong chapters", "Weekly task progress"]}
            heroNote="Auto-emailed to your parent every Sunday - and any time you press send. No jargon, just this week's real progress."
            rows={[
              { icon: Clock, color: ORANGE, label: "Study hours", sub: `${round1(weekHours - prevWeekHours) >= 0 ? "+" : ""}${round1(weekHours - prevWeekHours)}h vs last week`, value: `${round1(weekHours)} h` },
              { icon: Flame, color: "#ef4444", label: "Day streak", sub: `Active ${last7.filter((e) => Number(e.hours) > 0).length} of 7 days`, value: `${streak} day${streak === 1 ? "" : "s"}` },
              { icon: Target, color: "#FF693D", label: "Routine kept", sub: "Followed the plan", value: `${routinePct}%` },
              { icon: CheckCircle2, color: "#0891b2", label: "Tasks (latest day)", sub: "Done vs planned", value: tasksLabel },
              { icon: ListChecks, color: "#14b8a6", label: "Weekly tasks done", sub: `${weeklyTasks.length ? Math.round((weeklyDone / weeklyTasks.length) * 100) : 0}% complete`, value: `${weeklyDone} / ${weeklyTasks.length}` },
              { icon: LineIcon, color: "#6366f1", label: "Latest test", sub: latest ? "Most recent result" : "None logged yet", value: latest ? `${latest.scored}/${latest.total} (${pct(latest)}%)` : "-" },
              { icon: improvement != null && improvement < 0 ? TrendingDown : TrendingUp, color: improvement != null && improvement < 0 ? "#ef4444" : "#22c55e", label: "Change vs last test", sub: latest && prev ? `${prev.name} → ${latest.name}` : "Add another test", value: improvement == null ? "-" : `${improvement >= 0 ? "+" : ""}${improvement}%` },
              ...(rankEnabled && latestRankTest?.rank?.ranked ? [{
                icon: Trophy, color: "#E0421F", label: "Predicted rank",
                sub: `${latestRankTest.name} · included in report`,
                value: latestRankTest.rank.advanced
                  ? `CRL ${inr(latestRankTest.rank.crlLo ?? latestRankTest.rank.low)}–${inr(latestRankTest.rank.crlHi ?? latestRankTest.rank.high)}`
                  : `CRL ${inr(latestRankTest.rank.crl)}`,
              }] : []),
              { icon: Rocket, color: "#FF693D", label: "Backlog cleared", sub: "Chapters done", value: `${backlogDone} / ${backlog.length}` },
            ]}
            remark={insights[0]?.text || "Log your daily hours and tests through the week - this booklet fills in automatically and is emailed to your parent every Sunday."}
            remarkTitle="This week's highlight"
            footer={<SendControls color={GREEN} state={weeklyState} onSend={() => sendReport("weekly")} sendLabel="Send weekly report now"
              autoLocked autoLabel="Auto-emailed every Sunday" parentEmail={parentEmail} />}
          />
          <p style={{ fontSize: 11, color: MUTE, margin: "-6px 0 16px", textAlign: "center" }}>
            Includes your <strong style={{ color: NAVY }}>weak / medium / strong chapter list</strong> (shown below) - auto-emailed every <strong style={{ color: NAVY }}>Sunday</strong>.
          </p>

          {/* ── BACKLOG ALERT strip - auto-emails the parent when chapters fall behind ── */}
          <div style={{ background: overdueBacklog.length || studyIrregular ? "#fff7ed" : "#fff", border: `1px solid ${overdueBacklog.length || studyIrregular ? "#fdba74" : "#fde68a"}`, borderRadius: 16, padding: "18px 20px", boxShadow: "0 16px 40px -30px rgba(234,88,12,.5)", position: "relative", overflow: "hidden", marginBottom: 16 }}>
            <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: "linear-gradient(90deg,#f59e0b,#ef4444)" }} />
            <div style={{ display: "flex", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
              <span style={{ width: 38, height: 38, borderRadius: 10, background: "#ffedd5", display: "grid", placeItems: "center", flexShrink: 0 }}><AlertCircle size={18} color="#E0421F" /></span>
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ fontFamily: "Sora", fontWeight: 800, fontSize: "0.95rem", color: INK, display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                  Backlog alert to parent
                  {overdueBacklog.length > 0 && <span style={{ fontSize: 9.5, fontWeight: 800, color: "#b91c1c", background: "#fee2e2", borderRadius: 50, padding: "2px 8px" }}>{overdueBacklog.length} overdue</span>}
                </div>
                <p style={{ color: MUTE, fontSize: 11.5, lineHeight: 1.5, margin: "4px 0 12px" }}>
                  If chapters pass their <strong style={{ color: NAVY }}>target date</strong> unfinished or study turns irregular (low streak / routine), your parent is automatically emailed that the backlog isn't being cleared - so they can step in early.{" "}
                  {overdueBacklog.length || studyIrregular
                    ? <strong style={{ color: "#c2410c" }}>Currently flagged: {overdueBacklog.length ? `${overdueBacklog.length} overdue chapter${overdueBacklog.length === 1 ? "" : "s"}` : "irregular study"}.</strong>
                    : <span style={{ color: "#15803d", fontWeight: 700 }}>All on track right now - nothing to flag.</span>}
                </p>
                <SendControls color="#E0421F" state={alertState} onSend={() => sendReport("backlog")} sendLabel="Send backlog alert now"
                  auto={reportPrefs.autoBacklogAlert} onToggle={() => setReportPrefs((p) => ({ ...p, autoBacklogAlert: !p.autoBacklogAlert }))}
                  autoLabel="Auto-alert when behind" parentEmail={parentEmail} />
              </div>
            </div>
          </div>

          {/* ── DAILY PROGRESS BOOKLET ── */}
          {todayEntry ? (
            <ProgressBooklet
              title="Daily Progress Booklet"
              subtitle="Daily effort at a glance — hours, tasks, routine and tests, auto-built from the daily study log."
              studentName={user?.name || "Student"}
              studentSub={`${fmtFull(new Date())} · CampusPoint Mentorship`}
              heroPoints={["Hours studied per subject", "Tasks completed & routine", "Any test taken today", "Predicted rank (if tested)"]}
              heroNote="Previous day's complete report is auto-emailed to your parent every morning (10:00 AM – 10:30 AM IST) so they stay comfortably updated on your consistency."
              rows={[
                { icon: Clock, color: ORANGE, label: "Study hours today", sub: `${subjects.length} subjects logged`, value: `${todayEntry.hours} h` },
                { icon: CheckCircle2, color: "#14b8a6", label: "Tasks completed", sub: todayEntry.routine ? "Routine followed" : "Routine missed", value: `${todayEntry.tasksDone} / ${todayEntry.tasksTotal}` },
                { icon: Target, color: todayEntry.routine ? "#22c55e" : "#ef4444", label: "Routine kept", sub: "Planned vs done", value: todayEntry.routine ? "Followed" : "Missed" },
                ...(todayTest ? [{ icon: LineIcon, color: "#6366f1", label: "Test today", sub: todayTest.name, value: `${todayTest.scored}/${todayTest.total}` }] : []),
                ...(rankEnabled && latestRankTest?.rank?.ranked ? [{
                  icon: Trophy, color: "#E0421F", label: "Predicted rank",
                  sub: `${latestRankTest.name} · included in report`,
                  value: latestRankTest.rank.advanced
                    ? `CRL ${inr(latestRankTest.rank.crlLo ?? latestRankTest.rank.low)}–${inr(latestRankTest.rank.crlHi ?? latestRankTest.rank.high)}`
                    : `CRL ${inr(latestRankTest.rank.crl)}`,
                }] : []),
              ]}
              extra={
                <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                  {subjects.map((s) => (
                    <span key={s} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "var(--page-bg)", border: `1px solid ${subColor(s)}33`, borderRadius: 9, padding: "5px 10px", fontSize: 12, fontWeight: 700, color: NAVY }}>
                      <span style={{ width: 7, height: 7, borderRadius: "50%", background: subColor(s) }} /> {shortName(s)}: {subVal(todayEntry, s).h}h · {subVal(todayEntry, s).t}✓
                    </span>
                  ))}
                </div>
              }
              footer={<SendControls color="#0891b2" state={dailyState} onSend={() => sendReport("daily")} sendLabel="Send today's report"
                autoLocked autoLabel="Auto-emailed next morning (10:00–10:30 AM)" parentEmail={parentEmail} />}
            />
          ) : (
            <div style={{ background: "var(--page-bg)", border: "1px solid rgba(8,145,178,.22)", borderRadius: 20, padding: "22px", boxShadow: "0 18px 44px -30px rgba(26,26,46,.4)", marginBottom: 18 }}>
              <div style={{ textAlign: "center", padding: "18px 0", color: "#9ca3af", fontSize: 13 }}>
                <CalendarDays size={24} style={{ marginBottom: 6, opacity: .6 }} /><br />Nothing logged yet today — keep your dashboard updated so your parent receives a complete progress report tomorrow morning (10:00 – 10:30 AM IST).
              </div>
              <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid #f1f5f9" }}>
                <SendControls color="#0891b2" state={dailyState} onSend={() => sendReport("daily")} sendLabel="Send today's report"
                  autoLocked autoLabel="Auto-emailed next morning (10:00–10:30 AM)" parentEmail={parentEmail} />
              </div>
            </div>
          )}

        </Section>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}

/* ── building blocks ─────────────────────────────────────────────── */
function Section({ id, kicker, title, sub, tColor = ORANGE, children }) {
  return (
    <section id={id} style={{ scrollMarginTop: 80, paddingTop: 4 }}>
      <div style={{ textAlign: "center", maxWidth: 720, margin: "0 auto 14px" }}>
        <span style={{ display: "inline-block", fontSize: 9, fontWeight: 800, letterSpacing: "1.2px", textTransform: "uppercase", color: tColor, marginBottom: 4 }}>{kicker}</span>
        <h2 style={{ fontFamily: INTER, fontWeight: 700, fontSize: "clamp(1rem, 1.8vw, 1.25rem)", color: INK, margin: 0, letterSpacing: "-0.3px" }}>{title}</h2>
        {sub && <p style={{ color: MUTE, fontSize: 11, lineHeight: 1.45, marginTop: 4 }}>{sub}</p>}
      </div>
      {children}
    </section>
  );
}

/* Parent-facing "Progress Booklet" - orange hero panel + a clean stat readout.
   Used for both the weekly and daily reports (same look, different data). */
function ProgressBooklet({ title, subtitle, studentName, studentSub, rows, extra, remark, remarkTitle = "Highlight", heroPoints, heroNote, footer }) {
  const dark = "#E0421F";
  return (
    <div className="md-booklet" style={{ display: "grid", gridTemplateColumns: "minmax(0,0.92fr) minmax(0,1.08fr)", borderRadius: 18, overflow: "hidden", border: "1px solid #f0e9e0", boxShadow: "0 20px 46px -30px rgba(26,26,46,.4)", background: "var(--page-bg)", marginBottom: 16 }}>
      {/* LEFT - hero */}
      <div style={{ position: "relative", padding: "22px 22px 20px", color: "#fff", background: `linear-gradient(155deg, ${ORANGE} 0%, ${dark} 100%)`, overflow: "hidden", display: "flex", flexDirection: "column" }}>
        <div style={{ position: "absolute", inset: 0, backgroundImage: "linear-gradient(rgba(255,255,255,.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.06) 1px, transparent 1px)", backgroundSize: "26px 26px", opacity: .55, pointerEvents: "none" }} />
        <div style={{ position: "relative" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 9.5, fontWeight: 800, letterSpacing: ".08em", background: "rgba(255,255,255,.18)", border: "1px solid rgba(255,255,255,.3)", borderRadius: 50, padding: "3px 10px" }}>
            <BookOpen size={11} /> PARENT REPORT
          </span>
          <h3 style={{ fontFamily: "Sora", fontWeight: 800, fontSize: "1.25rem", lineHeight: 1.2, margin: "12px 0 8px", letterSpacing: "-.4px" }}>{title}</h3>
          <p style={{ fontSize: 11.5, lineHeight: 1.5, color: "rgba(255,255,255,.9)", margin: 0, maxWidth: 320 }}>{subtitle}</p>
          <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid rgba(255,255,255,.25)" }}>
            <div style={{ fontSize: 9.5, fontWeight: 700, color: "rgba(255,255,255,.72)", textTransform: "uppercase", letterSpacing: ".06em" }}>Student</div>
            <div style={{ fontFamily: "Sora", fontWeight: 800, fontSize: "0.95rem", marginTop: 2 }}>{studentName}</div>
            <div style={{ fontSize: 10.5, color: "rgba(255,255,255,.82)", marginTop: 2 }}>{studentSub}</div>
          </div>
        </div>
        {/* fills the lower half of the hero so it doesn't read as empty */}
        {heroPoints?.length > 0 && (
          <div style={{ position: "relative", marginTop: 16 }}>
            <div style={{ fontSize: 9.5, fontWeight: 700, color: "rgba(255,255,255,.72)", textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 8 }}>What's inside</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {heroPoints.map((p) => (
                <div key={p} style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 11, color: "rgba(255,255,255,.95)", fontWeight: 600 }}>
                  <span style={{ width: 16, height: 16, borderRadius: "50%", background: "rgba(255,255,255,.22)", display: "grid", placeItems: "center", flexShrink: 0 }}>
                    <CheckCircle2 size={10} color="#fff" />
                  </span>
                  {p}
                </div>
              ))}
            </div>
          </div>
        )}
        {heroNote && (
          <div style={{ position: "relative", marginTop: "auto", paddingTop: 14 }}>
            <p style={{ fontSize: 10.5, lineHeight: 1.5, color: "rgba(255,255,255,.82)", margin: 0 }}>{heroNote}</p>
          </div>
        )}
      </div>
      {/* RIGHT - stats */}
      <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column" }}>
        {rows.map((r, i) => {
          const Icon = r.icon;
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 11, padding: "9px 0", borderBottom: i < rows.length - 1 ? "1px solid #f1f5f9" : "none" }}>
              <span style={{ width: 32, height: 32, borderRadius: 9, background: `${r.color}14`, display: "grid", placeItems: "center", flexShrink: 0 }}>
                <Icon size={16} color={r.color} />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: "Sora", fontWeight: 700, fontSize: 12, color: INK }}>{r.label}</div>
                {r.sub && <div style={{ fontSize: 10.5, color: MUTE, marginTop: 1 }}>{r.sub}</div>}
              </div>
              <div style={{ fontFamily: "Sora", fontWeight: 800, fontSize: "0.95rem", color: r.valueColor || r.color, flexShrink: 0, whiteSpace: "nowrap" }}>{r.value}</div>
            </div>
          );
        })}
        {extra && <div style={{ marginTop: 10 }}>{extra}</div>}
        {remark && (
          <div style={{ marginTop: 12, background: "#fff7f3", border: `1px solid ${ORANGE}26`, borderRadius: 12, padding: "10px 13px" }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10.5, fontWeight: 800, color: dark, marginBottom: 4 }}>
              <Sparkles size={12} /> {remarkTitle}
            </div>
            <div style={{ fontSize: 11.5, color: "#7c2d12", lineHeight: 1.5 }}>{remark}</div>
          </div>
        )}
        {footer && <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid #f1f5f9" }}>{footer}</div>}
      </div>
    </div>
  );
}

function ChartCard({ title, hint, accent = ORANGE, children }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      style={{ background: "var(--page-bg)", border: `1px solid ${accent}28`, borderRadius: 16, padding: "16px 18px 14px", boxShadow: "0 14px 34px -24px rgba(26,26,46,.35)", position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: `linear-gradient(90deg,${accent},${GOLD})` }} />
      <h3 style={{ fontFamily: "Sora", fontWeight: 700, fontSize: "0.9rem", color: INK, margin: "0 0 2px" }}>{title}</h3>
      {hint && <p style={{ fontSize: 11, color: MUTE, margin: "0 0 10px" }}>{hint}</p>}
      {children}
    </motion.div>
  );
}

function ToolCard({ icon: Icon, color, title, desc, children }) {
  return (
    <div style={{ background: "var(--page-bg)", border: `1px solid ${color}28`, borderRadius: 16, padding: "16px 18px", boxShadow: "0 14px 34px -24px rgba(26,26,46,.35)", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 3 }}>
        <span style={{ width: 32, height: 32, borderRadius: 9, background: `${color}14`, border: `1px solid ${color}30`, display: "grid", placeItems: "center", flexShrink: 0 }}><Icon size={16} color={color} /></span>
        <h3 style={{ fontFamily: "Sora", fontWeight: 800, fontSize: "0.9rem", color: INK, margin: 0 }}>{title}</h3>
      </div>
      <p style={{ fontSize: 11, color: MUTE, margin: "3px 0 12px", lineHeight: 1.45 }}>{desc}</p>
      <div style={{ marginTop: "auto" }}>{children}</div>
    </div>
  );
}

const rankTileVar = { hidden: { opacity: 0, y: 12, scale: 0.96 }, show: { opacity: 1, y: 0, scale: 1 } };

function RankCard({ r, name }) {
  const accent = "#FF693D";
  if (!r.ranked) {
    return (
      <div style={{
        marginTop: 16,
        background: "#fff7ed",
        border: "1px solid #fed7aa",
        borderRadius: 14,
        padding: "14px 16px",
        boxShadow: "0 4px 14px rgba(234,88,12,0.06)",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <Trophy size={15} color="#c2410c" />
          <span style={{ fontFamily: SORA, fontWeight: 800, fontSize: 12.5, color: INK }}>{name} · {r.total} marks</span>
        </div>
        <div style={{ fontSize: 11, color: "#9a3412", lineHeight: 1.5 }}>
          Below the qualifying cutoff{r.cutoffNeeded ? ` (need ~${r.cutoffNeeded} aggregate marks)` : ""}. Focus on scoring minimum qualifying marks in each subject first.
        </div>
      </div>
    );
  }
  const rng = (lo, hi) => `${inr(lo)} – ${inr(hi)}`;
  return (
    <div style={{
      marginTop: 18,
      background: "linear-gradient(135deg, #0d1b3e 0%, #172554 100%)",
      borderRadius: 18,
      padding: "20px",
      color: "#ffffff",
      boxShadow: "0 20px 45px -18px rgba(13,27,62,0.5), 0 0 0 1px rgba(255,105,61,0.25)",
      position: "relative",
      overflow: "hidden",
    }}>
      {/* Background glow orb */}
      <div style={{
        position: "absolute",
        top: -30,
        right: -30,
        width: 140,
        height: 140,
        borderRadius: "50%",
        background: "radial-gradient(circle, rgba(255,105,61,0.3) 0%, transparent 70%)",
        pointerEvents: "none",
      }} />

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 14, position: "relative" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 34,
            height: 34,
            borderRadius: 10,
            background: "linear-gradient(135deg, #FF693D, #f59e0b)",
            display: "grid",
            placeItems: "center",
            boxShadow: "0 4px 12px rgba(255,105,61,0.4)",
          }}>
            <Trophy size={18} color="#ffffff" />
          </div>
          <div>
            <div style={{ fontFamily: SORA, fontWeight: 800, fontSize: 13, color: "#ffffff", letterSpacing: "-0.2px" }}>
              Predicted {r.advanced ? "JEE Advanced" : "JEE Main"} 2026 Rank
            </div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.7)", marginTop: 1 }}>
              {name} · <strong style={{ color: "#FF8A65" }}>{r.total}{r.examMax ? `/${r.examMax}` : ""} Marks</strong>
            </div>
          </div>
        </div>

        <span style={{
          fontSize: 9.5,
          fontWeight: 800,
          color: "#22c55e",
          background: "rgba(34,197,94,0.15)",
          border: "1px solid rgba(34,197,94,0.3)",
          borderRadius: 50,
          padding: "2px 8px",
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
        }}>
          <Sparkles size={10} /> Qualified
        </span>
      </div>

      {r.advanced && r.paper1 != null && (
        <div style={{ fontSize: 10.5, color: "rgba(255,255,255,0.75)", lineHeight: 1.45, marginBottom: 10 }}>
          Both papers combined · Paper 1: {r.paper1}/{ADV_PAPER_TOTAL} · Paper 2: {r.paper2}/{ADV_PAPER_TOTAL}{r.questions ? ` · ${r.questions} questions` : ""} · 6h total.
        </div>
      )}

      {/* Main KPI Stat Cards */}
      <motion.div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100px, 100%), 1fr))",
          gap: 8,
          marginBottom: 12,
          position: "relative",
        }}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, amount: 0.3 }}
        variants={{ show: { transition: { staggerChildren: 0.07 } } }}
      >
        <motion.div
          variants={rankTileVar}
          style={{
            background: "rgba(255,255,255,0.06)",
            backdropFilter: "blur(8px)",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: 10,
            padding: "10px 12px",
          }}
        >
          <div style={{ fontFamily: SORA, fontWeight: 900, fontSize: 15, color: "#FF8A65", letterSpacing: "-0.4px" }}>
            {r.advanced ? rng(r.crlLo ?? r.low, r.crlHi ?? r.high) : inr(r.crl)}
          </div>
          <div style={{ fontSize: 9.5, fontWeight: 600, color: "rgba(255,255,255,0.65)", marginTop: 2, textTransform: "uppercase", letterSpacing: "0.5px" }}>
            {r.advanced ? "CRL Range" : "All-India CRL"}
          </div>
        </motion.div>

        {!r.isGeneral && r.categoryRank && (
          <motion.div
            variants={rankTileVar}
            style={{
              background: "rgba(255,255,255,0.06)",
              backdropFilter: "blur(8px)",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 10,
              padding: "10px 12px",
            }}
          >
            <div style={{ fontFamily: SORA, fontWeight: 900, fontSize: 15, color: "#38bdf8", letterSpacing: "-0.4px" }}>
              {inr(r.categoryRank)}
            </div>
            <div style={{ fontSize: 9.5, fontWeight: 600, color: "rgba(255,255,255,0.65)", marginTop: 2, textTransform: "uppercase", letterSpacing: "0.5px" }}>
              {r.category} Rank
            </div>
          </motion.div>
        )}

        {r.percentile != null && !r.advanced && (
          <motion.div
            variants={rankTileVar}
            style={{
              background: "rgba(255,255,255,0.06)",
              backdropFilter: "blur(8px)",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 10,
              padding: "10px 12px",
            }}
          >
            <div style={{ fontFamily: SORA, fontWeight: 900, fontSize: 15, color: "#4ade80", letterSpacing: "-0.4px" }}>
              {r.percentile}
            </div>
            <div style={{ fontSize: 9.5, fontWeight: 600, color: "rgba(255,255,255,0.65)", marginTop: 2, textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Percentile
            </div>
          </motion.div>
        )}

        {!r.advanced && (
          <motion.div
            variants={rankTileVar}
            style={{
              background: "rgba(255,255,255,0.06)",
              backdropFilter: "blur(8px)",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 10,
              padding: "10px 12px",
            }}
          >
            <div style={{ fontFamily: SORA, fontWeight: 900, fontSize: 13.5, color: "#facc15", letterSpacing: "-0.4px" }}>
              {rng(r.low, r.high)}
            </div>
            <div style={{ fontSize: 9.5, fontWeight: 600, color: "rgba(255,255,255,0.65)", marginTop: 2, textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Likely Band
            </div>
          </motion.div>
        )}
      </motion.div>

      {r.advanced && r.branches?.length > 0 && (
        <div style={{ fontSize: 10.5, color: "rgba(255,255,255,0.85)", lineHeight: 1.45, background: "rgba(255,255,255,0.05)", borderRadius: 7, padding: "7px 10px", marginBottom: 6 }}>
          <strong style={{ color: "#38bdf8" }}>Possible Branches:</strong> {r.branches.join(" · ")}
        </div>
      )}

      {r.advice && (
        <div style={{ fontSize: 10.5, color: "rgba(255,255,255,0.75)", lineHeight: 1.45, marginTop: 4 }}>
          {r.advice}
        </div>
      )}

      <div style={{ fontSize: 9.5, color: "rgba(255,255,255,0.45)", marginTop: 8, borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: 6 }}>
        AI model based on 2024–2025 normalized shift data. Actual rank depends on official NTA shift difficulty.
      </div>
    </div>
  );
}

function ChartHint({ text }) {
  return <div style={{ color: "#9ca3af", fontSize: 11.5, padding: "20px 0", textAlign: "center" }}>{text}</div>;
}

function ToggleSwitch({ on, onClick, color = GREEN }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick}
      style={{ width: 36, height: 20, borderRadius: 50, border: "none", cursor: "pointer", background: on ? color : "#cbd5e1", position: "relative", transition: "background .2s", flexShrink: 0, padding: 0 }}>
      <span style={{ position: "absolute", top: 2, left: on ? 18 : 2, width: 16, height: 16, borderRadius: "50%", background: "var(--page-bg)", transition: "left .2s", boxShadow: "0 1px 3px rgba(0,0,0,.3)" }} />
    </button>
  );
}

function SendControls({ color, state, onSend, sendLabel, disabled, auto, onToggle, autoLabel, autoLocked, parentEmail }) {
  const off = state.sending || disabled;
  return (
    <div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <button onClick={onSend} disabled={off}
          style={{ padding: "8px 14px", borderRadius: 10, border: "none", background: off ? `${color}99` : color, color: "#fff", fontFamily: "Sora", fontWeight: 700, fontSize: 11.5, cursor: off ? "not-allowed" : "pointer", display: "inline-flex", alignItems: "center", gap: 6, boxShadow: off ? "none" : `0 10px 22px -10px ${color}` }}>
          {state.sending ? <><Loader2 size={14} style={{ animation: "spin .8s linear infinite" }} /> Sending…</> : <><Send size={13} /> {sendLabel}</>}
        </button>
        {autoLocked ? (
          // Auto-send is always on and can't be turned off - just show the cadence.
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "#16a34a", background: "#dcfce7", border: "1px solid #86efac", borderRadius: 50, padding: "4px 10px" }}>
            <CheckCircle2 size={12} /> {autoLabel}
          </span>
        ) : (
          <label style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 11, fontWeight: 700, color: NAVY, cursor: "pointer" }}>
            <ToggleSwitch on={auto} onClick={onToggle} color={color} /> {autoLabel}
          </label>
        )}
      </div>
      <div style={{ fontSize: 10.5, color: parentEmail ? "#94a3b8" : "#b45309", marginTop: 6 }}>
        {parentEmail
          ? <>Sends to parent: <strong style={{ color: "#64748b" }}>{parentEmail}</strong></>
          : "Add a parent email at enrolment to receive these reports."}
      </div>
      <AnimatePresence>
        {state.msg.text && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            style={{ marginTop: 10, borderRadius: 12, padding: "9px 13px", fontSize: 12.5, fontWeight: 700, background: state.msg.type === "ok" ? "#f0fdf4" : "#fff1f2", border: `1.5px solid ${state.msg.type === "ok" ? "#86efac" : "#fca5a5"}`, color: state.msg.type === "ok" ? "#166534" : "#991b1b" }}>
            {state.msg.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function DeltaPill({ d, unit = "", subtext, lowerIsBetter = false }) {
  const good = d === 0 ? null : lowerIsBetter ? d < 0 : d > 0;
  const color = d === 0 ? "#64748b" : good ? "#16a34a" : "#dc2626";
  const Icon = d === 0 ? Minus : d > 0 ? TrendingUp : TrendingDown;
  const word = d === 0 ? "no change" : `${d > 0 ? "+" : ""}${d}${unit}`;
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 5, marginTop: 8, background: `${color}12`, border: `1px solid ${color}30`, borderRadius: 50, padding: "3px 9px" }}>
      <Icon size={12} color={color} />
      <span style={{ fontSize: 10.5, fontWeight: 800, color }}>{word}</span>
      {subtext && <span style={{ fontSize: 10, color: "#94a3b8", fontWeight: 600 }}>· {subtext}</span>}
    </div>
  );
}

function SubjectDualField({ subject, hours, tasks, onHours, onTasks }) {
  const c = subColor(subject);
  const handleAddHours = (delta) => {
    const cur = Number(hours) || 0;
    const next = round1(cur + delta);
    onHours(String(next));
  };
  return (
    <div style={{
      border: `1.5px solid ${c}30`,
      borderRadius: 12,
      padding: "11px 12px",
      background: "#ffffff",
      boxShadow: "0 2px 8px rgba(0,0,0,0.02)",
      display: "flex",
      flexDirection: "column",
      gap: 8,
      transition: "all 0.15s ease",
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: c, boxShadow: `0 0 0 3px ${c}22` }} />
          <span style={{ fontFamily: INTER, fontWeight: 700, fontSize: 12, color: NAVY }}>{subject}</span>
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          {[0.5, 1, 2].map((add) => (
            <button
              key={add}
              type="button"
              onClick={() => handleAddHours(add)}
              style={{
                background: `${c}10`,
                border: `1px solid ${c}30`,
                borderRadius: 5,
                padding: "1px 5px",
                fontSize: 9.5,
                fontWeight: 700,
                color: c,
                cursor: "pointer",
              }}
              title={`Add ${add}h`}
            >
              +{add}h
            </button>
          ))}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <span style={{ fontSize: 10, fontWeight: 600, color: "#64748b" }}>Hours</span>
          <div style={{ position: "relative" }}>
            <input
              value={hours}
              onChange={(e) => onHours(e.target.value)}
              placeholder="0"
              inputMode="decimal"
              style={{
                width: "100%",
                padding: "6px 22px 6px 8px",
                borderRadius: 7,
                border: "1.5px solid #e2e8f0",
                fontSize: 12,
                fontFamily: SORA,
                fontWeight: 700,
                color: NAVY,
                outline: "none",
                boxSizing: "border-box",
                transition: "border-color 0.15s",
              }}
              onFocus={(e) => { e.target.style.borderColor = c; }}
              onBlur={(e) => { e.target.style.borderColor = "#e2e8f0"; }}
            />
            <span style={{ position: "absolute", right: 7, top: "50%", transform: "translateY(-50%)", fontSize: 10, color: "#94a3b8", fontWeight: 600, pointerEvents: "none" }}>h</span>
          </div>
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <span style={{ fontSize: 10, fontWeight: 600, color: "#64748b" }}>Tasks ✓</span>
          <div>
            <input
              value={tasks}
              onChange={(e) => onTasks(e.target.value)}
              placeholder="0"
              inputMode="numeric"
              style={{
                width: "100%",
                padding: "6px 8px",
                borderRadius: 7,
                border: "1.5px solid #e2e8f0",
                fontSize: 12,
                fontFamily: SORA,
                fontWeight: 700,
                color: NAVY,
                outline: "none",
                boxSizing: "border-box",
                transition: "border-color 0.15s",
              }}
              onFocus={(e) => { e.target.style.borderColor = c; }}
              onBlur={(e) => { e.target.style.borderColor = "#e2e8f0"; }}
            />
          </div>
        </label>
      </div>
    </div>
  );
}

function NumField({ label, value, onChange, placeholder, full, unit, icon: Icon, badge }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 3, flex: full ? "none" : "1 1 100px", minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontSize: 10.5, fontWeight: 600, color: "#475569" }}>{label}</span>
        {badge && <span style={{ fontSize: 9.5, fontWeight: 700, color: "#94a3b8" }}>{badge}</span>}
      </div>
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        {Icon && (
          <span style={{ position: "absolute", left: 9, color: "#94a3b8", pointerEvents: "none" }}>
            <Icon size={13} />
          </span>
        )}
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          inputMode="decimal"
          style={{
            width: "100%",
            padding: Icon ? "7px 10px 7px 28px" : unit ? "7px 26px 7px 10px" : "7px 10px",
            borderRadius: 8,
            border: "1.5px solid #e2e8f0",
            fontSize: 12,
            fontFamily: SORA,
            fontWeight: 700,
            color: NAVY,
            outline: "none",
            boxSizing: "border-box",
            background: "#ffffff",
            transition: "all 0.15s ease",
          }}
          onFocus={(e) => {
            e.target.style.borderColor = ORANGE;
            e.target.style.boxShadow = "0 0 0 3px rgba(255,105,61,0.12)";
          }}
          onBlur={(e) => {
            e.target.style.borderColor = "#e2e8f0";
            e.target.style.boxShadow = "none";
          }}
        />
        {unit && (
          <span style={{ position: "absolute", right: 9, fontSize: 10, color: "#94a3b8", fontWeight: 600, pointerEvents: "none" }}>
            {unit}
          </span>
        )}
      </div>
    </label>
  );
}

function TextField({ label, value, onChange, placeholder, icon: Icon }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
      <span style={{ fontSize: 10.5, fontWeight: 600, color: "#475569" }}>{label}</span>
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        {Icon && (
          <span style={{ position: "absolute", left: 9, color: "#94a3b8", pointerEvents: "none" }}>
            <Icon size={13} />
          </span>
        )}
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          style={{
            width: "100%",
            padding: Icon ? "7px 10px 7px 28px" : "7px 10px",
            borderRadius: 8,
            border: "1.5px solid #e2e8f0",
            fontSize: 12,
            color: NAVY,
            outline: "none",
            boxSizing: "border-box",
            background: "#ffffff",
            transition: "all 0.15s ease",
          }}
          onFocus={(e) => {
            e.target.style.borderColor = ORANGE;
            e.target.style.boxShadow = "0 0 0 3px rgba(255,105,61,0.12)";
          }}
          onBlur={(e) => {
            e.target.style.borderColor = "#e2e8f0";
            e.target.style.boxShadow = "none";
          }}
        />
      </div>
    </label>
  );
}

function SelectField({ label, value, onChange, options, labels, placeholders, icon: Icon }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
      <span style={{ fontSize: 10.5, fontWeight: 600, color: "#475569" }}>{label}</span>
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        {Icon && (
          <span style={{ position: "absolute", left: 9, color: "#94a3b8", pointerEvents: "none" }}>
            <Icon size={13} />
          </span>
        )}
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{
            width: "100%",
            padding: Icon ? "7px 26px 7px 28px" : "7px 26px 7px 10px",
            borderRadius: 8,
            border: "1.5px solid #e2e8f0",
            fontSize: 12,
            fontWeight: 600,
            color: NAVY,
            outline: "none",
            boxSizing: "border-box",
            background: "#ffffff",
            cursor: "pointer",
            appearance: "none",
            WebkitAppearance: "none",
            transition: "all 0.15s ease",
          }}
          onFocus={(e) => {
            e.target.style.borderColor = ORANGE;
            e.target.style.boxShadow = "0 0 0 3px rgba(255,105,61,0.12)";
          }}
          onBlur={(e) => {
            e.target.style.borderColor = "#e2e8f0";
            e.target.style.boxShadow = "none";
          }}
        >
          {options.map((o) => (
            <option key={o} value={o}>{(placeholders && placeholders[o]) || (labels && labels[o]) || o}</option>
          ))}
        </select>
        <span style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", pointerEvents: "none", color: "#94a3b8", fontSize: 10 }}>
          ▼
        </span>
      </div>
    </label>
  );
}

function DateField({ label, value, onChange }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
      <span style={{ fontSize: 10.5, fontWeight: 700, color: "#6b7280" }}>{label}</span>
      <input type="date" value={value} onChange={(e) => onChange(e.target.value)}
        style={{ width: "100%", padding: "7px 10px", borderRadius: 8, border: "1.5px solid #e5e7eb", fontSize: 12, color: NAVY, outline: "none", boxSizing: "border-box" }}
        onFocus={(e) => { e.target.style.borderColor = ORANGE; }} onBlur={(e) => { e.target.style.borderColor = "#e5e7eb"; }} />
    </label>
  );
}
