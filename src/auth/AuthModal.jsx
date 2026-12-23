import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X, Mail, ArrowLeft, AlertCircle, CheckCircle2,
  Loader2, Eye, EyeOff, ChevronDown, Shield, Check,
} from "lucide-react";
import { useAuth } from "./AuthContext.jsx";
import { apiForgot, apiReset, apiSendOtp, apiVerifyOtp, apiVerifyResetOtp, API_BASE } from "./api.js";

/* ── constants ──────────────────────────────────────────────── */
const OR = "#FF693D";
const CTA_ORANGE = "#FF693D";

// Email is only accepted when it ends with "@gmail.com" or with ".in"
const isEmail = (v) => {
  const s = String(v || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return false;
  return s.endsWith("@gmail.com") || s.endsWith(".in");
};
const isPhone = (v) => /^\d{10}$/.test(v);
const EMAIL_ERR = "Use a @gmail.com or .in email address";

/* Indian states & union territories - for the State dropdown */
const INDIAN_STATES = [
  "Andhra Pradesh","Arunachal Pradesh","Assam","Bihar","Chhattisgarh","Goa","Gujarat",
  "Haryana","Himachal Pradesh","Jharkhand","Karnataka","Kerala","Madhya Pradesh",
  "Maharashtra","Manipur","Meghalaya","Mizoram","Nagaland","Odisha","Punjab","Rajasthan",
  "Sikkim","Tamil Nadu","Telangana","Tripura","Uttar Pradesh","Uttarakhand","West Bengal",
  "Andaman & Nicobar","Chandigarh","Dadra & Nagar Haveli and Daman & Diu","Delhi",
  "Jammu & Kashmir","Ladakh","Lakshadweep","Puducherry",
];

const CLASS_OPTIONS = [
  { value: "11", label: "Class 11" },
  { value: "12", label: "Class 12" },
  { value: "12+", label: "12th pass / dropper" },
];

const SHOWCASE_FEATURES = [
  "Personal 1-on-1 IITian mentorship",
  "Weekly 1-on-1 guidance meetings",
  "24×7 WhatsApp & website support",
  "Backlog clearing sprints & roadmaps",
  "Daily & weekly reports for parents",
  "Mentor rank-push strategies & motivation",
];

/* ── client-side validation ─────────────────────────────────── */
function validate(mode, f) {
  const e = {};
  if (mode === "login") {
    if (!f.email.trim())         e.email    = "Email is required";
    else if (!isEmail(f.email))  e.email    = EMAIL_ERR;
    if (!f.password)             e.password = "Password is required";
  }
  if (mode === "signup") {
    if (!f.name.trim())              e.name         = "Full name is required";
    if (!f.email.trim())             e.email        = "Email is required";
    else if (!isEmail(f.email))      e.email        = EMAIL_ERR;
    if (!f.phone)                    e.phone        = "Phone number is required";
    else if (!isPhone(f.phone))      e.phone        = "Enter a valid 10-digit number";
    if (!f.coaching.trim())          e.coaching     = "Coaching institute is required";
    if (!f.homeState.trim())         e.homeState    = "State is required";
    if (!f.studentClass)             e.studentClass = "Class is required";
    if (!f.password)                 e.password     = "Password is required";
    else if (f.password.length < 6)  e.password     = "Minimum 6 characters";
    if (!f.agreedTerms)              e.agreedTerms  = "Please accept Terms and Privacy Policy";
  }
  if (mode === "otpEmail") {
    if (!f.email.trim())         e.email = "Email is required";
    else if (!isEmail(f.email))  e.email = EMAIL_ERR;
  }
  if (mode === "forgot") {
    if (!f.email.trim())         e.email = "Email is required";
    else if (!isEmail(f.email))  e.email = EMAIL_ERR;
  }
  if (mode === "resetOtp") {
    if (!f.resetOtp.trim())      e.resetOtp = "Please enter the 6-digit code from your email";
    else if (f.resetOtp.length !== 6) e.resetOtp = "Code must be exactly 6 digits";
  }
  if (mode === "resetVerify") {
    if (!f.verificationToken.trim()) e.verificationToken = "Please enter the verification token";
  }
  if (mode === "resetPassword") {
    if (!f.password)             e.password = "New password is required";
    else if (f.password.length < 8) e.password = "Minimum 8 characters";
    if (!f.confirmPassword)      e.confirmPassword = "Please confirm your password";
    else if (f.password !== f.confirmPassword) e.confirmPassword = "Passwords do not match";
  }
  return e;
}

/* ── password strength helper ───────────────────────────────── */
function getPasswordStrength(pw) {
  if (!pw) return { score: 0, pct: 0, color: "#E5E7EB", label: "" };
  let score = 1;
  if (pw.length >= 6) score = 2;
  if (pw.length >= 8 && (/[A-Z]/.test(pw) || /\d/.test(pw))) score = 3;
  if (pw.length >= 10 && /[A-Z]/.test(pw) && /\d/.test(pw)) score = 4;

  const map = {
    1: { pct: 25, color: "#DC2626", label: "Weak password" },
    2: { pct: 50, color: "#D97706", label: "Fair password" },
    3: { pct: 75, color: "#65A30D", label: "Good password" },
    4: { pct: 100, color: "#15803D", label: "Strong password" },
  };
  return { score, ...map[score] };
}

/* ══════════════════════════════════════════════════
   CLEAN FLAT FIELD (no glow, crisp border)
══════════════════════════════════════════════════ */
function Field({ error, label, fullWidth, ...props }) {
  const [showPw, setShowPw] = useState(false);
  const isPass = props.type === "password";
  const type = isPass ? (showPw ? "text" : "password") : (props.type || "text");

  return (
    <div className={`cp-auth-field-wrap${fullWidth ? " full-w" : ""}`}>
      {label && <label className="cp-auth-label">{label}</label>}
      <div className={`cp-auth-input-box${error ? " error" : ""}`}>
        <input
          {...props}
          type={type}
          className={isPass ? "has-eye" : undefined}
        />
        {isPass && (
          <button
            type="button"
            className="cp-auth-eye"
            onClick={() => setShowPw((v) => !v)}
            aria-label={showPw ? "Hide password" : "Show password"}
          >
            {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
      </div>
      <AnimatePresence>
        {error && (
          <motion.div
            key="err"
            initial={{ opacity: 0, height: 0, y: -3 }}
            animate={{ opacity: 1, height: "auto", y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.14 }}
            style={{ display: "flex", alignItems: "center", gap: 4, paddingTop: 4 }}
          >
            <AlertCircle size={11} color="#DC2626" />
            <span style={{ fontSize: 11.5, color: "#DC2626", fontWeight: 500 }}>{error}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ══════════════════════════════════════════════════
   CLEAN BOUNDED SELECT FIELD (no native OS overflow)
══════════════════════════════════════════════════ */
function SelectField({ error, label, options, placeholder, value, fullWidth, onChange }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef(null);
  const searchRef = useRef(null);

  const normalized = options.map((opt) =>
    typeof opt === "string" ? { value: opt, label: opt } : opt
  );
  const activeOpt = normalized.find((o) => o.value === value);
  const showSearch = normalized.length > 10;
  const filtered = query.trim()
    ? normalized.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()))
    : normalized;

  useEffect(() => {
    if (!open) return;
    setQuery("");
    if (showSearch) setTimeout(() => searchRef.current?.focus(), 20);
    const onDocDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, showSearch]);

  const pick = (optVal) => {
    onChange?.({ target: { value: optVal } });
    setOpen(false);
  };

  return (
    <div ref={wrapRef} className={`cp-auth-field-wrap${fullWidth ? " full-w" : ""}`}>
      {label && <label className="cp-auth-label">{label}</label>}
      <div className={`cp-auth-input-box cp-auth-select-wrap${error ? " error" : ""}`}>
        <button
          type="button"
          className={`cp-auth-select-btn${open ? " open" : ""}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          style={{ color: activeOpt ? "var(--cp-text)" : "#94A3B8" }}
        >
          <span className="cp-auth-select-btn-text">
            {activeOpt ? activeOpt.label : (placeholder || "Select…")}
          </span>
        </button>
        <ChevronDown
          size={16}
          style={{
            position: "absolute",
            right: 11,
            top: "50%",
            transform: open ? "translateY(-50%) rotate(180deg)" : "translateY(-50%)",
            transition: "transform .15s ease",
            pointerEvents: "none",
            color: open ? "#FF693D" : "#64748B",
          }}
        />
        {open && (
          <div className="cp-auth-select-menu" role="listbox" aria-label={label || placeholder}>
            {showSearch && (
              <div className="cp-auth-select-search">
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search state…"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && filtered.length > 0) {
                      e.preventDefault();
                      pick(filtered[0].value);
                    }
                  }}
                />
              </div>
            )}
            <div className="cp-auth-select-list">
              {filtered.length === 0 ? (
                <div style={{ padding: "10px", fontSize: 12.5, color: "#94A3B8", textAlign: "center" }}>
                  No match found
                </div>
              ) : (
                filtered.map((opt) => {
                  const isSel = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSel}
                      data-value={opt.value}
                      className={`cp-auth-select-item${isSel ? " selected" : ""}`}
                      onClick={() => pick(opt.value)}
                    >
                      <span>{opt.label}</span>
                      {isSel && <Check size={14} color="#FF5A36" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
      <AnimatePresence>
        {error && (
          <motion.div
            key="err"
            initial={{ opacity: 0, height: 0, y: -3 }}
            animate={{ opacity: 1, height: "auto", y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.14 }}
            style={{ display: "flex", alignItems: "center", gap: 4, paddingTop: 4 }}
          >
            <AlertCircle size={11} color="#DC2626" />
            <span style={{ fontSize: 11.5, color: "#DC2626", fontWeight: 500 }}>{error}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ════════════════════════
   ACTION BUTTON (flat CTA, zero glow)
════════════════════════ */
function ActionBtn({ busy, disabled, label, busyLabel, onClick, shake, type }) {
  return (
    <motion.button
      type={type || (onClick ? "button" : "submit")}
      animate={shake ? { x: [0, -8, 8, -6, 6, -3, 3, 0] } : {}}
      transition={{ duration: 0.36, type: "tween" }}
      onClick={onClick}
      disabled={busy || disabled}
      className="cp-auth-submit"
    >
      {busy ? <Loader2 size={16} style={{ animation: "spin .75s linear infinite" }} /> : null}
      {busy ? busyLabel || "Please wait…" : label}
    </motion.button>
  );
}

/* ════════════════════════
   STATUS BANNER (flat)
════════════════════════ */
function Banner({ type, text }) {
  if (!text) return null;
  const ok = type === "ok";
  const Icon = ok ? CheckCircle2 : AlertCircle;
  return (
    <motion.div
      initial={{ opacity: 0, y: -5 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      style={{
        display: "flex",
        gap: 9,
        alignItems: "flex-start",
        background: ok ? "#F0FDF4" : "#FEF2F2",
        border: `1px solid ${ok ? "#86EFAC" : "#FCA5A5"}`,
        borderRadius: 9,
        padding: "10px 12px",
        marginTop: 14,
        color: ok ? "#166534" : "#991B1B",
      }}
    >
      <Icon size={16} style={{ flexShrink: 0, marginTop: 1 }} color={ok ? "#16A34A" : "#DC2626"} />
      <span style={{ fontSize: 12.5, lineHeight: 1.5, fontWeight: 600 }}>{text}</span>
    </motion.div>
  );
}

/* ════════════════════════
   DIVIDER
════════════════════════ */
function Divider() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "14px 0" }}>
      <div style={{ flex: 1, height: 1, background: "#E2E8F0" }} />
      <span style={{ fontSize: 11, fontWeight: 600, color: "#94A3B8", letterSpacing: ".06em" }}>OR</span>
      <div style={{ flex: 1, height: 1, background: "#E2E8F0" }} />
    </div>
  );
}

/* ════════════════════════════════════════════════════════════
   LEFT SHOWCASE PANEL — Editorial card (no glow)
════════════════════════════════════════════════════════════ */
function ShowcasePanel() {
  return (
    <div className="cp-auth-showcase">
      <div>
        <h1 className="cp-auth-hero-title">
          JEE MADE
          <span>SIMPLE</span>
        </h1>
        <ul className="cp-auth-bullets">
          {SHOWCASE_FEATURES.map((item) => (
            <li key={item}>
              <span className="cp-auth-bullet-sq" aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="cp-auth-pill-badge">JEE AT ONE PLACE</div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════
   STEP INDICATOR for password reset flow (flat, no glow)
════════════════════════════════════════════════════════════ */
function ResetStepIndicator({ currentStep }) {
  const steps = [
    { num: 1, label: "Enter OTP" },
    { num: 2, label: "Verify Token" },
    { num: 3, label: "New Password" },
  ];
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 18 }}>
      {steps.map((s, i) => {
        const isActive = s.num === currentStep;
        const isDone = s.num < currentStep;
        return (
          <div key={s.num} style={{ display: "flex", alignItems: "center" }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
              <div
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: "50%",
                  background: isDone ? "#16A34A" : isActive ? CTA_ORANGE : "#E2E8F0",
                  display: "grid",
                  placeItems: "center",
                  color: isDone || isActive ? "#FFFFFF" : "#64748B",
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {isDone ? <Check size={14} /> : s.num}
              </div>
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 600,
                  color: isDone ? "#16A34A" : isActive ? CTA_ORANGE : "#64748B",
                  whiteSpace: "nowrap",
                }}
              >
                {s.label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <div
                style={{
                  width: 30,
                  height: 2,
                  borderRadius: 1,
                  background: isDone ? "#16A34A" : "#E2E8F0",
                  margin: "0 6px 18px",
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

const INITIAL_FORM = {
  name: "",
  email: "",
  phone: "",
  password: "",
  confirmPassword: "",
  code: "",
  token: "",
  coaching: "",
  homeState: "",
  studentClass: "",
  remember: false,
  agreedTerms: true,
  resetOtp: "",
  verificationToken: "",
  serverVerificationToken: "",
};

/* ════════════════════════════════════════════════════════════
   MAIN MODAL
════════════════════════════════════════════════════════════ */
export default function AuthModal() {
  const { loginOpen, closeLogin, login, signup, saveSession, loginMode } = useAuth();
  const mandatory = false;

  const [mode, setMode] = useState("login");
  const [f, setF] = useState(INITIAL_FORM);
  const [fe, setFe] = useState({});
  const [banner, setBanner] = useState({ type: "", text: "" });
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const [slowNet, setSlowNet] = useState(false);
  const [notReg, setNotReg] = useState(false);
  const prevOpen = useRef(false);
  const navTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (navTimerRef.current) clearTimeout(navTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!loginOpen) return;
    // Wake Render backend immediately when modal opens while user types
    fetch(`${API_BASE}/health`, { method: "GET", keepalive: true }).catch(() => {});
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [loginOpen]);

  useEffect(() => {
    if (loginOpen && !prevOpen.current) {
      setMode(loginMode || "login");
      if (loginMode === "resetOtp") {
        const urlParams = new URLSearchParams(window.location.search);
        const t = urlParams.get("reset");
        if (t) {
          setF((s) => ({ ...s, resetOtp: t }));
          window.history.replaceState(null, "", window.location.pathname);
        }
      }
    }
    prevOpen.current = loginOpen;
  }, [loginOpen, loginMode]);

  useEffect(() => {
    if (!loginOpen || mandatory) return;
    const onKey = (e) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!loginOpen) return null;

  const set = (k, v) => {
    setF((s) => ({ ...s, [k]: v }));
    if (fe[k]) setFe((s) => ({ ...s, [k]: "" }));
    if (banner.text && /too many/i.test(banner.text)) {
      setBanner({ type: "", text: "" });
      try { sessionStorage.removeItem("cp:authLoginLock"); } catch {}
    }
  };

  const clearNavTimer = () => {
    if (navTimerRef.current) {
      clearTimeout(navTimerRef.current);
      navTimerRef.current = null;
    }
  };

  const go = (m, keepBanner = false) => {
    clearNavTimer();
    if (!keepBanner) setBanner({ type: "", text: "" });
    setFe({});
    setSlowNet(false);
    setNotReg(false);
    try { sessionStorage.removeItem("cp:authLoginLock"); } catch {}
    setMode(m);
  };

  const close = () => {
    clearNavTimer();
    setMode("login");
    setF(INITIAL_FORM);
    setBanner({ type: "", text: "" });
    setFe({});
    setBusy(false);
    setSlowNet(false);
    setNotReg(false);
    closeLogin();
  };

  const run = (fn, vMode) => async () => {
    if (vMode) {
      const errs = validate(vMode, f);
      if (Object.keys(errs).length) {
        setFe(errs);
        setBanner({ type: "err", text: "Please fix the highlighted fields." });
        setShake(true);
        setTimeout(() => setShake(false), 450);
        return;
      }
    }
    const lockUntil = Number(sessionStorage.getItem("cp:authLoginLock") || 0);
    if (lockUntil > Date.now()) {
      const remSec = Math.ceil((lockUntil - Date.now()) / 1000);
      setBanner({ type: "err", text: `Too many requests. Please wait ${remSec}s and try again.` });
      setShake(true);
      setTimeout(() => setShake(false), 450);
      return;
    }

    setFe({});
    setBanner({ type: "", text: "" });
    setBusy(true);
    setSlowNet(false);
    const st = setTimeout(() => setSlowNet(true), 1500);
    try {
      await fn();
      try {
        sessionStorage.removeItem("cp:authLoginFails");
        sessionStorage.removeItem("cp:authLoginLock");
      } catch {}
    } catch (e) {
      const msg = e.message || "";
      const is429 = e.status === 429 || /too many/i.test(msg);
      let friendly;
      if (is429) {
        friendly = "Too many requests. Please wait a moment and try again.";
        try { sessionStorage.setItem("cp:authLoginLock", String(Date.now() + 15000)); } catch {}
      } else {
        let fails = 0;
        try {
          fails = Number(sessionStorage.getItem("cp:authLoginFails") || 0) + 1;
          sessionStorage.setItem("cp:authLoginFails", String(fails));
        } catch {}
        if (fails >= 5) {
          try { sessionStorage.setItem("cp:authLoginLock", String(Date.now() + 15000)); } catch {}
          friendly = "Too many requests. Please wait a moment and try again.";
        } else {
          friendly = msg.includes("timed out") || msg.includes("AbortError")
            ? "Server is taking too long. It may be waking up - try again in a few seconds."
            : msg.includes("fetch") || msg.includes("Failed") || msg.includes("network")
              ? "No connection. Check your internet and try again."
              : msg || "Something went wrong.";
        }
      }
      setBanner({ type: "err", text: friendly });
      setShake(true);
      setTimeout(() => setShake(false), 450);
    } finally {
      clearTimeout(st);
      setBusy(false);
      setSlowNet(false);
    }
  };

  const doLogin = run(async () => {
    await login(f.email.trim(), f.password);
    close();
  }, "login");

  const doSignup = run(async () => {
    await signup({
      name: f.name.trim(),
      email: f.email.trim(),
      phone: f.phone,
      coaching: f.coaching.trim(),
      homeState: f.homeState.trim(),
      password: f.password,
      studentClass: f.studentClass,
    });
    close();
  }, "signup");

  const doSendOtp = run(async () => {
    setNotReg(false);
    try {
      const r = await apiSendOtp({ email: f.email.trim(), name: f.name.trim() });
      go("otpCode");
      setBanner({ type: "ok", text: r.devCode ? `Dev OTP: ${r.devCode}` : "Code sent! Check your inbox and spam folder." });
    } catch (e) {
      if (e?.data?.notRegistered || /not registered/i.test(e?.message || "")) setNotReg(true);
      throw e;
    }
  }, "otpEmail");

  const doVerify = run(async () => {
    try {
      const r = await apiVerifyOtp({ email: f.email.trim(), code: f.code });
      saveSession(r);
      close();
    } catch (e) {
      if (e?.data?.notRegistered || /not registered/i.test(e?.message || "")) setNotReg(true);
      throw e;
    }
  });

  const doForgot = run(async () => {
    const r = await apiForgot({ email: f.email.trim() });
    if (r.ok && r.exists) {
      setBanner({ type: "ok", text: r.message || "A reset link has been sent to your email." });
      if (r.devOtp) set("resetOtp", r.devOtp);
      clearNavTimer();
      navTimerRef.current = setTimeout(() => go("resetOtp", true), 400);
    }
  }, "forgot");

  const doVerifyResetOtp = run(async () => {
    const r = await apiVerifyResetOtp({ otp: f.resetOtp.trim() });
    if (r.ok) {
      setBanner({ type: "ok", text: r.message || "OTP verified! Check your email for the verification token." });
      if (r.devToken) set("verificationToken", r.devToken);
      clearNavTimer();
      navTimerRef.current = setTimeout(() => go("resetVerify", true), 400);
    }
  }, "resetOtp");

  const doVerifyToken = run(async () => {
    go("resetPassword");
    setF((s) => ({ ...s, verificationToken: f.verificationToken }));
  }, "resetVerify");

  const doResetPassword = run(async () => {
    const r = await apiReset({
      verificationToken: f.verificationToken.trim(),
      password: f.password,
    });
    saveSession(r);
    close();
  }, "resetPassword");

  const busyLabel = slowNet ? "Server starting up - please wait…"
    : mode === "login"         ? "Logging in…"
    : mode === "signup"        ? "Creating account…"
    : mode === "otpEmail"      ? "Sending code…"
    : mode === "otpCode"       ? "Verifying…"
    : mode === "forgot"        ? "Sending link…"
    : mode === "resetOtp"      ? "Verifying OTP…"
    : mode === "resetVerify"   ? "Checking…"
    : "Saving…";

  const isPrimaryAuth = mode === "login" || mode === "signup";
  const resetStep = mode === "resetOtp" ? 1 : mode === "resetVerify" ? 2 : mode === "resetPassword" ? 3 : 0;
  const pwStrength = getPasswordStrength(f.password);

  return (
    <AnimatePresence>
      <motion.div
        key="cp-auth-backdrop"
        className="cp-auth-backdrop cp-auth"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={() => { if (!mandatory) close(); }}
      >
        {/* Top brand bar matching CampusPoint navbar & Hero */}
        <header className="cp-auth-topbar" onClick={(e) => e.stopPropagation()}>
          <div className="cp-auth-topbar-inner">
            <div className="cp-auth-brand">
              <span className="cp-auth-brand-mark" aria-hidden="true">CP</span>
              <span>Campus <b>Point</b></span>
            </div>
            <div className="cp-auth-topbar-right">
              <span className="cp-auth-tag">Built by IITians</span>
              {!mandatory && (
                <button
                  type="button"
                  className="cp-auth-close"
                  onClick={close}
                  aria-label="Close"
                  title="Close"
                >
                  <X size={16} />
                </button>
              )}
            </div>
          </div>
        </header>

        <div className="cp-auth-stage">
          <motion.div
            key="cp-auth-card"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className={`cp-auth-wrap${!isPrimaryAuth ? " compact" : ""}`}
          >
            <div className={`cp-auth-grid${!isPrimaryAuth ? " single" : ""}`}>
              {isPrimaryAuth && <ShowcasePanel />}

              <div className="cp-auth-card">
                {isPrimaryAuth && (
                  <div className="cp-auth-tabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "login"}
                      className={mode === "login" ? "active" : ""}
                      onClick={() => go("login")}
                    >
                      Log in
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "signup"}
                      className={mode === "signup" ? "active" : ""}
                      onClick={() => go("signup")}
                    >
                      Sign up
                    </button>
                  </div>
                )}

                {!isPrimaryAuth && (
                  <button
                    type="button"
                    className="cp-auth-back"
                    onClick={() => go(mode === "otpCode" ? "otpEmail" : "login")}
                  >
                    <ArrowLeft size={14} />
                    Back to {mode === "otpCode" ? "email" : "login"}
                  </button>
                )}

                <AnimatePresence mode="wait">
                  <motion.div
                    key={mode}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                  >
                    {/* LOGIN */}
                    {mode === "login" && (
                      <form noValidate onSubmit={(e) => { e.preventDefault(); doLogin(); }}>
                        <h2 className="cp-auth-title">Welcome back</h2>
                        <p className="cp-auth-sub">Log in to continue your JEE mentorship & college search.</p>

                        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                          <Field
                            label="Email"
                            type="email"
                            placeholder="you@example.com"
                            value={f.email}
                            error={fe.email}
                            onChange={(e) => set("email", e.target.value)}
                            autoComplete="email"
                          />
                          <Field
                            label="Password"
                            type="password"
                            placeholder="Enter your password"
                            value={f.password}
                            error={fe.password}
                            onChange={(e) => set("password", e.target.value)}
                            autoComplete="current-password"
                          />
                        </div>

                        <div className="cp-auth-row">
                          <label className="cp-auth-check">
                            <input
                              type="checkbox"
                              checked={f.remember}
                              onChange={(e) => set("remember", e.target.checked)}
                            />
                            Remember me
                          </label>
                          <button type="button" className="cp-auth-link-btn" onClick={() => go("forgot")}>
                            Forgot password?
                          </button>
                        </div>

                        <ActionBtn type="submit" busy={busy} label="Log in" busyLabel={busyLabel} shake={shake} />

                        <Divider />

                        <button
                          type="button"
                          className="cp-auth-secondary-btn"
                          onClick={() => go("otpEmail")}
                        >
                          <Mail size={15} />
                          Login with Email OTP
                        </button>

                        <p className="cp-auth-switch">
                          New to CampusPoint?{" "}
                          <button type="button" onClick={() => go("signup")}>Create an account</button>
                        </p>
                      </form>
                    )}

                    {/* SIGNUP */}
                    {mode === "signup" && (
                      <form noValidate onSubmit={(e) => { e.preventDefault(); doSignup(); }}>
                        <h2 className="cp-auth-title" style={{ marginBottom: 16 }}>Create your account</h2>

                        <div className="cp-auth-fields-grid">
                          <Field
                            fullWidth
                            label="Full name"
                            placeholder="Your name"
                            value={f.name}
                            error={fe.name}
                            onChange={(e) => set("name", e.target.value)}
                            autoComplete="name"
                          />
                          <Field
                            label="Phone number"
                            type="tel"
                            inputMode="numeric"
                            maxLength={10}
                            placeholder="98765 43210"
                            value={f.phone}
                            error={fe.phone}
                            onChange={(e) => set("phone", e.target.value.replace(/\D/g, ""))}
                            autoComplete="tel"
                          />
                          <Field
                            label="Coaching institute"
                            placeholder="No coaching"
                            value={f.coaching}
                            error={fe.coaching}
                            onChange={(e) => set("coaching", e.target.value)}
                          />
                          <SelectField
                            label="State"
                            placeholder="Select state"
                            value={f.homeState}
                            options={INDIAN_STATES}
                            error={fe.homeState}
                            onChange={(e) => set("homeState", e.target.value)}
                          />
                          <SelectField
                            label="Class"
                            placeholder="Select class"
                            value={f.studentClass}
                            options={CLASS_OPTIONS}
                            error={fe.studentClass}
                            onChange={(e) => set("studentClass", e.target.value)}
                          />
                          <Field
                            fullWidth
                            label="Email"
                            type="email"
                            placeholder="you@example.com"
                            value={f.email}
                            error={fe.email}
                            onChange={(e) => set("email", e.target.value)}
                            autoComplete="email"
                          />
                          <Field
                            fullWidth
                            label="Password"
                            type="password"
                            placeholder="••••••••••••"
                            value={f.password}
                            error={fe.password}
                            onChange={(e) => set("password", e.target.value)}
                            autoComplete="new-password"
                          />
                        </div>

                        {f.password.length > 0 && (
                          <div style={{ marginTop: 10 }}>
                            <div style={{ width: "100%", height: 3, borderRadius: 2, background: "#E5E7EB", overflow: "hidden" }}>
                              <div
                                style={{
                                  width: `${pwStrength.pct}%`,
                                  height: "100%",
                                  background: pwStrength.color,
                                  transition: "width .2s ease, background-color .2s ease",
                                }}
                              />
                            </div>
                            <span style={{ display: "block", fontSize: 11.5, color: pwStrength.color, fontWeight: 500, marginTop: 4 }}>
                              {pwStrength.label}
                            </span>
                          </div>
                        )}

                        <div style={{ margin: "14px 0 16px" }}>
                          <label className="cp-auth-check" style={{ fontSize: 12.5 }}>
                            <input
                              type="checkbox"
                              checked={f.agreedTerms}
                              onChange={(e) => set("agreedTerms", e.target.checked)}
                            />
                            <span>
                              I agree to the{" "}
                              <a href="/terms" target="_blank" rel="noopener noreferrer">Terms</a>
                              {" "}and{" "}
                              <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>
                            </span>
                          </label>
                          {fe.agreedTerms && (
                            <span style={{ display: "block", fontSize: 11.5, color: "#DC2626", fontWeight: 500, marginTop: 4 }}>
                              {fe.agreedTerms}
                            </span>
                          )}
                        </div>

                        <ActionBtn type="submit" busy={busy} label="Create account" busyLabel={busyLabel} shake={shake} />

                        <p className="cp-auth-switch">
                          Already have an account?{" "}
                          <button type="button" onClick={() => go("login")}>Log in</button>
                        </p>
                      </form>
                    )}

                    {/* OTP EMAIL */}
                    {mode === "otpEmail" && (
                      <form noValidate onSubmit={(e) => { e.preventDefault(); doSendOtp(); }}>
                        <h2 className="cp-auth-title">Email Verification</h2>
                        <p className="cp-auth-sub">Enter your email to receive a one-time login code.</p>

                        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 16 }}>
                          <Field
                            label="Name (optional)"
                            placeholder="Your name"
                            value={f.name}
                            onChange={(e) => set("name", e.target.value)}
                          />
                          <Field
                            label="Email"
                            type="email"
                            placeholder="you@example.com"
                            value={f.email}
                            error={fe.email}
                            onChange={(e) => {
                              set("email", e.target.value);
                              if (notReg) setNotReg(false);
                            }}
                            autoComplete="email"
                          />
                        </div>

                        <ActionBtn type="submit" busy={busy} label="Send OTP" busyLabel={busyLabel} shake={shake} />

                        {notReg && (
                          <p className="cp-auth-switch" style={{ marginTop: 12 }}>
                            Don&apos;t have an account?{" "}
                            <button type="button" onClick={() => go("signup")}>Create one now</button>
                          </p>
                        )}
                      </form>
                    )}

                    {/* OTP CODE */}
                    {mode === "otpCode" && (
                      <form noValidate onSubmit={(e) => { e.preventDefault(); if (f.code.length === 6 && !busy) doVerify(); }}>
                        <h2 className="cp-auth-title">Enter Code</h2>
                        <p className="cp-auth-sub">6-digit code sent to {f.email || "your email"}</p>

                        <div style={{ marginBottom: 18 }}>
                          <input
                            className={`cp-auth-otp-input${f.code.length === 6 ? " ready" : ""}`}
                            inputMode="numeric"
                            maxLength={6}
                            placeholder="------"
                            value={f.code}
                            onChange={(e) => set("code", e.target.value.replace(/\D/g, ""))}
                            autoFocus
                          />
                        </div>

                        <ActionBtn
                          type="submit"
                          busy={busy}
                          disabled={f.code.length < 6}
                          label="Verify & continue"
                          busyLabel={busyLabel}
                          shake={shake}
                        />
                        <p className="cp-auth-switch">
                          Didn&apos;t receive it?{" "}
                          <button type="button" onClick={doSendOtp} disabled={busy}>Resend code</button>
                        </p>
                      </form>
                    )}

                    {/* FORGOT PASSWORD */}
                    {mode === "forgot" && (
                      <form noValidate onSubmit={(e) => { e.preventDefault(); doForgot(); }}>
                        <h2 className="cp-auth-title">Reset Password</h2>
                        <p className="cp-auth-sub">Enter your registered email address.</p>

                        <div style={{ marginBottom: 16 }}>
                          <Field
                            label="Registered email"
                            type="email"
                            placeholder="you@example.com"
                            value={f.email}
                            error={fe.email}
                            onChange={(e) => set("email", e.target.value)}
                            autoComplete="email"
                          />
                        </div>

                        <ActionBtn type="submit" busy={busy} label="Send reset code" busyLabel={busyLabel} shake={shake} />
                      </form>
                    )}

                    {/* RESET STEP 1: Enter OTP */}
                    {mode === "resetOtp" && (
                      <form noValidate onSubmit={(e) => { e.preventDefault(); if (f.resetOtp.length === 6 && !busy) doVerifyResetOtp(); }}>
                        <ResetStepIndicator currentStep={resetStep} />
                        <h2 className="cp-auth-title">Enter Reset Code</h2>
                        <p className="cp-auth-sub">Enter the 6-digit code from your email.</p>

                        <div style={{ marginBottom: 14 }}>
                          <input
                            className={`cp-auth-otp-input${f.resetOtp.length === 6 ? " ready" : ""}`}
                            inputMode="numeric"
                            maxLength={6}
                            placeholder="------"
                            value={f.resetOtp}
                            onChange={(e) => set("resetOtp", e.target.value.replace(/\D/g, ""))}
                            autoFocus
                          />
                        </div>

                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            padding: "8px 11px",
                            background: "#F8FAFC",
                            border: "1px solid #E2E8F0",
                            borderRadius: 8,
                            marginBottom: 14,
                          }}
                        >
                          <Shield size={14} color="#475569" style={{ flexShrink: 0 }} />
                          <span style={{ fontSize: 11.5, color: "#475569", fontWeight: 500 }}>
                            This code expires in 15 minutes. Check your spam folder if you don&apos;t see it.
                          </span>
                        </div>

                        <ActionBtn
                          type="submit"
                          busy={busy}
                          disabled={f.resetOtp.length < 6}
                          label="Verify OTP"
                          busyLabel={busyLabel}
                          shake={shake}
                        />
                        <p className="cp-auth-switch">
                          <button type="button" onClick={() => go("forgot")}>Request new code</button>
                        </p>
                      </form>
                    )}

                    {/* RESET STEP 2: Verification Token */}
                    {mode === "resetVerify" && (
                      <form noValidate onSubmit={(e) => { e.preventDefault(); doVerifyToken(); }}>
                        <ResetStepIndicator currentStep={resetStep} />
                        <h2 className="cp-auth-title">Verification Token</h2>
                        <p className="cp-auth-sub">Paste the verification token sent to your email.</p>

                        <div
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            gap: 10,
                            background: "#F8FAFC",
                            border: "1px solid #E2E8F0",
                            borderRadius: 9,
                            padding: "12px 14px",
                            marginBottom: 14,
                          }}
                        >
                          <Mail size={18} color={OR} style={{ flexShrink: 0, marginTop: 2 }} />
                          <div>
                            <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "#1B1B1B" }}>
                              Check your email
                            </p>
                            <p style={{ margin: "3px 0 0", fontSize: 12, color: "#475569", lineHeight: 1.45 }}>
                              We&apos;ve sent a verification token to your registered email. Copy it and paste it below.
                            </p>
                          </div>
                        </div>

                        <div style={{ marginBottom: 12 }}>
                          <Field
                            label="Verification token"
                            placeholder="Paste token from email"
                            value={f.verificationToken}
                            error={fe.verificationToken}
                            onChange={(e) => set("verificationToken", e.target.value)}
                          />
                        </div>

                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 7,
                            padding: "8px 11px",
                            background: "#FFFBEB",
                            border: "1px solid #FDE68A",
                            borderRadius: 8,
                            marginBottom: 14,
                          }}
                        >
                          <Shield size={14} color="#B45309" style={{ flexShrink: 0 }} />
                          <span style={{ fontSize: 11.5, color: "#92400E", fontWeight: 500 }}>
                            This token is unique and expires in 15 minutes.
                          </span>
                        </div>

                        <ActionBtn type="submit" busy={busy} label="Verify & Continue" busyLabel={busyLabel} shake={shake} />
                      </form>
                    )}

                    {/* RESET STEP 3: New Password */}
                    {mode === "resetPassword" && (
                      <form noValidate onSubmit={(e) => { e.preventDefault(); doResetPassword(); }}>
                        <ResetStepIndicator currentStep={resetStep} />
                        <h2 className="cp-auth-title">Set New Password</h2>
                        <p className="cp-auth-sub">Choose a strong, unique password for your account.</p>

                        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 14 }}>
                          <Field
                            label="New password"
                            type="password"
                            placeholder="Minimum 8 characters"
                            value={f.password}
                            error={fe.password}
                            onChange={(e) => set("password", e.target.value)}
                            autoComplete="new-password"
                          />
                          <Field
                            label="Confirm new password"
                            type="password"
                            placeholder="Re-enter new password"
                            value={f.confirmPassword}
                            error={fe.confirmPassword}
                            onChange={(e) => set("confirmPassword", e.target.value)}
                            autoComplete="new-password"
                          />
                        </div>

                        {f.password.length > 0 && (
                          <div style={{ marginBottom: 14 }}>
                            <div style={{ width: "100%", height: 3, borderRadius: 2, background: "#E5E7EB", overflow: "hidden" }}>
                              <div
                                style={{
                                  width: `${pwStrength.pct}%`,
                                  height: "100%",
                                  background: pwStrength.color,
                                  transition: "width .2s ease, background-color .2s ease",
                                }}
                              />
                            </div>
                            <span style={{ display: "block", fontSize: 11.5, color: pwStrength.color, fontWeight: 500, marginTop: 4 }}>
                              {pwStrength.label}
                            </span>
                          </div>
                        )}

                        <ActionBtn type="submit" busy={busy} label="Set new password" busyLabel={busyLabel} shake={shake} />
                      </form>
                    )}
                  </motion.div>
                </AnimatePresence>

                <AnimatePresence>
                  {banner.text && <Banner type={banner.type} text={banner.text} />}
                </AnimatePresence>

                {!mandatory && isPrimaryAuth && (
                  <div style={{ textAlign: "center", marginTop: 14 }}>
                    <button
                      type="button"
                      onClick={close}
                      style={{
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        color: "#64748B",
                        fontSize: 12,
                        fontWeight: 500,
                        textDecoration: "underline",
                        textDecorationStyle: "dotted",
                        padding: "4px 8px",
                        fontFamily: "inherit",
                      }}
                    >
                      Skip for now - browse as guest
                    </button>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
