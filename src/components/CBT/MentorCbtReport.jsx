import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  Layers,
  Lightbulb,
  MessageSquare,
  Save,
  Target,
  TrendingUp,
  X,
  XCircle,
} from "lucide-react";
import MathText from "./MathText.jsx";
import { predictRank } from "../../utils/rankPredictor.js";

const MISTAKE_TAGS = {
  silly_error: "Silly / Calculation Mistake",
  conceptual_gap: "Conceptual Gap",
  formula_memory: "Formula Not Recalled",
  misread_question: "Misread Question / Trap",
  time_pressure: "Rushed Due to Time Pressure",
  wild_guess: "Blind / Wild Guess",
  partial_trap: "Multi-Correct Partial Trap",
  overtime_skip: "Spent Too Long & Skipped",
};

const FONT_HEAD = "'Sora', 'Plus Jakarta Sans', system-ui, sans-serif";
const FONT_BODY = "'Plus Jakarta Sans', 'DM Sans', system-ui, -apple-system, sans-serif";

function fmtAns(val) {
  if (val === null || val === undefined || val === "") return "Skipped";
  if (Array.isArray(val)) return val.length ? val.join(", ") : "Skipped";
  if (typeof val === "object") {
    if (val.value !== undefined) return String(val.value);
    if (val.min !== undefined && val.max !== undefined) return `${val.min} to ${val.max}`;
    return JSON.stringify(val);
  }
  return String(val);
}

function fmtSec(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem}s`;
}

function CircularRing({ pct = 0, color = "#16a34a", track = "#e2e8f0", size = 56, stroke = 5.5, label }) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const dash = (clamped / 100) * circ;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${Math.max(0, circ - dash)}`}
        />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "grid",
          placeItems: "center",
          fontSize: 11,
          fontWeight: 800,
          color: "#0f172a",
          fontFamily: FONT_HEAD,
        }}
      >
        {label}
      </div>
    </div>
  );
}

function MultiDonut({ segments, size = 132, stroke = 20, centerTop, centerSub }) {
  const total = segments.reduce((s, seg) => s + Math.max(0, Number(seg.value) || 0), 0);
  const denom = Math.max(1, total);
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f1f5f9" strokeWidth={stroke} />
        {total > 0 &&
          segments.map((seg, idx) => {
            const val = Math.max(0, Number(seg.value) || 0);
            if (!val) return null;
            const len = (val / denom) * circ;
            const dashOffset = -offset;
            offset += len;
            return (
              <circle
                key={idx}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={seg.color}
                strokeWidth={stroke}
                strokeDasharray={`${len} ${Math.max(0, circ - len)}`}
                strokeDashoffset={dashOffset}
              />
            );
          })}
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: "0 10px",
        }}
      >
        <div style={{ fontSize: 16, fontWeight: 800, color: "#0f172a", lineHeight: 1.15, fontFamily: FONT_HEAD }}>
          {centerTop}
        </div>
        <div style={{ fontSize: 10.5, fontWeight: 600, color: "#64748b", marginTop: 2 }}>{centerSub}</div>
      </div>
    </div>
  );
}

const STRENGTH_STYLE = {
  strong: { label: "Strong", bg: "#dcfce7", border: "#86efac", text: "#15803d", bar: "#16a34a" },
  average: { label: "Medium", bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8", bar: "#2563eb" },
  weak: { label: "Weak", bg: "#fee2e2", border: "#fca5a5", text: "#b91c1c", bar: "#ef4444" },
  unattempted: { label: "Skipped", bg: "#f1f5f9", border: "#cbd5e1", text: "#475569", bar: "#94a3b8" },
};

function getQuestionOutcome(q) {
  const ans = q?.attempt_answer || {};
  const payload = ans.answer_payload;
  const attempted = !(payload === null || payload === undefined || payload === "" || (Array.isArray(payload) && payload.length === 0));
  if (!attempted) return "skipped";
  if (ans.is_correct || ans.is_partially_correct) return "correct";
  return "wrong";
}

export default function MentorCbtReport({
  analysis,
  onClose,
  onSaveMentorReview,
}) {
  const { attempt = {}, topicStats = [], review = [] } = analysis || {};

  const [analysisMode, setAnalysisMode] = useState("topic"); // "topic" | "chapter"
  const [subjectFilter, setSubjectFilter] = useState("ALL");
  const [strengthFilter, setStrengthFilter] = useState("all"); // "all" | "strong" | "average" | "weak" | "unattempted"

  const [paletteStatusFilter, setPaletteStatusFilter] = useState("all"); // "all" | "correct" | "wrong" | "skipped"
  const [paletteSubjectFilter, setPaletteSubjectFilter] = useState("ALL");
  const [selectedQId, setSelectedQId] = useState(null);
  const [showOptions, setShowOptions] = useState(false);
  const [showSolution, setShowSolution] = useState(false);

  const [mentorFb, setMentorFb] = useState(attempt.mentor_feedback || "");
  const [qRemarks, setQRemarks] = useState(() => {
    const map = {};
    for (const q of review) {
      if (q.attempt_answer?.mentor_remark) map[q.id] = q.attempt_answer.mentor_remark;
    }
    return map;
  });
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");
  const questionCardRef = useRef(null);

  useEffect(() => {
    setMentorFb(attempt.mentor_feedback || "");
    const nextRemarks = {};
    for (const q of review) {
      if (q.attempt_answer?.mentor_remark) nextRemarks[q.id] = q.attempt_answer.mentor_remark;
    }
    setQRemarks(nextRemarks);
    setSelectedQId(null);
    setShowOptions(false);
    setShowSolution(false);
  }, [attempt.id, attempt.mentor_feedback, review]);

  const counts = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    let skipped = 0;
    let cSec = 0;
    let wSec = 0;
    let sSec = 0;
    for (const q of review) {
      const outcome = getQuestionOutcome(q);
      const sec = Number(q.attempt_answer?.time_spent_seconds || 0);
      if (outcome === "correct") {
        correct++;
        cSec += sec;
      } else if (outcome === "wrong") {
        wrong++;
        wSec += sec;
      } else {
        skipped++;
        sSec += sec;
      }
    }
    const total = review.length || Math.max(1, Number(attempt.correct_count || 0) + Number(attempt.wrong_count || 0) + Number(attempt.skipped_count || 0));
    const finalCorrect = review.length ? correct : Number(attempt.correct_count || 0);
    const finalWrong = review.length ? wrong : Number(attempt.wrong_count || 0);
    const finalSkipped = review.length ? skipped : Math.max(0, total - finalCorrect - finalWrong);

    const ta = attempt.time_analytics || {};
    const finalCSec = ta.correctTime?.seconds ?? cSec;
    const finalWSec = ta.wrongTime?.seconds ?? wSec;
    const finalSSec = ta.skippedTime?.seconds ?? sSec;

    return {
      total,
      correct: finalCorrect,
      wrong: finalWrong,
      skipped: finalSkipped,
      attempted: finalCorrect + finalWrong,
      cSec: Number(finalCSec || 0),
      wSec: Number(finalWSec || 0),
      sSec: Number(finalSSec || 0),
    };
  }, [review, attempt]);

  const scorePct = Number(attempt.max_marks || 0) > 0
    ? Math.max(0, Math.min(100, Math.round((Number(attempt.score || 0) / Number(attempt.max_marks)) * 100)))
    : 0;
  const accuracyPct = counts.attempted > 0
    ? Math.round((counts.correct / counts.attempted) * 100)
    : Math.round(Number(attempt.accuracy_pct || 0));
  const examLimitSec = Math.max(60, Number(attempt.duration_minutes || 60) * 60);
  const totalTimeSec = Number(attempt.time_spent_seconds ?? (counts.cSec + counts.wSec + counts.sSec));
  const timePct = Math.min(100, Math.round((totalTimeSec / examLimitSec) * 100));

  const showRank =
    attempt.category === "full" &&
    (attempt.exam_mode === "jee_main" || attempt.exam_mode === "jee_advanced");
  const rankPred = useMemo(() => {
    if (!showRank) return null;
    const rawCrl =
      typeof attempt.predicted_rank === "object"
        ? attempt.predicted_rank?.crl
        : attempt.predicted_rank;
    if (attempt.percentile != null) {
      return {
        percentile: Number(attempt.percentile).toFixed(2),
        rankLabel: rawCrl ? `AIR ~${Number(rawCrl).toLocaleString("en-IN")}` : "",
      };
    }
    const adv = attempt.exam_mode === "jee_advanced";
    const subs = Array.isArray(attempt.subject_breakdown) ? attempt.subject_breakdown : [];
    const subMarks = (name) => {
      const m = subs.find((s) => String(s.subject || "").toLowerCase().includes(name));
      return m ? Number(m.marks_obtained ?? m.marks ?? 0) : null;
    };
    const perSub = Number(attempt.score || 0) / 3;
    const res = predictRank({
      physics: subMarks("phys") ?? perSub,
      chemistry: subMarks("chem") ?? perSub,
      maths: subMarks("math") ?? perSub,
      advanced: adv,
    });
    if (!res) return null;
    return {
      percentile: res.percentile != null ? Number(res.percentile).toFixed(2) : "—",
      rankLabel: res.crl ? `AIR ~${Number(res.crl).toLocaleString("en-IN")}` : "",
    };
  }, [showRank, attempt.percentile, attempt.predicted_rank, attempt.score, attempt.exam_mode, attempt.subject_breakdown]);

  // Build BOTH Topic-wise AND Chapter-wise breakdowns reliably from DB stats or review fallback
  const analysisRows = useMemo(() => {
    const buildFromReview = (mode) => {
      const map = new Map();
      for (const q of review) {
        const sub = q.subject || "General";
        const chap = q.chapter || "General";
        const top = q.topic || chap;
        const key = mode === "chapter" ? `${sub}||${chap}` : `${sub}||${chap}||${top}`;
        if (!map.has(key)) {
          map.set(key, {
            key,
            subject: sub,
            chapter: chap,
            title: mode === "chapter" ? chap : top,
            totalQ: 0,
            correct: 0,
            wrong: 0,
            skipped: 0,
            marks: 0,
            maxMarks: 0,
            timeSec: 0,
          });
        }
        const row = map.get(key);
        const out = getQuestionOutcome(q);
        row.totalQ += 1;
        row.maxMarks += Number(q.marks_correct || 4);
        row.marks += Number(q.attempt_answer?.marks_awarded || 0);
        row.timeSec += Number(q.attempt_answer?.time_spent_seconds || 0);
        if (out === "correct") row.correct += 1;
        else if (out === "wrong") row.wrong += 1;
        else row.skipped += 1;
      }
      return Array.from(map.values());
    };

    let raw = [];
    if (analysisMode === "chapter") {
      if (Array.isArray(attempt.chapter_breakdown) && attempt.chapter_breakdown.length > 0) {
        raw = attempt.chapter_breakdown.map((c) => ({
          key: `${c.subject || ""}-${c.chapter || ""}`,
          subject: c.subject || "General",
          chapter: c.chapter || "",
          title: c.chapter || c.subject || "General",
          totalQ: Number(c.total_questions ?? c.total ?? 0),
          correct: Number(c.correct_count ?? c.correct ?? 0),
          wrong: Number(c.wrong_count ?? c.wrong ?? 0),
          skipped: Number(c.skipped_count ?? c.skipped ?? 0),
          marks: Number(c.marks_obtained ?? c.marks ?? 0),
          maxMarks: Number(c.max_marks ?? c.maxMarks ?? 0),
          timeSec: Number(c.total_time_seconds ?? c.timeSeconds ?? 0),
        }));
      } else {
        raw = buildFromReview("chapter");
      }
    } else {
      const dbTopics = topicStats.length > 0 ? topicStats : (Array.isArray(attempt.topic_breakdown) ? attempt.topic_breakdown : []);
      if (dbTopics.length > 0) {
        raw = dbTopics.map((t) => ({
          key: `${t.subject || ""}-${t.chapter || ""}-${t.topic || ""}`,
          subject: t.subject || "General",
          chapter: t.chapter || "",
          title: t.topic || t.chapter || t.subject || "General",
          totalQ: Number(t.total_questions ?? t.total ?? 0),
          correct: Number(t.correct_count ?? t.correct ?? 0),
          wrong: Number(t.wrong_count ?? t.wrong ?? 0),
          skipped: Number(t.skipped_count ?? t.skipped ?? 0),
          marks: Number(t.marks_obtained ?? t.marks ?? 0),
          maxMarks: Number(t.max_marks ?? t.maxMarks ?? Number(t.total_questions || 1) * 4),
          timeSec: Number(t.total_time_seconds ?? t.timeSeconds ?? 0),
        }));
      } else {
        raw = buildFromReview("topic");
      }
    }

    return raw
      .map((r) => {
        const att = r.correct + r.wrong;
        const acc = att > 0 ? Math.round((r.correct / att) * 100) : 0;
        const status = att === 0 ? "unattempted" : acc >= 75 ? "strong" : acc >= 45 ? "average" : "weak";
        return { ...r, attempted: att, acc, status };
      })
      .sort((a, b) => {
        const order = { weak: 0, average: 1, strong: 2, unattempted: 3 };
        return order[a.status] - order[b.status] || b.totalQ - a.totalQ || a.title.localeCompare(b.title);
      });
  }, [analysisMode, topicStats, attempt.chapter_breakdown, attempt.topic_breakdown, review]);

  const subjectTabs = useMemo(() => {
    const order = ["Physics", "Chemistry", "Mathematics", "Biology"];
    const subs = [...new Set([...analysisRows.map((r) => r.subject), ...review.map((q) => q.subject || "General")])];
    return subs.sort((a, b) => {
      const ia = order.findIndex((o) => o.toLowerCase() === a.toLowerCase());
      const ib = order.findIndex((o) => o.toLowerCase() === b.toLowerCase());
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
    });
  }, [analysisRows, review]);

  const rowsBySubject = useMemo(
    () => (subjectFilter === "ALL" ? analysisRows : analysisRows.filter((r) => r.subject === subjectFilter)),
    [analysisRows, subjectFilter]
  );

  const strengthCounts = useMemo(() => {
    const c = { strong: 0, average: 0, weak: 0, unattempted: 0 };
    for (const r of rowsBySubject) c[r.status] = (c[r.status] || 0) + 1;
    return c;
  }, [rowsBySubject]);

  const filteredAnalysisRows = useMemo(
    () => (strengthFilter === "all" ? rowsBySubject : rowsBySubject.filter((r) => r.status === strengthFilter)),
    [rowsBySubject, strengthFilter]
  );

  const paletteQuestions = useMemo(() => {
    return review
      .map((q, idx) => ({
        ...q,
        displayNo: q.qno || idx + 1,
        outcome: getQuestionOutcome(q),
      }))
      .filter((q) => {
        if (paletteSubjectFilter !== "ALL" && (q.subject || "General") !== paletteSubjectFilter) return false;
        if (paletteStatusFilter !== "all" && q.outcome !== paletteStatusFilter) return false;
        return true;
      });
  }, [review, paletteSubjectFilter, paletteStatusFilter]);

  const selectedIndex = paletteQuestions.findIndex((q) => q.id === selectedQId);
  const selectedQ = selectedIndex >= 0 ? paletteQuestions[selectedIndex] : null;

  const handleSelectQuestion = (qId) => {
    if (selectedQId === qId) {
      setSelectedQId(null);
      return;
    }
    setSelectedQId(qId);
    setShowOptions(false);
    setShowSolution(false);
    setTimeout(() => {
      questionCardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 60);
  };

  const handleSave = async () => {
    if (!onSaveMentorReview || saving) return;
    setSaving(true);
    setSavedNotice("");
    try {
      const question_remarks = Object.entries(qRemarks)
        .filter(([, text]) => String(text || "").trim().length > 0)
        .map(([question_id, mentor_remark]) => ({ question_id, mentor_remark }));
      await onSaveMentorReview(attempt.id, { mentor_feedback: mentorFb, question_remarks });
      setSavedNotice("Saved feedback & note to student report");
      setTimeout(() => setSavedNotice(""), 3200);
    } finally {
      setSaving(false);
    }
  };

  const timeDenom = Math.max(1, counts.cSec + counts.wSec + counts.sSec);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      style={{
        fontFamily: FONT_BODY,
        background: "#f8fafc",
        border: "1.5px solid #e2e8f0",
        borderRadius: 16,
        overflow: "hidden",
        boxShadow: "0 10px 30px rgba(15, 23, 42, 0.07)",
        WebkitFontSmoothing: "antialiased",
      }}
    >
      <style>{`
        .mcr-scroll {
          scroll-behavior: smooth;
          scrollbar-width: thin;
          scrollbar-color: rgba(148, 163, 184, 0.45) transparent;
        }
        .mcr-scroll::-webkit-scrollbar { width: 6px; height: 6px; }
        .mcr-scroll::-webkit-scrollbar-thumb { background: rgba(148, 163, 184, 0.45); border-radius: 999px; }
        .mcr-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(195px, 1fr)); gap: 12px; }
        .mcr-2col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
        .mcr-topic-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px; }
        @media (max-width: 820px) {
          .mcr-2col { grid-template-columns: 1fr; }
        }
      `}</style>

      {/* Top Sticky Header Bar */}
      <div
        style={{
          background: "linear-gradient(135deg, #0f172a 0%, #1e1b2e 100%)",
          borderBottom: "3px solid #FF693D",
          color: "#ffffff",
          padding: "14px 20px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span
              style={{
                background: "rgba(255, 105, 61, 0.22)",
                border: "1px solid rgba(255, 105, 61, 0.45)",
                color: "#ff9b7b",
                fontSize: 10.5,
                fontWeight: 800,
                padding: "2px 8px",
                borderRadius: 999,
                textTransform: "uppercase",
                letterSpacing: "0.05em",
              }}
            >
              Mentor CBT Report · Attempt #{attempt.attempt_number || 1}
            </span>
            {attempt.submitted_at && (
              <span style={{ fontSize: 12, color: "#cbd5e1" }}>
                {new Date(attempt.submitted_at).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
              </span>
            )}
          </div>
          <h3 style={{ margin: "4px 0 0", fontFamily: FONT_HEAD, fontSize: 17, fontWeight: 800, color: "#ffffff" }}>
            {attempt.test_title || "CBT Mock Test"}
          </h3>
        </div>

        <button
          type="button"
          onClick={onClose}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "7px 13px",
            borderRadius: 8,
            border: "1px solid rgba(255,255,255,0.22)",
            background: "rgba(255,255,255,0.1)",
            color: "#ffffff",
            fontSize: 12.5,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          <X size={14} /> Close Report
        </button>
      </div>

      {/* Scrollable Compact 1-2 Page Report Canvas */}
      <div
        className="mcr-scroll"
        style={{
          padding: "16px 18px 20px",
          maxHeight: "78vh",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        {/* 1. Compact KPI Strip: Score, Accuracy, Time, Percentile */}
        <div className="mcr-kpi-grid">
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Total Score</div>
              <div style={{ fontFamily: FONT_HEAD, fontSize: 20, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>
                {Number(attempt.score || 0).toFixed(0)} <span style={{ fontSize: 12.5, color: "#94a3b8", fontWeight: 600 }}>/ {attempt.max_marks || 0}</span>
              </div>
              <div style={{ fontSize: 11.5, color: "#16a34a", fontWeight: 600, marginTop: 2 }}>
                {counts.correct} correct · {counts.wrong} wrong
              </div>
            </div>
            <CircularRing pct={scorePct} color="#FF693D" label={`${scorePct}%`} />
          </div>

          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Accuracy</div>
              <div style={{ fontFamily: FONT_HEAD, fontSize: 20, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>
                {accuracyPct}%
              </div>
              <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                {counts.correct} / {counts.attempted} attempted
              </div>
            </div>
            <CircularRing pct={accuracyPct} color={accuracyPct >= 75 ? "#16a34a" : accuracyPct >= 45 ? "#2563eb" : "#ef4444"} label={`${accuracyPct}%`} />
          </div>

          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Time Taken</div>
              <div style={{ fontFamily: FONT_HEAD, fontSize: 20, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>
                {fmtSec(totalTimeSec)}
              </div>
              <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                of {attempt.duration_minutes || 180}m limit
              </div>
            </div>
            <CircularRing pct={timePct} color="#2563eb" label={`${timePct}%`} />
          </div>

          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                {showRank && rankPred ? "Predicted %ile / Rank" : "Attempt Coverage"}
              </div>
              <div style={{ fontFamily: FONT_HEAD, fontSize: 20, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>
                {showRank && rankPred ? `${rankPred.percentile}%ile` : `${counts.attempted} / ${counts.total}`}
              </div>
              <div style={{ fontSize: 11.5, color: "#1d4ed8", fontWeight: 600, marginTop: 2 }}>
                {showRank && rankPred
                  ? (rankPred.rankLabel || `${counts.skipped} skipped`)
                  : `${counts.skipped} skipped questions`}
              </div>
            </div>
            <div style={{ width: 42, height: 42, borderRadius: 10, background: "#fff7ed", color: "#FF693D", display: "grid", placeItems: "center" }}>
              {showRank ? <Award size={20} /> : <Target size={20} />}
            </div>
          </div>
        </div>

        {/* 2. Answer Breakdown + Time Distribution (Circular Graphs Side by Side) */}
        <div className="mcr-2col">
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "14px 16px" }}>
            <div style={{ fontFamily: FONT_HEAD, fontWeight: 700, fontSize: 13.5, color: "#0f172a", marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
              <TrendingUp size={15} color="#FF693D" /> Question Attempt Breakdown
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
              <MultiDonut
                segments={[
                  { value: counts.correct, color: "#16a34a" },
                  { value: counts.wrong, color: "#ef4444" },
                  { value: counts.skipped, color: "#3b82f6" },
                ]}
                centerTop={`${counts.attempted}/${counts.total}`}
                centerSub="Attempted"
              />
              <div style={{ flex: 1, minWidth: 160, display: "flex", flexDirection: "column", gap: 8 }}>
                {[
                  { label: "Correct", count: counts.correct, color: "#16a34a", bg: "#dcfce7" },
                  { label: "Wrong", count: counts.wrong, color: "#dc2626", bg: "#fee2e2" },
                  { label: "Skipped", count: counts.skipped, color: "#2563eb", bg: "#dbeafe" },
                ].map((item) => (
                  <div key={item.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 600, color: "#334155" }}>
                      <span style={{ width: 9, height: 9, borderRadius: "50%", background: item.color }} />
                      {item.label}
                    </span>
                    <span style={{ fontWeight: 700, color: item.color, background: item.bg, padding: "2px 8px", borderRadius: 999, fontSize: 11.5 }}>
                      {item.count} ({Math.round((item.count / Math.max(1, counts.total)) * 100)}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "14px 16px" }}>
            <div style={{ fontFamily: FONT_HEAD, fontWeight: 700, fontSize: 13.5, color: "#0f172a", marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
              <Clock size={15} color="#2563eb" /> Time Distribution Breakdown
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
              <MultiDonut
                segments={[
                  { value: counts.cSec, color: "#16a34a" },
                  { value: counts.wSec, color: "#ef4444" },
                  { value: counts.sSec, color: "#3b82f6" },
                ]}
                centerTop={fmtSec(totalTimeSec)}
                centerSub="Time Spent"
              />
              <div style={{ flex: 1, minWidth: 160, display: "flex", flexDirection: "column", gap: 8 }}>
                {[
                  { label: "Time on Correct", sec: counts.cSec, color: "#16a34a" },
                  { label: "Time on Wrong", sec: counts.wSec, color: "#dc2626" },
                  { label: "Time on Skipped", sec: counts.sSec, color: "#2563eb" },
                ].map((item) => (
                  <div key={item.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 600, color: "#334155" }}>
                      <span style={{ width: 9, height: 9, borderRadius: "50%", background: item.color }} />
                      {item.label}
                    </span>
                    <span style={{ fontWeight: 700, color: "#0f172a", fontSize: 12 }}>
                      {fmtSec(item.sec)} <span style={{ color: "#64748b", fontWeight: 600 }}>({Math.round((item.sec / timeDenom) * 100)}%)</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 3. Topic & Chapter-Wise Strength Analysis (Weak / Medium / Strong) */}
        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "14px 16px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
            <div>
              <div style={{ fontFamily: FONT_HEAD, fontWeight: 700, fontSize: 14, color: "#0f172a", display: "flex", alignItems: "center", gap: 7 }}>
                <Layers size={15} color="#FF693D" />
                {analysisMode === "chapter" ? "Chapter-Wise Strength Analysis" : "Topic-Wise Strength Analysis"}
              </div>
              <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                Sorted with Weak focus areas first · Click any strength filter below
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div style={{ display: "inline-flex", background: "#f1f5f9", padding: 3, borderRadius: 8, gap: 2 }}>
                {[
                  { id: "topic", label: "By Topic" },
                  { id: "chapter", label: "By Chapter" },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setAnalysisMode(m.id)}
                    style={{
                      padding: "5px 10px",
                      borderRadius: 6,
                      border: "none",
                      background: analysisMode === m.id ? "#ffffff" : "transparent",
                      color: analysisMode === m.id ? "#FF693D" : "#64748b",
                      fontSize: 11.5,
                      fontWeight: analysisMode === m.id ? 700 : 600,
                      cursor: "pointer",
                      boxShadow: analysisMode === m.id ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                    }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Subject & Strength Filter Row */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {["ALL", ...subjectTabs].map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setSubjectFilter(sub)}
                  style={{
                    padding: "4px 11px",
                    borderRadius: 999,
                    border: subjectFilter === sub ? "1px solid #FF693D" : "1px solid #e2e8f0",
                    background: subjectFilter === sub ? "#fff7ed" : "#f8fafc",
                    color: subjectFilter === sub ? "#FF693D" : "#475569",
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {sub === "ALL" ? "All Subjects" : sub}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {[
                { key: "all", label: `All (${rowsBySubject.length})`, color: "#0f172a", bg: "#f1f5f9" },
                { key: "weak", label: `Weak (${strengthCounts.weak})`, color: "#b91c1c", bg: "#fee2e2" },
                { key: "average", label: `Medium (${strengthCounts.average})`, color: "#1d4ed8", bg: "#dbeafe" },
                { key: "strong", label: `Strong (${strengthCounts.strong})`, color: "#15803d", bg: "#dcfce7" },
                { key: "unattempted", label: `Skipped (${strengthCounts.unattempted})`, color: "#475569", bg: "#f1f5f9" },
              ].map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setStrengthFilter(pill.key)}
                  style={{
                    padding: "4px 9px",
                    borderRadius: 999,
                    border: strengthFilter === pill.key ? `1.5px solid ${pill.color}` : "1px solid #e2e8f0",
                    background: strengthFilter === pill.key ? pill.bg : "#ffffff",
                    color: pill.color,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          {/* Scrollable Compact Grid of Topics / Chapters */}
          {filteredAnalysisRows.length === 0 ? (
            <div style={{ padding: "18px 12px", textAlign: "center", fontSize: 12.5, color: "#64748b", background: "#f8fafc", borderRadius: 8 }}>
              No {analysisMode === "chapter" ? "chapters" : "topics"} match this filter.
            </div>
          ) : (
            <div className="mcr-scroll mcr-topic-grid" style={{ maxHeight: 280, overflowY: "auto", paddingRight: 4 }}>
              {filteredAnalysisRows.map((row) => {
                const st = STRENGTH_STYLE[row.status];
                return (
                  <div
                    key={row.key}
                    style={{
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: 10,
                      padding: "10px 12px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 12.5, color: "#0f172a", lineHeight: 1.3 }}>
                          {row.title}
                        </div>
                        <div style={{ fontSize: 11, color: "#64748b", marginTop: 1 }}>
                          {row.subject}{analysisMode === "topic" && row.chapter ? ` · ${row.chapter}` : ""}
                        </div>
                      </div>
                      <span
                        style={{
                          flexShrink: 0,
                          fontSize: 10.5,
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: st.bg,
                          border: `1px solid ${st.border}`,
                          color: st.text,
                        }}
                      >
                        {st.label}
                      </span>
                    </div>

                    <div style={{ width: "100%", height: 5, borderRadius: 999, background: "#e2e8f0", overflow: "hidden" }}>
                      <div style={{ width: `${row.attempted > 0 ? Math.max(6, row.acc) : 0}%`, height: "100%", background: st.bar, borderRadius: 999 }} />
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#475569" }}>
                      <span>
                        <strong style={{ color: "#15803d" }}>{row.correct}✓</strong> ·{" "}
                        <strong style={{ color: "#dc2626" }}>{row.wrong}✗</strong> ·{" "}
                        <span>{row.skipped} skip</span>
                      </span>
                      <span style={{ fontWeight: 700, color: "#0f172a" }}>
                        {row.acc}% · {fmtSec(row.timeSec)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 4. Interactive Question Number Card Selector (Click a # to view ONLY that Question) */}
        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "14px 16px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
            <div>
              <div style={{ fontFamily: FONT_HEAD, fontWeight: 700, fontSize: 14, color: "#0f172a" }}>
                Question Navigator Card ({paletteQuestions.length} Questions)
              </div>
              <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                Click any question number below to inspect its question, student pick, solution, or add a mentor note
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {[
                { key: "correct", label: `Correct (${counts.correct})`, bg: "#dcfce7", border: "#16a34a", text: "#15803d" },
                { key: "wrong", label: `Wrong (${counts.wrong})`, bg: "#fee2e2", border: "#dc2626", text: "#b91c1c" },
                { key: "skipped", label: `Skipped (${counts.skipped})`, bg: "rgba(59, 130, 246, 0.14)", border: "#3b82f6", text: "#1d4ed8" },
              ].map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setPaletteStatusFilter((cur) => (cur === st.key ? "all" : st.key))}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "4px 10px",
                    borderRadius: 999,
                    border: paletteStatusFilter === st.key ? `1.5px solid ${st.border}` : "1px solid #e2e8f0",
                    background: st.bg,
                    backdropFilter: st.key === "skipped" ? "blur(4px)" : undefined,
                    color: st.text,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: st.border }} />
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {/* Subject Pills for Palette */}
          {subjectTabs.length > 1 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
              {["ALL", ...subjectTabs].map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setPaletteSubjectFilter(sub)}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 7,
                    border: paletteSubjectFilter === sub ? "1px solid #FF693D" : "1px solid #e2e8f0",
                    background: paletteSubjectFilter === sub ? "#fff7ed" : "#f8fafc",
                    color: paletteSubjectFilter === sub ? "#FF693D" : "#475569",
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {sub === "ALL" ? `All (${review.length})` : sub}
                </button>
              ))}
            </div>
          )}

          {/* Color-Coded Number Grid: Green = Correct, Red = Wrong, Blue Blur = Skipped */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(44px, 1fr))",
              gap: 8,
            }}
          >
            {paletteQuestions.map((q) => {
              const isSelected = q.id === selectedQId;
              const tileStyle =
                q.outcome === "correct"
                  ? { bg: "#dcfce7", border: "#16a34a", color: "#14532d" }
                  : q.outcome === "wrong"
                    ? { bg: "#fee2e2", border: "#dc2626", color: "#7f1d1d" }
                    : { bg: "rgba(59, 130, 246, 0.14)", border: "#60a5fa", color: "#1e3a8a", blur: true };

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => handleSelectQuestion(q.id)}
                  title={`Q${q.displayNo} (${q.subject || ""}) — ${q.outcome.toUpperCase()} · ${q.attempt_answer?.time_formatted || fmtSec(q.attempt_answer?.time_spent_seconds)}`}
                  style={{
                    height: 38,
                    borderRadius: 9,
                    border: isSelected ? "2px solid #0f172a" : `1.5px solid ${tileStyle.border}`,
                    background: tileStyle.bg,
                    backdropFilter: tileStyle.blur ? "blur(6px)" : undefined,
                    color: tileStyle.color,
                    fontFamily: FONT_HEAD,
                    fontWeight: 800,
                    fontSize: 12.5,
                    cursor: "pointer",
                    boxShadow: isSelected ? "0 0 0 3px rgba(255, 105, 61, 0.28)" : "none",
                    transform: isSelected ? "translateY(-1px)" : "none",
                    transition: "all 0.15s ease",
                    position: "relative",
                  }}
                >
                  {q.displayNo}
                  {Boolean(qRemarks[q.id]?.trim()) && (
                    <span
                      style={{
                        position: "absolute",
                        top: 2,
                        right: 2,
                        width: 6,
                        height: 6,
                        borderRadius: "50%",
                        background: "#FF693D",
                      }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Selected Single Question Inspector Card (Hidden until clicked) */}
          <AnimatePresence mode="wait">
            {selectedQ && (
              <motion.div
                key={selectedQ.id}
                ref={questionCardRef}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                style={{
                  marginTop: 14,
                  border: "1.5px solid #cbd5e1",
                  borderRadius: 12,
                  background: "#f8fafc",
                  padding: "14px 16px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontFamily: FONT_HEAD, fontWeight: 800, fontSize: 14, color: "#0f172a" }}>
                      Question {selectedQ.displayNo}
                    </span>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "2px 9px",
                        borderRadius: 999,
                        background:
                          selectedQ.outcome === "correct" ? "#dcfce7" : selectedQ.outcome === "wrong" ? "#fee2e2" : "#dbeafe",
                        color:
                          selectedQ.outcome === "correct" ? "#15803d" : selectedQ.outcome === "wrong" ? "#b91c1c" : "#1d4ed8",
                      }}
                    >
                      {selectedQ.outcome === "correct" ? <CheckCircle2 size={12} /> : selectedQ.outcome === "wrong" ? <XCircle size={12} /> : <Clock size={12} />}
                      {selectedQ.outcome === "correct" ? "Correct" : selectedQ.outcome === "wrong" ? "Wrong" : "Skipped"}
                    </span>
                    <span style={{ fontSize: 12, color: "#64748b", fontWeight: 600 }}>
                      {selectedQ.subject}
                      {selectedQ.chapter ? ` · ${selectedQ.chapter}` : ""}
                      {selectedQ.topic ? ` · ${selectedQ.topic}` : ""}
                    </span>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#334155", marginRight: 4 }}>
                      Time: {selectedQ.attempt_answer?.time_formatted || fmtSec(selectedQ.attempt_answer?.time_spent_seconds)}
                    </span>
                    <button
                      type="button"
                      disabled={selectedIndex <= 0}
                      onClick={() => selectedIndex > 0 && handleSelectQuestion(paletteQuestions[selectedIndex - 1].id)}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 7,
                        border: "1px solid #cbd5e1",
                        background: "#fff",
                        display: "grid",
                        placeItems: "center",
                        cursor: selectedIndex <= 0 ? "not-allowed" : "pointer",
                        opacity: selectedIndex <= 0 ? 0.45 : 1,
                      }}
                      title="Previous question"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={selectedIndex >= paletteQuestions.length - 1}
                      onClick={() => selectedIndex < paletteQuestions.length - 1 && handleSelectQuestion(paletteQuestions[selectedIndex + 1].id)}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 7,
                        border: "1px solid #cbd5e1",
                        background: "#fff",
                        display: "grid",
                        placeItems: "center",
                        cursor: selectedIndex >= paletteQuestions.length - 1 ? "not-allowed" : "pointer",
                        opacity: selectedIndex >= paletteQuestions.length - 1 ? 0.45 : 1,
                      }}
                      title="Next question"
                    >
                      <ChevronRight size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedQId(null)}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 7,
                        border: "1px solid #cbd5e1",
                        background: "#fff",
                        display: "grid",
                        placeItems: "center",
                        cursor: "pointer",
                      }}
                      title="Close question view"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>

                {/* Question Prompt & Diagrams */}
                <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: "12px 14px", fontSize: 13.5, color: "#0f172a", lineHeight: 1.55 }}>
                  {selectedQ.prompt_latex && <MathText text={selectedQ.prompt_latex} />}
                  {(() => {
                    const seen = new Set();
                    const imgs = [];
                    if (selectedQ.prompt_image_signed_url) {
                      seen.add(selectedQ.prompt_image_url || selectedQ.prompt_image_signed_url);
                      imgs.push({ signed_url: selectedQ.prompt_image_signed_url });
                    }
                    if (Array.isArray(selectedQ.prompt_images)) {
                      for (const img of selectedQ.prompt_images) {
                        if (!img?.signed_url) continue;
                        const k = img.path || img.signed_url;
                        if (!seen.has(k)) {
                          seen.add(k);
                          imgs.push(img);
                        }
                      }
                    }
                    return imgs.map((im, i) => (
                      <img key={i} src={im.signed_url} alt={`Question ${selectedQ.displayNo} diagram`} style={{ display: "block", marginTop: 8, maxHeight: 200, borderRadius: 6, border: "1px solid #e2e8f0" }} />
                    ));
                  })()}
                </div>

                {/* Student Pick vs Correct Answer & Toggle Buttons */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: "9px 12px", fontSize: 13 }}>
                  <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                    <span>
                      <strong>Student Answer:</strong>{" "}
                      <span style={{ fontWeight: 700, color: selectedQ.outcome === "correct" ? "#15803d" : selectedQ.outcome === "wrong" ? "#dc2626" : "#2563eb" }}>
                        {fmtAns(selectedQ.attempt_answer?.answer_payload)}
                      </span>
                    </span>
                    <span>
                      <strong>Correct Answer:</strong>{" "}
                      <span style={{ fontWeight: 700, color: "#15803d" }}>{fmtAns(selectedQ.correct_answer)}</span>
                    </span>
                  </div>

                  <div style={{ display: "flex", gap: 8 }}>
                    {Array.isArray(selectedQ.options) && selectedQ.options.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowOptions((v) => !v)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          padding: "5px 10px",
                          borderRadius: 7,
                          border: "1px solid #cbd5e1",
                          background: showOptions ? "#fff7ed" : "#f8fafc",
                          color: showOptions ? "#FF693D" : "#334155",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {showOptions ? <EyeOff size={13} /> : <Eye size={13} />}
                        {showOptions ? "Hide Options" : "Show Options"}
                      </button>
                    )}
                    {(selectedQ.solution_latex || selectedQ.solution_image_signed_url || (Array.isArray(selectedQ.solution_images) && selectedQ.solution_images.length > 0)) && (
                      <button
                        type="button"
                        onClick={() => setShowSolution((v) => !v)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          padding: "5px 10px",
                          borderRadius: 7,
                          border: "1px solid #bfdbfe",
                          background: showSolution ? "#eff6ff" : "#f8fafc",
                          color: "#1d4ed8",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        <Lightbulb size={13} />
                        {showSolution ? "Hide Solution" : "Show Solution"}
                      </button>
                    )}
                  </div>
                </div>

                {/* Options Panel */}
                {showOptions && Array.isArray(selectedQ.options) && selectedQ.options.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, background: "#fff", padding: 10, borderRadius: 10, border: "1px solid #fed7aa" }}>
                    {selectedQ.options.map((opt) => {
                      const optKey = String(opt.key || "").toUpperCase();
                      const corrKeys = Array.isArray(selectedQ.correct_answer)
                        ? selectedQ.correct_answer.map((x) => String(x).toUpperCase())
                        : [String(selectedQ.correct_answer || "").toUpperCase()];
                      const userKeys = Array.isArray(selectedQ.attempt_answer?.answer_payload)
                        ? selectedQ.attempt_answer.answer_payload.map((x) => String(x).toUpperCase())
                        : selectedQ.attempt_answer?.answer_payload != null
                          ? [String(selectedQ.attempt_answer.answer_payload).toUpperCase()]
                          : [];
                      const isCorrectOpt = corrKeys.includes(optKey);
                      const isSelectedOpt = userKeys.includes(optKey);
                      return (
                        <div
                          key={optKey}
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            gap: 8,
                            padding: "7px 10px",
                            borderRadius: 7,
                            border: `1px solid ${isCorrectOpt ? "#86efac" : isSelectedOpt ? "#fecaca" : "#e2e8f0"}`,
                            background: isCorrectOpt ? "#f0fdf4" : isSelectedOpt ? "#fef2f2" : "#f8fafc",
                            fontSize: 13,
                          }}
                        >
                          <strong style={{ minWidth: 18, color: isCorrectOpt ? "#15803d" : "#0f172a" }}>{optKey}.</strong>
                          <div style={{ flex: 1 }}>
                            {opt.text && <MathText text={opt.text} />}
                            {opt.signed_url && (
                              <img src={opt.signed_url} alt={`Option ${optKey}`} style={{ display: "block", marginTop: opt.text ? 6 : 0, maxHeight: 120, borderRadius: 4, border: "1px solid #e2e8f0" }} />
                            )}
                          </div>
                          {isCorrectOpt && <span style={{ fontSize: 11, fontWeight: 700, color: "#15803d" }}>Correct</span>}
                          {!isCorrectOpt && isSelectedOpt && <span style={{ fontSize: 11, fontWeight: 700, color: "#dc2626" }}>Student Pick</span>}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Solution Panel */}
                {showSolution && (
                  <div style={{ background: "#fff", padding: "10px 12px", borderRadius: 10, borderLeft: "3px solid #2563eb", fontSize: 13 }}>
                    <div style={{ fontWeight: 700, color: "#1d4ed8", fontSize: 11.5, marginBottom: 4 }}>DETAILED SOLUTION</div>
                    {selectedQ.solution_latex && <MathText text={selectedQ.solution_latex} />}
                    {(() => {
                      const seenS = new Set();
                      const sImgs = [];
                      if (selectedQ.solution_image_signed_url) {
                        seenS.add(selectedQ.solution_image_url || selectedQ.solution_image_signed_url);
                        sImgs.push({ signed_url: selectedQ.solution_image_signed_url });
                      }
                      if (Array.isArray(selectedQ.solution_images)) {
                        for (const img of selectedQ.solution_images) {
                          if (!img?.signed_url) continue;
                          const k = img.path || img.signed_url;
                          if (!seenS.has(k)) {
                            seenS.add(k);
                            sImgs.push(img);
                          }
                        }
                      }
                      return sImgs.map((img, i) => (
                        <img key={i} src={img.signed_url} alt="Solution diagram" style={{ display: "block", marginTop: 8, maxHeight: 200, borderRadius: 6, border: "1px solid #e2e8f0" }} />
                      ));
                    })()}
                  </div>
                )}

                {/* Per-Question Note */}
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {selectedQ.attempt_answer?.mistake_tag && (
                    <span style={{ fontSize: 11.5, fontWeight: 700, padding: "4px 9px", borderRadius: 6, background: "#fef3c7", color: "#92400e" }}>
                      Student Tag: {MISTAKE_TAGS[selectedQ.attempt_answer.mistake_tag] || selectedQ.attempt_answer.mistake_tag}
                    </span>
                  )}
                  <input
                    type="text"
                    placeholder={`Add mentor note for Q${selectedQ.displayNo}...`}
                    value={qRemarks[selectedQ.id] ?? selectedQ.attempt_answer?.mentor_remark ?? ""}
                    onChange={(e) => setQRemarks((prev) => ({ ...prev, [selectedQ.id]: e.target.value }))}
                    style={{ flex: 1, minWidth: 200, padding: "7px 10px", borderRadius: 7, border: "1px solid #cbd5e1", fontSize: 12.5, background: "#fff" }}
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSave}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "7px 12px",
                      borderRadius: 7,
                      border: "none",
                      background: "#FF693D",
                      color: "#fff",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: saving ? "wait" : "pointer",
                    }}
                  >
                    <Save size={13} /> Save Note
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* 5. Compact Mentor Overall Feedback Bar */}
        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
            <div style={{ fontFamily: FONT_HEAD, fontWeight: 700, fontSize: 13.5, color: "#0f172a", display: "flex", alignItems: "center", gap: 6 }}>
              <MessageSquare size={15} color="#FF693D" /> Overall Mentor Feedback
            </div>
            {savedNotice && (
              <span style={{ fontSize: 12, fontWeight: 700, color: "#15803d" }}>{savedNotice}</span>
            )}
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <input
              type="text"
              value={mentorFb}
              onChange={(e) => setMentorFb(e.target.value)}
              placeholder="Write concise guidance on accuracy, weak chapters, and time strategy..."
              style={{
                flex: 1,
                minWidth: 240,
                padding: "9px 12px",
                borderRadius: 8,
                border: "1px solid #cbd5e1",
                fontSize: 13,
                color: "#0f172a",
                background: "#fff",
              }}
            />
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "9px 16px",
                borderRadius: 8,
                border: "none",
                background: "#FF693D",
                color: "#fff",
                fontSize: 12.5,
                fontWeight: 700,
                cursor: saving ? "wait" : "pointer",
              }}
            >
              <Save size={14} /> {saving ? "Saving..." : "Save Feedback"}
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
