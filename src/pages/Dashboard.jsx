import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, ShieldCheck, X, Pencil, LogOut, ShieldOff, Bot, User, Bookmark, Layers, Trophy, GraduationCap, ArrowRightLeft, Map, Building, Users, Lock } from "lucide-react";
import { useAuth } from "../auth/AuthContext.jsx";
import { apiMyEnrollments, apiUpdateProfile } from "../auth/api.js";
import PlanExpiredModal from "../components/PlanExpiredModal.jsx";
import { canonicalPlanKey, daysSinceEnrollment, displayPlanName, purchasePathForPlan, subscribePlanAccessEvents } from "../utils/planAccess.js";

/* ── Palette ──────────────────────────────────────────────────────── */
const DISPLAY = '"Space Grotesk", "Sora", sans-serif';
const INTER = '"Inter", sans-serif';

/* Last-known plans, so the dashboard can paint before the API answers. */
const PLANS_CACHE = "cp:plans";

function readCachedPlans() {
  try {
    const raw = localStorage.getItem(PLANS_CACHE);
    if (!raw) return null;
    const { email, plans } = JSON.parse(raw);
    const me = JSON.parse(localStorage.getItem("edureach:user") || "null")?.email;
    if (!me || email !== me) return null;   // different account - ignore it
    return Array.isArray(plans) ? plans : null;
  } catch { return null; }
}

function writeCachedPlans(plans) {
  try {
    const me = JSON.parse(localStorage.getItem("edureach:user") || "null")?.email;
    if (!me) return;
    localStorage.setItem(PLANS_CACHE, JSON.stringify({ email: me, plans }));
  } catch { /* private mode / quota - the cache is optional */ }
}

const isMentorshipPlan = (key) => String(key || "").startsWith("mentor-");
const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "-";

/* ── A labelled input used inside the Edit-info modal ─────────────── */
function LabeledInput({ label, value, onChange, type = "text", placeholder, inputMode, disabled }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-soft)" }}>{label}</span>
      <input type={type} value={value} onChange={onChange} placeholder={placeholder} inputMode={inputMode} disabled={disabled}
        className="pressed"
        style={{ width: "100%", padding: "14px 16px", borderRadius: 14, border: "none", fontSize: 14, color: "var(--text)", outline: "none", boxSizing: "border-box", background: "transparent", fontFamily: INTER, fontWeight: 600 }}
      />
    </label>
  );
}

/* ── Edit profile modal - name / email / phone ───────────────────── */
function EditInfoModal({ user, token, onClose, onSaved }) {
  const [f, setF] = useState({
    name: user?.name || "",
    email: user?.email || "",
    phone: user?.phone || "",
    coaching: user?.coaching || "",
    homeState: user?.homeState || "",
    studentClass: user?.studentClass || "",
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => { setF((s) => ({ ...s, [k]: e.target.value })); setErr(""); };

  async function save() {
    setErr("");
    if (!f.name.trim()) return setErr("Name cannot be empty");
    setBusy(true);
    try {
      const { user: updated } = await apiUpdateProfile(token, {
        name: f.name.trim(),
        coaching: f.coaching.trim(),
        homeState: f.homeState.trim(),
        studentClass: f.studentClass,
      });
      onSaved(updated);
      onClose();
    } catch (e) {
      setErr(e.message || "Could not save. Please try again.");
    } finally { setBusy(false); }
  }

  return createPortal(
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .18 }}
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
      style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, width: "100vw", height: "100vh", height: "100dvh", zIndex: 999999, background: "rgba(15, 23, 42, 0.65)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, boxSizing: "border-box" }}>
      <motion.div className="raised" initial={{ opacity: 0, scale: .94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: .95 }}
        transition={{ type: "spring", stiffness: 360, damping: 28 }} onMouseDown={(e) => e.stopPropagation()}
        style={{ width: "min(560px,100%)", maxHeight: "calc(100vh - 40px)", overflowY: "auto", background: "var(--base)", borderRadius: 32, padding: "30px", boxSizing: "border-box" }}>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24 }}>
          <div>
            <h3 style={{ fontFamily: INTER, fontWeight: 700, fontSize: "1.25rem", color: "var(--text)", margin: 0 }}>Edit your information</h3>
            <div style={{ fontSize: 13, color: "var(--text-soft)", marginTop: 4 }}>Used across your dashboard and at checkout.</div>
          </div>
          <button onClick={onClose} disabled={busy} className="raised-sm"
            style={{ width: 40, height: 40, borderRadius: "50%", border: "none", background: "var(--base)", color: "var(--text)", cursor: busy ? "not-allowed" : "pointer", display: "grid", placeItems: "center" }}>
            <X size={18} />
          </button>
        </div>

        {err && (
          <div style={{ color: "#d32f2f", padding: "12px", borderRadius: 12, fontSize: 13.5, marginBottom: 16, fontWeight: 600, textAlign: "center" }}>{err}</div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <LabeledInput label="Full name" value={f.name} onChange={set("name")} placeholder="Your name" />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16 }}>
            <div style={{ opacity: 0.7 }}>
              <LabeledInput label="Email" type="email" value={f.email} onChange={set("email")} placeholder="you@email.com" disabled={true} />
            </div>
            <div style={{ opacity: 0.7 }}>
              <LabeledInput label="Mobile number" type="tel" inputMode="numeric" value={f.phone} onChange={set("phone")} placeholder="10-digit mobile" disabled={true} />
            </div>
          </div>
          <p style={{ fontSize: 11, color: "var(--text-soft)", margin: "-8px 0 0 0" }}>
            Email and mobile number are primary identities and cannot be changed here. Please contact support to update them.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16 }}>
            <LabeledInput label="Coaching" value={f.coaching} onChange={set("coaching")} placeholder="Your coaching" />
            <LabeledInput label="Home state" value={f.homeState} onChange={set("homeState")} placeholder="Home state" />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-soft)" }}>Class</span>
              <select className="pressed" value={f.studentClass} onChange={set("studentClass")} style={{ width: "100%", padding: "14px 16px", borderRadius: 14, border: "none", fontSize: 14, color: "var(--text)", outline: "none", boxSizing: "border-box", background: "transparent", fontFamily: INTER, fontWeight: 600 }}>
                <option value="" disabled>Select class…</option>
                <option value="11">11</option>
                <option value="12">12</option>
                <option value="12+">12+</option>
              </select>
          </div>
        </div>

        <div style={{ display: "flex", gap: 12, marginTop: 32 }}>
          <button onClick={onClose} disabled={busy} className="raised-sm" style={{ flex: 1, padding: "14px 0", borderRadius: 16, border: "none", background: "var(--base)", color: "var(--text)", fontWeight: 700, fontFamily: INTER, cursor: busy ? "not-allowed" : "pointer" }}>Cancel</button>
          <button onClick={save} disabled={busy} className="raised-sm"
            style={{ flex: 1.5, padding: "14px 0", borderRadius: 16, border: "none", background: "#FF5A36", color: "#fff", fontWeight: 700, fontFamily: INTER, cursor: busy ? "wait" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
            {busy ? <Loader2 size={18} className="dash-spin" /> : "Save changes"}
          </button>
        </div>
      </motion.div>
    </motion.div>,
    document.body
  );
}

/* ── Scroll-reveal wrapper ── */
function Reveal({ children, delay = 0, style }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.5, ease: [0.4, 0, 0.2, 1], delay }}
      style={style}
    >
      {children}
    </motion.div>
  );
}

/* ── One field inside "Your details" ── */
function DetailField({ label, value }) {
  return (
    <div className="pressed" style={{ padding: "14px", borderRadius: 16, display: "flex", flexDirection: "column", gap: 4, background: "var(--base)", minWidth: 0, overflow: "hidden", boxSizing: "border-box" }}>
      <div style={{ fontSize: 10, color: "var(--text-soft)", fontWeight: 700, letterSpacing: "1px", textTransform: "uppercase", fontFamily: INTER }}>{label}</div>
      <div style={{ fontFamily: INTER, fontWeight: 600, fontSize: 14, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", opacity: 0.9 }}>{value}</div>
    </div>
  );
}

export default function Dashboard() {
  const { user, token, isLoggedIn, logout, openLogin, logoutEverywhere, updateUser } = useAuth();
  const navigate = useNavigate();
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [allBusy, setAllBusy] = useState(false);
  const [allMsg, setAllMsg] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [revokedModal, setRevokedModal] = useState(null);

  async function signOutEverywhere() {
    setAllBusy(true); setAllMsg("");
    try {
      await logoutEverywhere();
      setAllMsg("Signed out on all other devices. This one is still signed in.");
    } catch {
      setAllMsg("Couldn't sign out other devices. Please try again.");
    } finally { setAllBusy(false); }
  }

  useEffect(() => {
    const prev = document.title;
    document.title = "My Dashboard · Campus Point";
    return () => { document.title = prev; };
  }, []);

  const refreshPlans = useCallback(async () => {
    if (!token) return;
    try {
      const d = await apiMyEnrollments(token);
      const fresh = d.enrollments || [];
      setPlans(fresh);
      writeCachedPlans(fresh);
    } catch {
      // Keep existing list on transient blip
    }
  }, [token]);

  useEffect(() => {
    if (!token) { setLoading(false); return; }
    let alive = true;

    const cached = readCachedPlans();
    if (cached) { setPlans(cached); setLoading(false); }

    const syncPlans = () => {
      apiMyEnrollments(token)
        .then((d) => {
          if (!alive) return;
          const fresh = d.enrollments || [];
          setPlans(fresh);
          writeCachedPlans(fresh);
        })
        .catch(() => { if (alive && !cached) setPlans([]); })
        .finally(() => { if (alive) setLoading(false); });
    };

    syncPlans();

    const unsub = subscribePlanAccessEvents({
      token,
      pollMs: 15000,
      onEvent: () => {
        if (alive) syncPlans();
      },
    });

    return () => {
      alive = false;
      unsub();
    };
  }, [token]);

  // Collapse older superseded revoked rows when a newer active enrollment exists for the same batch
  const visiblePlans = useMemo(() => {
    const activeCanonicals = new Set(
      plans.filter((p) => p.accessStatus !== "revoked").map((p) => canonicalPlanKey(p.plan))
    );
    return plans.filter(
      (p) => p.accessStatus !== "revoked" || !activeCanonicals.has(canonicalPlanKey(p.plan))
    );
  }, [plans]);

  if (!isLoggedIn) {
    return (
      <section className="neo-auth" style={{ minHeight: "70vh", display: "grid", placeItems: "center", padding: "120px 16px 60px", background: "var(--base)" }}>
        <div className="raised" style={{ textAlign: "center", maxWidth: 380, padding: 40, borderRadius: 32, background: "var(--base)" }}>
          <div style={{ width: 64, height: 64, borderRadius: 20, background: "rgba(255,105,61,0.1)", display: "grid", placeItems: "center", margin: "0 auto 24px", boxShadow: "0 4px 12px rgba(255,105,61,0.15)" }}>
            <ShieldCheck size={30} color="#ff693d" />
          </div>
          <h2 style={{ fontFamily: DISPLAY, fontWeight: 800, color: "var(--text)", fontSize: "1.6rem", margin: "0 0 12px" }}>Please log in</h2>
          <p style={{ color: "var(--text-soft)", marginBottom: 24, fontSize: 14 }}>Log in to view your dashboard, profile and enrolled programs.</p>
          <button onClick={openLogin} className="raised-sm" style={{ background: "#FF5A36", color: "#fff", border: "none", padding: "14px 28px", borderRadius: 16, fontWeight: 700, cursor: "pointer", fontFamily: INTER }}>
            Log in
          </button>
        </div>
      </section>
    );
  }

  const firstName = (user?.name || "").trim().split(" ")[0] || "Student";
  const rawClass = String(user?.studentClass || "").trim();
  const classPhrase = rawClass === "12+" ? "dropper" : rawClass ? `Class ${rawClass}` : "JEE";
  const statePhrase = (user?.homeState || "").trim() || "your";
  const suggestion = `${firstName}, based on your class of ${classPhrase} and ${statePhrase} home state, here are 5 colleges worth targeting...`;

  const hexToRgba = (hex, alpha) => {
    if (hex.startsWith("var")) return `rgba(244,123,32,${alpha})`; // #FF5A36 approx
    if (hex.startsWith("#")) {
      const [r, g, b] = hex.length === 4 
        ? hex.slice(1).split("").map(x => parseInt(x+x, 16))
        : hex.match(/\w\w/g).map(x => parseInt(x, 16));
      return `rgba(${r},${g},${b},${alpha})`;
    }
    return `rgba(0,0,0,${alpha})`;
  };

  const QUICK = [
    { label: "Rank predictor",        to: "/jee-main#rank",        icon: Trophy,          color: "#ff693d" },
    { label: "College predictor",     to: "/jee-advanced#college", icon: GraduationCap,   color: "#6366f1" },
    { label: "Compare colleges",      to: "/compare",              icon: ArrowRightLeft,  color: "#0ea5e9" },
    { label: "Counselling planner",   to: "/planner",              icon: Map,             color: "#10b981" },
    { label: "Explore colleges",      to: "/colleges",             icon: Building,        color: "#f43f5e" },
    { label: "Community",             to: "/community",            icon: Users,           color: "#8b5cf6" },
  ];

  return (
    <section className="neo-auth" style={{ "--base": "#ffffff", "--shadow-dark": "#d1d9e6", "--shadow-light": "#ffffff", background: "var(--base)", padding: "120px 14px 60px", minHeight: "100vh", overflowX: "hidden", width: "100%", boxSizing: "border-box" }}>
      <div style={{ maxWidth: 1100, width: "100%", margin: "0 auto", display: "flex", flexDirection: "column", gap: 20, minWidth: 0, boxSizing: "border-box" }}>

        {/* ── Header ─────────────────────────────────────────────── */}
        <Reveal>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 8, padding: "0 4px" }}>
            <h1 style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: "clamp(1.4rem, 4vw, 2.2rem)", color: "var(--text)", margin: 0, letterSpacing: "-0.5px", wordBreak: "break-word" }}>
              Welcome back, <span style={{ color: "#FF5A36" }}>{firstName}</span>
            </h1>
            <button onClick={() => setConfirmLogout(true)} className="raised-sm" aria-label="Log out"
              style={{ padding: "10px 20px", borderRadius: 20, border: "none", background: "var(--base)", color: "var(--text)", fontFamily: INTER, fontWeight: 600, fontSize: 13, cursor: "pointer" }}
            >
              Logout
            </button>
          </div>
        </Reveal>

        {/* ── Row 1 ──────────────────────────────────────────────── */}
        <div className="dash-2col">
          {/* Parichay AI */}
          <Reveal delay={0.1} style={{ display: "flex", minWidth: 0, width: "100%" }}>
            <div className="raised dash-card">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={{ width: 44, height: 44, borderRadius: 14, background: "rgba(99,102,241,0.1)", display: "grid", placeItems: "center", boxShadow: "0 4px 12px rgba(99,102,241,0.15)" }}>
                    <Bot size={20} color="#6366f1" />
                  </div>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontFamily: INTER, fontWeight: 700, fontSize: 16, color: "var(--text)" }}>Parichay AI</span>
                      <span className="raised-sm" style={{ fontSize: 9, fontWeight: 800, color: "#FF5A36", background: "#fff", padding: "4px 8px", borderRadius: 6 }}>BETA</span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-soft)", marginTop: 2, fontWeight: 500 }}>Your personal counselling assistant</div>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--text-soft)", fontWeight: 600 }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#10B981" }} /> Online
                </div>
              </div>

              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1px", color: "var(--text-faint)", textTransform: "uppercase", margin: "10px 0 12px" }}>SUGGESTED FOR YOU</div>
              <div className="pressed" style={{ borderRadius: 16, padding: "16px", fontSize: 13.5, color: "var(--text)", fontWeight: 500, lineHeight: 1.6, background: "var(--base)", wordBreak: "break-word" }}>
                {firstName}, based on your class of <span style={{ color: "#FF5A36" }}>{classPhrase}</span> and <span style={{ color: "#FF5A36" }}>{statePhrase}</span> home state, here are 5 colleges worth targeting...
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, margin: "20px 0" }}>
                <button className="raised-sm" onClick={() => navigate("/ai")} style={{ padding: "8px 14px", borderRadius: 20, border: "none", background: "var(--base)", color: "var(--text-soft)", fontSize: 12, fontWeight: 600, cursor: "pointer", maxWidth: "100%", textAlign: "left", lineHeight: 1.35, whiteSpace: "normal" }}>Colleges for class {classPhrase}?</button>
                <button className="raised-sm" onClick={() => navigate("/ai")} style={{ padding: "8px 14px", borderRadius: 20, border: "none", background: "var(--base)", color: "var(--text-soft)", fontSize: 12, fontWeight: 600, cursor: "pointer", maxWidth: "100%", textAlign: "left", lineHeight: 1.35, whiteSpace: "normal" }}>JEE Advanced strategy</button>
                <button className="raised-sm" onClick={() => navigate("/ai")} style={{ padding: "8px 14px", borderRadius: 20, border: "none", background: "var(--base)", color: "var(--text-soft)", fontSize: 12, fontWeight: 600, cursor: "pointer", maxWidth: "100%", textAlign: "left", lineHeight: 1.35, whiteSpace: "normal" }}>Compare NITs vs IIITs</button>
                <button className="raised-sm" onClick={() => navigate("/ai")} style={{ padding: "8px 14px", borderRadius: 20, border: "none", background: "var(--base)", color: "var(--text-soft)", fontSize: 12, fontWeight: 600, cursor: "pointer", maxWidth: "100%", textAlign: "left", lineHeight: 1.35, whiteSpace: "normal" }}>{statePhrase} state quota</button>
              </div>

              <div className="pressed" onClick={() => navigate("/ai")} style={{ marginTop: "auto", display: "flex", alignItems: "center", gap: 10, width: "100%", maxWidth: "100%", boxSizing: "border-box", padding: "8px 8px 8px 16px", borderRadius: 30, background: "var(--base)", cursor: "text", minWidth: 0 }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: "var(--text-faint)", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Ask Parichay AI anything about colleges, ranks, counselling...</span>
                <span style={{ width: 42, height: 42, borderRadius: "50%", background: "#FF5A36", display: "grid", placeItems: "center", flexShrink: 0, boxShadow: "0 4px 10px rgba(244,123,32,0.3)", color: "#fff", fontSize: 11, fontWeight: 700, fontFamily: INTER, textAlign: "center", lineHeight: 1.1 }}>Ask<br/>Ai</span>
              </div>
            </div>
          </Reveal>

          {/* Your details */}
          <Reveal delay={0.2} style={{ display: "flex", minWidth: 0, width: "100%" }}>
            <div className="raised dash-card">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={{ width: 44, height: 44, borderRadius: 14, background: "rgba(14,165,233,0.1)", display: "grid", placeItems: "center", boxShadow: "0 4px 12px rgba(14,165,233,0.15)" }}>
                    <User size={20} color="#0ea5e9" />
                  </div>
                  <span style={{ fontFamily: INTER, fontWeight: 700, fontSize: 16, color: "var(--text)" }}>Your details</span>
                </div>
                <button onClick={() => setEditOpen(true)} style={{ background: "transparent", border: "none", color: "#FF5A36", fontFamily: INTER, fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
                  Edit
                </button>
              </div>
              
              <div className="dash-details-grid">
                <DetailField label="Name" value={user?.name || "Student"} />
                <DetailField label="Coaching" value={user?.coaching || "-"} />
                <DetailField label="Email" value={user?.email || "-"} />
                <DetailField label="State" value={user?.homeState || "-"} />
                <DetailField label="Phone" value={user?.phone || "-"} />
                <DetailField label="Class" value={user?.studentClass || "-"} />
                <div style={{ gridColumn: "1 / -1" }}>
                  <DetailField label="Member Since" value={fmtDate(user?.createdAt)} />
                </div>
              </div>
            </div>
          </Reveal>
        </div>

        {/* ── Row 2 ──────────────────────────────────────────────── */}
        <div className="dash-2col" style={{ alignItems: "stretch" }}>
          {/* My plans */}
          <Reveal delay={0.15} style={{ display: "flex", minWidth: 0, width: "100%" }}>
            <div className="raised dash-card">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={{ width: 44, height: 44, borderRadius: 14, background: "rgba(255,105,61,0.1)", display: "grid", placeItems: "center", boxShadow: "0 4px 12px rgba(255,105,61,0.15)" }}>
                    <Bookmark size={20} color="#ff693d" />
                  </div>
                  <span style={{ fontFamily: INTER, fontWeight: 700, fontSize: 16, color: "var(--text)" }}>My plans</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  {!loading && visiblePlans.length > 0 && (
                    <span style={{ fontSize: 12, color: "var(--text-soft)", fontWeight: 500 }}>
                      {visiblePlans.filter((p) => p.accessStatus !== "revoked").length} active
                    </span>
                  )}
                </div>
              </div>

              {loading ? (
                <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-soft)", padding: "22px 0", justifyContent: "center", fontSize: 13 }}>
                  <Loader2 size={16} className="dash-spin" /> Loading your plans...
                </div>
              ) : visiblePlans.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  {visiblePlans.map((p) => {
                    const isRevoked = p.accessStatus === "revoked";
                    const labelText = displayPlanName(p.plan, p.planLabel);
                    const days = p.daysSinceEnrollment ?? daysSinceEnrollment(p.createdAt);
                    const handleOpenPlan = () => {
                      if (isRevoked) {
                        setRevokedModal({
                          plan: p.plan,
                          planLabel: labelText,
                          enrollment: p,
                        });
                        return;
                      }
                      if (isMentorshipPlan(p.plan)) {
                        navigate(`/mentorship-dashboard?plan=${encodeURIComponent(p.plan)}`);
                      } else {
                        navigate(p.purchasePath || purchasePathForPlan(p.plan));
                      }
                    };
                    return (
                      <div
                        key={p._id}
                        className="raised-sm"
                        onClick={handleOpenPlan}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 16,
                          padding: "16px 20px",
                          borderRadius: 16,
                          background: isRevoked ? "#fff8f8" : "var(--base)",
                          border: isRevoked ? "1px solid #fecdd3" : "none",
                          flexWrap: "wrap",
                          cursor: "pointer",
                        }}
                      >
                        <div
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: 14,
                            background: isRevoked ? "rgba(225,29,72,0.1)" : "rgba(16,185,129,0.1)",
                            flexShrink: 0,
                            display: "grid",
                            placeItems: "center",
                            boxShadow: isRevoked ? "0 4px 12px rgba(225,29,72,0.14)" : "0 4px 12px rgba(16,185,129,0.15)",
                          }}
                        >
                          {isRevoked ? <Lock size={18} color="#e11d48" /> : <Layers size={18} color="#10b981" />}
                        </div>
                        <div style={{ flex: 1, minWidth: 150 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                            <span style={{ fontFamily: INTER, fontWeight: 700, fontSize: 14, color: "var(--text)" }}>
                              {labelText}
                            </span>
                            <span
                              className="raised-sm"
                              style={{
                                fontSize: 9.5,
                                fontWeight: 800,
                                padding: "4px 8px",
                                borderRadius: 6,
                                color: isRevoked ? "#be123c" : "#10B981",
                                background: isRevoked ? "#ffe4e6" : "#fff",
                              }}
                            >
                              {isRevoked ? "REVOKED" : "ACTIVE"}
                            </span>
                          </div>
                          <div style={{ fontSize: 11.5, color: "var(--text-soft)", marginTop: 4, fontWeight: 500 }}>
                            Enrolled {fmtDate(p.createdAt)} ({days} {days === 1 ? "day" : "days"} ago)
                            {p.razorpayPaymentId ? ` · ${p.razorpayPaymentId}` : ""}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenPlan();
                          }}
                          className="raised-sm"
                          style={{
                            padding: "8px 20px",
                            borderRadius: 12,
                            border: "none",
                            background: isRevoked ? "#e11d48" : "#FF5A36",
                            color: "#fff",
                            fontFamily: INTER,
                            fontWeight: 600,
                            fontSize: 12,
                            cursor: "pointer",
                            flexShrink: 0,
                          }}
                        >
                          {isRevoked ? "Expired · Details" : "Open"}
                        </button>
                      </div>
                    );
                  })}
                  
                  <button onClick={() => navigate("/mentorship")} style={{ background: "transparent", border: "none", color: "#FF5A36", fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: INTER, padding: "16px 0 0", width: "100%", textAlign: "center", display: "block" }}>
                    Explore all plans
                  </button>
                </div>
              ) : (
                <div style={{ textAlign: "center", padding: "40px 12px" }}>
                  <div style={{ fontSize: 14, color: "var(--text-soft)", marginBottom: 20, fontWeight: 500 }}>You haven't enrolled in any plan yet.</div>
                  <button onClick={() => navigate("/mentorship")} className="raised-sm"
                    style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "14px 24px", borderRadius: 16, border: "none", background: "#FF5A36", color: "#fff", fontFamily: INTER, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
                    Explore mentorship plans
                  </button>
                </div>
              )}
            </div>
          </Reveal>

          {/* Quick links */}
          <Reveal delay={0.25} style={{ display: "flex", minWidth: 0, width: "100%" }}>
            <div className="raised dash-card">
              <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 24 }}>
                <div style={{ width: 44, height: 44, borderRadius: 14, background: "rgba(139,92,246,0.1)", display: "grid", placeItems: "center", boxShadow: "0 4px 12px rgba(139,92,246,0.15)" }}>
                  <Layers size={20} color="#8b5cf6" />
                </div>
                <span style={{ fontFamily: INTER, fontWeight: 700, fontSize: 16, color: "var(--text)" }}>Quick links</span>
              </div>
              <div className="dash-quick">
                {QUICK.map(({ label, to, icon: Icon, color }) => (
                  <button key={label} onClick={() => navigate(to)} className="raised-sm"
                    style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: "20px 10px", borderRadius: 16, border: "none", background: "var(--base)", cursor: "pointer", transition: "transform .15s" }}
                    onMouseEnter={(e) => { e.currentTarget.style.transform = "scale(0.98)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.transform = "none"; }}>
                    <div style={{ width: 42, height: 42, borderRadius: 12, background: hexToRgba(color, 0.1), display: "grid", placeItems: "center", boxShadow: `0 4px 12px ${hexToRgba(color, 0.15)}` }}>
                      <Icon size={18} color={color} />
                    </div>
                    <span style={{ fontFamily: INTER, fontWeight: 600, fontSize: 12, color: "var(--text)" }}>{label}</span>
                  </button>
                ))}
              </div>
            </div>
          </Reveal>
        </div>

        {/* footer line */}
        <div style={{ textAlign: "center", fontSize: 12, color: "var(--text-soft)", marginTop: 24, fontWeight: 500 }}>
          Campus Point · Built for JEE aspirants who play the long game.
        </div>
      </div>

      {/* Edit info modal */}
      {editOpen && (
        <EditInfoModal user={user} token={token} onClose={() => setEditOpen(false)} onSaved={(u) => updateUser?.(u)} />
      )}

      {/* Revoked Plan Expired Modal */}
      {revokedModal && (
        <PlanExpiredModal
          open={Boolean(revokedModal)}
          plan={revokedModal.plan}
          planLabel={revokedModal.planLabel}
          enrollment={revokedModal.enrollment}
          onReactivated={refreshPlans}
          onClose={() => setRevokedModal(null)}
        />
      )}

      {/* Logout confirmation */}
      {confirmLogout && typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          <motion.div
            key="logout-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setConfirmLogout(false)}
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              width: "100vw",
              height: "100vh",
              height: "100dvh",
              zIndex: 999999,
              background: "rgba(15, 23, 42, 0.65)",
              backdropFilter: "blur(6px)",
              WebkitBackdropFilter: "blur(6px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
              boxSizing: "border-box",
            }}
          >
            <motion.div
              key="logout-modal-card"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{ type: "spring", stiffness: 420, damping: 30 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "min(380px, 94vw)",
                background: "#ffffff",
                borderRadius: 22,
                padding: "24px 22px 20px",
                textAlign: "center",
                boxShadow: "0 25px 60px -15px rgba(15, 23, 42, 0.35)",
                border: "1px solid #e2e8f0",
                boxSizing: "border-box",
              }}
            >
              <div
                style={{
                  width: 50,
                  height: 50,
                  borderRadius: 16,
                  background: "rgba(255,105,61,0.12)",
                  margin: "0 auto 12px",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                <LogOut size={24} color="#ff693d" />
              </div>
              <h3 style={{ fontFamily: INTER, fontWeight: 800, fontSize: "1.25rem", color: "#0f172a", margin: "0 0 6px" }}>
                Log out?
              </h3>
              <p style={{ fontSize: "13.5px", color: "#64748b", margin: "0 0 18px", lineHeight: 1.5, fontWeight: 500 }}>
                Are you sure you want to log out of your account?
              </p>
              <div style={{ display: "flex", gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setConfirmLogout(false)}
                  style={{
                    flex: 1,
                    padding: "11px 0",
                    borderRadius: 12,
                    border: "1.5px solid #cbd5e1",
                    background: "#f8fafc",
                    color: "#334155",
                    fontWeight: 700,
                    fontSize: "13.5px",
                    cursor: "pointer",
                    fontFamily: INTER,
                  }}
                >
                  No
                </button>
                <button
                  type="button"
                  onClick={() => { logout(); setConfirmLogout(false); navigate("/"); }}
                  style={{
                    flex: 1,
                    padding: "11px 0",
                    borderRadius: 12,
                    border: "none",
                    background: "#FF5A36",
                    color: "#fff",
                    fontWeight: 700,
                    fontSize: "13.5px",
                    cursor: "pointer",
                    boxShadow: "0 4px 14px rgba(255,90,54,0.3)",
                    fontFamily: INTER,
                  }}
                >
                  Yes, log out
                </button>
              </div>

              <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid #f1f5f9" }}>
                <button
                  type="button"
                  onClick={signOutEverywhere}
                  disabled={allBusy}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#dc2626",
                    fontWeight: 600,
                    fontSize: 12,
                    cursor: allBusy ? "wait" : "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontFamily: INTER,
                    padding: "4px 8px",
                  }}
                >
                  <ShieldOff size={14} /> {allBusy ? "Signing out everywhere..." : "Sign out on all devices"}
                </button>
                {allMsg && (
                  <p style={{ fontSize: "11px", color: "#059669", margin: "6px 0 0", lineHeight: 1.4, fontWeight: 600 }}>
                    {allMsg}
                  </p>
                )}
              </div>
            </motion.div>
          </motion.div>
        </AnimatePresence>,
        document.body
      )}

      <style>{`
        @keyframes dashspin{to{transform:rotate(360deg)}}
        .dash-spin{display:inline-block;animation:dashspin .8s linear infinite;vertical-align:middle;}
        .dash-2col{display:grid;grid-template-columns:1fr 1fr;gap:24px;align-items:stretch;width:100%;min-width:0;}
        .dash-2col>*{min-width:0;max-width:100%;}
        .dash-card{flex:1;padding:28px;border-radius:24px;background:var(--base);display:flex;flex-direction:column;min-width:0;max-width:100%;box-sizing:border-box;overflow:hidden;}
        .dash-details-grid{display:grid;grid-template-columns:repeat(2, 1fr);gap:14px;min-width:0;}
        .dash-quick{display:grid;grid-template-columns:repeat(2, 1fr);gap:16px;min-width:0;}
        .dash-quick>*{min-width:0;max-width:100%;}
        @media (max-width:860px){
          .dash-2col{grid-template-columns:1fr; gap:16px;}
        }
        @media (max-width:600px){
          .dash-card{padding:20px 16px !important;border-radius:20px;}
        }
        @media (max-width:480px){
          .dash-details-grid{grid-template-columns:1fr;gap:10px;}
        }
        @media (max-width:360px){
          .dash-quick{grid-template-columns:1fr;}
        }
      `}</style>
    </section>
  );
}
