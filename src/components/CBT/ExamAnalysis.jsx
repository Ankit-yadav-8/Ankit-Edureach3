import React, { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  Bookmark,
  Check,
  CheckCircle2,
  Clock,
  Download,
  HelpCircle,
  Lightbulb,
  Loader2,
  Target,
  TrendingUp,
  Trophy,
  XCircle,
} from "lucide-react";
import MathText from "./MathText.jsx";

const MISTAKE_TAGS = [
  { value: "", label: "Select Mistake Reason..." },
  { value: "silly_error", label: "Silly / Calculation Mistake" },
  { value: "conceptual_gap", label: "Conceptual Gap" },
  { value: "formula_memory", label: "Formula Not Recalled" },
  { value: "misread_question", label: "Misread Question / Trap" },
  { value: "time_pressure", label: "Rushed Due to Time Pressure" },
  { value: "wild_guess", label: "Blind / Wild Guess" },
  { value: "partial_trap", label: "Multi-Correct Partial Trap" },
  { value: "overtime_skip", label: "Spent Too Long & Skipped" },
];

function fmtAns(val) {
  if (val === null || val === undefined || val === "") return "Unattempted";
  if (Array.isArray(val)) return val.length ? val.join(", ") : "Unattempted";
  if (typeof val === "object") {
    if (val.value !== undefined) return String(val.value);
    if (val.min !== undefined && val.max !== undefined) return `${val.min} to ${val.max}`;
    return JSON.stringify(val);
  }
  return String(val);
}

/** Crisp SVG circular progress ring */
function CircularRing({
  pct = 0,
  color = "#16a34a",
  trackColor = "#e2e8f0",
  size = 76,
  stroke = 7,
  centerText,
  subText,
}) {
  const safePct = Math.max(0, Math.min(100, Number(pct) || 0));
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (safePct / 100) * circ;

  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={trackColor}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 0.45s ease" }}
        />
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
          lineHeight: 1.15,
        }}
      >
        <span style={{ fontSize: size >= 90 ? 15 : 13, fontWeight: 800, color: "#0f172a" }}>
          {centerText}
        </span>
        {subText ? (
          <span style={{ fontSize: 10, color: "#64748b", fontWeight: 600 }}>{subText}</span>
        ) : null}
      </div>
    </div>
  );
}

/** Multi-segment circular donut for Correct / Incorrect / Unattempted */
function AnswerBreakdownDonut({ correct = 0, wrong = 0, skipped = 0, accuracyPct = 0 }) {
  const total = Math.max(1, correct + wrong + skipped);
  const size = 136;
  const stroke = 17;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  const segs = [
    { value: correct, color: "#16a34a" },
    { value: wrong, color: "#ef4444" },
    { value: skipped, color: "#cbd5e1" },
  ];

  let accLen = 0;

  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f1f5f9" strokeWidth={stroke} />
        {segs.map((seg, i) => {
          if (!seg.value) return null;
          const len = (seg.value / total) * circ;
          const dashOffset = -accLen;
          accLen += len;
          return (
            <circle
              key={i}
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
        }}
      >
        <div style={{ fontSize: 22, fontWeight: 800, color: "#0f172a", lineHeight: 1.1 }}>
          {Math.round(Number(accuracyPct || 0))}%
        </div>
        <div style={{ fontSize: 11.5, color: "#64748b", fontWeight: 600 }}>Accuracy</div>
      </div>
    </div>
  );
}

/** Single 3-Color Circular Time Pie Graph: Correct, Wrong & Unattempted Time */
function TimeDistributionPie({
  correctSec = 0,
  wrongSec = 0,
  skippedSec = 0,
  totalFormatted = "0m 0s",
}) {
  const c = Math.max(0, Number(correctSec) || 0);
  const w = Math.max(0, Number(wrongSec) || 0);
  const s = Math.max(0, Number(skippedSec) || 0);
  const total = c + w + s;
  const denom = Math.max(1, total);

  const size = 152;
  const stroke = 26;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  const segs = [
    { value: c, color: "#16a34a" }, // Correct
    { value: w, color: "#ef4444" }, // Wrong
    { value: s, color: "#f59e0b" }, // Unattempted / Skipped
  ];

  let accLen = 0;

  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f1f5f9" strokeWidth={stroke} />
        {total > 0 &&
          segs.map((seg, i) => {
            if (!seg.value) return null;
            const len = (seg.value / denom) * circ;
            const dashOffset = -accLen;
            accLen += len;
            return (
              <circle
                key={i}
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
          padding: "0 12px",
        }}
      >
        <div style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", lineHeight: 1.15 }}>
          {totalFormatted}
        </div>
        <div style={{ fontSize: 11, color: "#64748b", fontWeight: 600, marginTop: 2 }}>Total Time</div>
      </div>
    </div>
  );
}

const STRENGTH_META = {
  strong: {
    label: "Strong",
    bg: "#dcfce7",
    border: "#86efac",
    text: "#15803d",
    bar: "#16a34a",
  },
  average: {
    label: "Moderate",
    bg: "#dbeafe",
    border: "#93c5fd",
    text: "#1d4ed8",
    bar: "#2563eb",
  },
  weak: {
    label: "Weak — Focus",
    bg: "#fee2e2",
    border: "#fca5a5",
    text: "#b91c1c",
    bar: "#ef4444",
  },
  unattempted: {
    label: "Unattempted",
    bg: "#f1f5f9",
    border: "#cbd5e1",
    text: "#475569",
    bar: "#94a3b8",
  },
};

export default function ExamAnalysis({
  analysis,
  onBack,
  onAnnotateAnswer,
  onSaveReflection,
  mentorMode = false,
  onSaveMentorReview,
  onExportPdf,
  exportingPdf = false,
}) {
  const { attempt = {}, topicStats = [], review = [] } = analysis || {};
  const [filter, setFilter] = useState("all"); // all | wrong | correct | skipped
  const [topicViewMode, setTopicViewMode] = useState("topic"); // topic | chapter
  const [topicSubjectFilter, setTopicSubjectFilter] = useState("");
  const [strengthFilter, setStrengthFilter] = useState("all"); // all | strong | average | weak | unattempted
  const [reflection, setReflection] = useState(attempt.self_reflection || "");
  const [confidence, setConfidence] = useState(attempt.self_rated_confidence || 3);
  const [savingRefl, setSavingRefl] = useState(false);
  const [reflSaved, setReflSaved] = useState(false);
  const [savingQid, setSavingQid] = useState("");
  const [mentorFb, setMentorFb] = useState(attempt.mentor_feedback || "");
  const [qRemarks, setQRemarks] = useState(() => {
    const map = {};
    for (const q of review) {
      if (q.attempt_answer?.mentor_remark) map[q.id] = q.attempt_answer.mentor_remark;
    }
    return map;
  });
  const [savingMentor, setSavingMentor] = useState(false);
  const [mentorSaved, setMentorSaved] = useState(false);
  const [visibleOptionsMap, setVisibleOptionsMap] = useState({});
  const [visibleSolutionsMap, setVisibleSolutionsMap] = useState({});
  const [reviewSubjectFilter, setReviewSubjectFilter] = useState("__ALL__");

  const showRankAndPercentile =
    attempt.category === "full" &&
    (attempt.exam_mode === "jee_main" || attempt.exam_mode === "jee_advanced") &&
    attempt.percentile != null;

  const ta = attempt.time_analytics || {};
  const correctSec = Number(ta.correctTime?.seconds ?? 0);
  const wrongSec = Number(ta.wrongTime?.seconds ?? 0);
  const skippedSec = Number(ta.skippedTime?.seconds ?? 0);
  const chg = attempt.changed_answer_summary || {};
  const subjects = Array.isArray(attempt.subject_breakdown) ? attempt.subject_breakdown : [];
  const diffs = Array.isArray(attempt.difficulty_breakdown) ? attempt.difficulty_breakdown : [];

  const totalQs = Math.max(
    1,
    review.length ||
      Number(attempt.correct_count || 0) +
        Number(attempt.wrong_count || 0) +
        Number(attempt.partial_count || 0) +
        Number(attempt.skipped_count || 0)
  );
  const scorePct =
    Number(attempt.max_marks || 0) > 0
      ? Math.max(0, Math.min(100, Math.round((Number(attempt.score || 0) / Number(attempt.max_marks)) * 100)))
      : 0;

  const totalExamLimitSec = Math.max(60, Number(attempt.duration_minutes || 60) * 60);
  const totalTimeSec = Number(ta.totalTime?.seconds ?? attempt.time_spent_seconds ?? 0);
  const totalTimePct = Math.min(100, Math.round((totalTimeSec / totalExamLimitSec) * 100));

  const timeBaseSec = Math.max(1, correctSec + wrongSec + skippedSec || totalTimeSec || totalExamLimitSec);
  const attemptedSec = Number(ta.attemptedTime?.seconds ?? correctSec + wrongSec);
  const totalTimeFormatted = ta.totalTime?.formatted || attempt.total_time_parts?.formatted || "0m 0s";

  const normalizedTopicRows = useMemo(() => {
    const raw =
      topicViewMode === "chapter" && Array.isArray(attempt.chapter_breakdown) && attempt.chapter_breakdown.length > 0
        ? attempt.chapter_breakdown
        : topicStats.length > 0
          ? topicStats
          : Array.isArray(attempt.topic_breakdown)
            ? attempt.topic_breakdown
            : [];

    const mapped = raw.map((item) => {
      const totalQ = Number(item.total_questions ?? item.total ?? 0);
      const correct = Number(item.correct_count ?? item.correct ?? 0);
      const partial = Number(item.partial_count ?? item.partial ?? 0);
      const wrong = Number(item.wrong_count ?? item.wrong ?? 0);
      const skipped = Number(item.skipped_count ?? item.skipped ?? Math.max(0, totalQ - correct - partial - wrong));
      const attempted = correct + partial + wrong;
      const acc = attempted > 0 ? Math.round(Number(item.accuracy_pct ?? item.accuracyPct ?? (correct / attempted) * 100)) : 0;
      const status =
        attempted === 0 ? "unattempted" : acc >= 75 ? "strong" : acc >= 45 ? "average" : "weak";
      const marks = Number(item.marks_obtained ?? item.marks ?? 0);
      const maxMarks = Number(item.max_marks ?? item.maxMarks ?? totalQ * 4);
      const timeSec = Number(item.total_time_seconds ?? item.timeSeconds ?? 0);
      const timeFmt =
        item.total_time_parts?.formatted ||
        item.timeFormatted ||
        `${Math.floor(timeSec / 60)}m ${timeSec % 60}s`;
      const sharePct = totalQs > 0 ? Math.round((totalQ / totalQs) * 100) : 0;

      return {
        key: `${item.subject || ""}-${item.chapter || ""}-${item.topic || ""}`,
        subject: item.subject || "Physics",
        chapter: item.chapter || "",
        title:
          topicViewMode === "chapter"
            ? item.chapter || item.subject || "General"
            : item.topic || item.chapter || item.subject || "General",
        totalQ,
        correct,
        partial,
        wrong,
        skipped,
        acc,
        status,
        marks,
        maxMarks,
        timeFmt,
        overtime: Number(item.overtime_count ?? item.overtimeCount ?? 0),
        sharePct,
      };
    });

    const rankWeight = { strong: 0, average: 1, weak: 2, unattempted: 3 };
    return mapped.sort((a, b) => b.totalQ - a.totalQ || rankWeight[a.status] - rankWeight[b.status] || b.acc - a.acc);
  }, [topicStats, attempt.chapter_breakdown, attempt.topic_breakdown, topicViewMode, totalQs]);

  const topicSubjectTabs = useMemo(() => {
    const order = ["Physics", "Chemistry", "Mathematics", "Maths"];
    const map = new Map();
    for (const r of normalizedTopicRows) {
      const sub = r.subject || "General";
      if (!map.has(sub)) map.set(sub, { subject: sub, topics: 0, questions: 0 });
      const entry = map.get(sub);
      entry.topics += 1;
      entry.questions += r.totalQ;
    }
    return Array.from(map.values()).sort((a, b) => {
      const ia = order.findIndex((o) => o.toLowerCase() === a.subject.toLowerCase());
      const ib = order.findIndex((o) => o.toLowerCase() === b.subject.toLowerCase());
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.subject.localeCompare(b.subject);
    });
  }, [normalizedTopicRows]);

  const activeTopicSubject =
    topicSubjectFilter === "__ALL__" || topicSubjectTabs.some((t) => t.subject === topicSubjectFilter)
      ? topicSubjectFilter
      : topicSubjectTabs[0]?.subject || "__ALL__";

  const subjectTopicRows = useMemo(
    () =>
      activeTopicSubject === "__ALL__"
        ? normalizedTopicRows
        : normalizedTopicRows.filter((r) => r.subject === activeTopicSubject),
    [normalizedTopicRows, activeTopicSubject]
  );

  const subjectTotalQs = useMemo(
    () => subjectTopicRows.reduce((acc, r) => acc + Number(r.totalQ || 0), 0),
    [subjectTopicRows]
  );

  const strengthCounts = useMemo(() => {
    const counts = { strong: 0, average: 0, weak: 0, unattempted: 0 };
    for (const r of subjectTopicRows) counts[r.status] = (counts[r.status] || 0) + 1;
    return counts;
  }, [subjectTopicRows]);

  const visibleTopicRows = useMemo(
    () =>
      strengthFilter === "all"
        ? subjectTopicRows
        : subjectTopicRows.filter((r) => r.status === strengthFilter),
    [subjectTopicRows, strengthFilter]
  );

  const weakTopics = useMemo(
    () => normalizedTopicRows.filter((t) => t.status === "weak").map((t) => t.title),
    [normalizedTopicRows]
  );

  const strongTopics = useMemo(
    () => normalizedTopicRows.filter((t) => t.status === "strong").map((t) => t.title),
    [normalizedTopicRows]
  );

  const insights = useMemo(() => {
    const list = [];
    const acc = Math.round(Number(attempt.accuracy_pct || 0));
    if (acc >= 75) {
      list.push(`Strong attempt! Your overall accuracy is ${acc}% (${scorePct}% score).`);
    } else if (acc >= 45) {
      list.push(`Decent foundation (${acc}% accuracy). Tightening silly mistakes will boost your rank.`);
    } else {
      list.push(`Your current accuracy is ${acc}%. Focus on attempting high-confidence questions first.`);
    }

    if (strongTopics.length > 0) {
      list.push(`Strong areas: ${strongTopics.slice(0, 3).join(", ")}.`);
    }
    if (weakTopics.length > 0) {
      list.push(`Focus more on ${weakTopics.slice(0, 3).join(", ")} in your Mistake Notebook.`);
    } else if (normalizedTopicRows.length > 0) {
      list.push("Balanced topic accuracy across this test — push speed on Moderate & Hard problems.");
    }

    if (Number(ta.wastedSkipCount || 0) > 0) {
      list.push(`Avoid spending excess time before skipping (${ta.wastedSkipCount} overtime skip${ta.wastedSkipCount > 1 ? "s" : ""}).`);
    } else {
      list.push("Keep practicing timed mocks consistently to maintain accuracy under exam pressure.");
    }
    return list;
  }, [attempt.accuracy_pct, scorePct, strongTopics, weakTopics, normalizedTopicRows.length, ta.wastedSkipCount]);

  const reviewSubjectTabs = useMemo(() => {
    const order = ["Physics", "Chemistry", "Mathematics", "Maths"];
    const map = new Map();
    for (const item of review) {
      const sub = item.subject || "General";
      map.set(sub, (map.get(sub) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([subject, count]) => ({ subject, count }))
      .sort((a, b) => {
        const ia = order.findIndex((o) => o.toLowerCase() === a.subject.toLowerCase());
        const ib = order.findIndex((o) => o.toLowerCase() === b.subject.toLowerCase());
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.subject.localeCompare(b.subject);
      });
  }, [review]);

  const activeReviewSubject =
    reviewSubjectFilter === "__ALL__" || reviewSubjectTabs.some((t) => t.subject === reviewSubjectFilter)
      ? reviewSubjectFilter
      : "__ALL__";

  const matchesOutcome = (item) => {
    const out = item.attempt_answer?.outcome || "skipped";
    if (filter === "wrong") return out === "wrong" || out === "partial";
    if (filter === "correct") return out === "correct";
    if (filter === "skipped") return out === "skipped";
    return true;
  };

  const quickGridReview = review.filter(matchesOutcome);

  const subjectScopedReview =
    activeReviewSubject === "__ALL__"
      ? review
      : review.filter((item) => (item.subject || "General") === activeReviewSubject);

  const filteredReview = subjectScopedReview.filter(matchesOutcome);

  const reviewOutcomeCounts = useMemo(() => {
    let wrong = 0;
    let correct = 0;
    let skipped = 0;
    for (const item of subjectScopedReview) {
      const out = item.attempt_answer?.outcome || "skipped";
      if (out === "wrong" || out === "partial") wrong += 1;
      else if (out === "correct") correct += 1;
      else skipped += 1;
    }
    return { all: subjectScopedReview.length, wrong, correct, skipped };
  }, [subjectScopedReview]);

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const scrollToQuestion = (q) => {
    if (activeReviewSubject !== "__ALL__" && (q.subject || "General") !== activeReviewSubject) {
      setReviewSubjectFilter(q.subject || "__ALL__");
      setTimeout(() => scrollToSection(`cbt-qrev-${q.id}`), 50);
    } else {
      scrollToSection(`cbt-qrev-${q.id}`);
    }
  };

  const handleReflectionSave = async (e) => {
    e.preventDefault();
    if (!onSaveReflection) return;
    setSavingRefl(true);
    setReflSaved(false);
    try {
      await onSaveReflection(attempt.id, {
        self_reflection: reflection,
        self_rated_confidence: confidence,
      });
      setReflSaved(true);
    } finally {
      setSavingRefl(false);
    }
  };

  const handleMentorReviewSubmit = async (e) => {
    e?.preventDefault?.();
    if (!onSaveMentorReview) return;
    setSavingMentor(true);
    setMentorSaved(false);
    try {
      const question_remarks = Object.entries(qRemarks)
        .filter(([, remark]) => String(remark || "").trim() !== "")
        .map(([question_id, remark]) => ({ question_id, remark: String(remark).trim() }));
      await onSaveMentorReview(attempt.id, {
        mentor_feedback: mentorFb,
        question_remarks,
      });
      setMentorSaved(true);
    } finally {
      setSavingMentor(false);
    }
  };

  const handleTagChange = async (qId, patch) => {
    setSavingQid(qId);
    try {
      await onAnnotateAnswer(attempt.id, qId, patch);
    } finally {
      setSavingQid("");
    }
  };

  return (
    <div className="cbt-an-shell">
      {/* Top IIT Roorkee Hero Report Header matching Mockup */}
      <div className="cbt-hero-banner" style={{ minHeight: 112 }}>
        <div style={{ position: "relative", zIndex: 2, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
            <button
              type="button"
              onClick={onBack}
              style={{
                background: "none",
                border: "none",
                padding: 0,
                color: "#475569",
                fontSize: 12.5,
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                cursor: "pointer",
              }}
            >
              <ArrowLeft size={14} /> {mentorMode ? "Back to Mentee CBT List" : "Back to Test Dashboard"}
            </button>
            {typeof onExportPdf === "function" && (
              <button
                type="button"
                onClick={onExportPdf}
                disabled={exportingPdf}
                style={{
                  background: "#fff7ed",
                  border: "1px solid #f97316",
                  borderRadius: 9,
                  padding: "6px 12px",
                  color: "#c2410c",
                  fontSize: 12.5,
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  cursor: exportingPdf ? "not-allowed" : "pointer",
                  opacity: exportingPdf ? 0.7 : 1,
                }}
              >
                {exportingPdf ? <Loader2 size={13} className="cbt-spin" /> : <Download size={13} />}
                {exportingPdf ? "Exporting PDF..." : "Export Analysis (PDF)"}
              </button>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span
              style={{
                width: 28,
                height: 28,
                borderRadius: 999,
                background: "#16a34a",
                color: "#ffffff",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Check size={16} strokeWidth={3} />
            </span>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: "#0f2447", letterSpacing: "-0.02em" }}>
              Test Analysis &amp; Performance Report
            </h1>
          </div>
          <div style={{ fontSize: 13.5, color: "#475569", fontWeight: 600, marginTop: 4 }}>
            {attempt.test_title || "CBT Mock Test"} · Attempt #{attempt.attempt_number || 1}
          </div>
        </div>

        <img
          src="/IITroorkee.png"
          alt="IIT Roorkee Campus"
          className="cbt-hero-iitr-img"
        />

        <div
          style={{
            position: "relative",
            zIndex: 2,
            background: "#dcfce7",
            border: "1px solid #bbf7d0",
            borderRadius: 10,
            padding: "8px 14px",
            textAlign: "right",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 13, fontWeight: 800, color: "#15803d" }}>
            <CheckCircle2 size={15} /> Test Completed
          </div>
          <div style={{ fontSize: 11.5, color: "#334155", fontWeight: 600, marginTop: 2 }}>
            {attempt.submitted_at ? new Date(attempt.submitted_at).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : ""}
          </div>
        </div>
      </div>

      {/* 4-Column Connected KPI Strip (Score + Ring | Accuracy | Time Taken Circle | Rank) */}
      <div className="cbt-an-kpi-strip">
        {/* 1. Your Score */}
        <div className="cbt-an-kpi-cell">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "#475569", fontWeight: 700 }}>
              <Trophy size={15} color="#ca8a04" /> Your Score
            </div>
            <div style={{ fontSize: 25, fontWeight: 800, color: "#0f172a", marginTop: 3 }}>
              {attempt.score} <span style={{ fontSize: 14, color: "#64748b", fontWeight: 700 }}>/ {attempt.max_marks}</span>
            </div>
          </div>
          <CircularRing pct={scorePct} color="#16a34a" size={64} stroke={6} centerText={`${scorePct}%`} />
        </div>

        {/* 2. Accuracy */}
        <div className="cbt-an-kpi-cell">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "#475569", fontWeight: 700 }}>
              <Target size={15} color="#e11d48" /> Accuracy
            </div>
            <div style={{ fontSize: 25, fontWeight: 800, color: "#0f172a", marginTop: 3 }}>
              {Math.round(Number(attempt.accuracy_pct || 0))}%
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b", fontWeight: 600, marginTop: 2 }}>
              ({attempt.correct_count || 0} / {totalQs} Correct)
            </div>
          </div>
        </div>

        {/* 3. Time Taken (Circular Graph) */}
        <div className="cbt-an-kpi-cell">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "#475569", fontWeight: 700 }}>
              <Clock size={15} color="#2563eb" /> Time Taken
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#0f172a", marginTop: 3 }}>
              {ta.totalTime?.formatted || attempt.total_time_parts?.formatted || "0m 0s"}
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b", fontWeight: 600, marginTop: 2 }}>
              of {attempt.duration_minutes || 180} min ({totalTimePct}%)
            </div>
          </div>
          <CircularRing
            pct={totalTimePct}
            color="#2563eb"
            size={64}
            stroke={6}
            centerText={`${totalTimePct}%`}
          />
        </div>

        {/* 4. Rank (ONLY for full-syllabus JEE Main / JEE Advanced Predictor — no 1,2,3 cohort rank) */}
        <div className="cbt-an-kpi-cell">
          {showRankAndPercentile ? (
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "#475569", fontWeight: 700 }}>
                <Trophy size={15} color="#f59e0b" /> {attempt.exam_mode === "jee_advanced" ? "JEE Adv Predicted Rank" : "JEE Main Predicted Rank"}
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, color: "#0f172a", marginTop: 3 }}>
                {attempt.predicted_rank?.crl
                  ? `AIR ~${Number(attempt.predicted_rank.crl).toLocaleString("en-IN")}`
                  : `${attempt.percentile}%ile`}
              </div>
              <div style={{ fontSize: 11.5, color: "#1d4ed8", fontWeight: 700, marginTop: 2 }}>
                {attempt.percentile}%ile · {attempt.exam_mode === "jee_advanced" ? "out of 1,80,000" : "out of 14,00,000"}
              </div>
            </div>
          ) : (
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "#475569", fontWeight: 700 }}>
                <TrendingUp size={15} color="#2563eb" /> Test Mode
              </div>
              <div style={{ fontSize: 18, fontWeight: 800, color: "#0f2447", marginTop: 4 }}>
                {attempt.category === "full" ? "Full Practice" : "Chapter Practice"}
              </div>
              <div style={{ fontSize: 11.5, color: "#64748b", fontWeight: 600, marginTop: 2 }}>
                Rank shown on JEE Full Tests
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Full-Width Showcase: Topic-Wise Strength & Question Distribution */}
      <div className="cbt-an-card">
        <div className="cbt-an-navy-head">
          <div style={{ display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
            <span>Topic-Wise Strength &amp; Question Distribution</span>
            <span style={{ fontSize: 11.5, fontWeight: 600, background: "rgba(255,255,255,0.14)", padding: "2px 9px", borderRadius: 999 }}>
              {subjectTopicRows.length} {topicViewMode === "chapter" ? "Chapters" : "Topics"} · {subjectTotalQs || totalQs} Questions
            </span>
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[
              { id: "topic", label: "By Topic" },
              { id: "chapter", label: "By Chapter" },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                  setTopicViewMode(mode.id);
                  setStrengthFilter("all");
                }}
                style={{
                  padding: "4px 10px",
                  borderRadius: 999,
                  border: "none",
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: "pointer",
                  background: topicViewMode === mode.id ? "#ff693d" : "rgba(255,255,255,0.14)",
                  color: "#ffffff",
                }}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        {/* Subject Switcher: Physics / Chemistry / Mathematics / All */}
        {topicSubjectTabs.length > 0 && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
              padding: "11px 16px 0",
            }}
          >
            {topicSubjectTabs.map((tab) => {
              const active = activeTopicSubject === tab.subject;
              return (
                <button
                  key={tab.subject}
                  type="button"
                  onClick={() => {
                    setTopicSubjectFilter(tab.subject);
                    setStrengthFilter("all");
                  }}
                  style={{
                    padding: "6px 13px",
                    borderRadius: 999,
                    border: `1.5px solid ${active ? "#1d4ed8" : "#cbd5e1"}`,
                    background: active ? "#1d4ed8" : "#f8fafc",
                    color: active ? "#ffffff" : "#0f2447",
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {tab.subject} ({tab.questions} Qs)
                </button>
              );
            })}
            {topicSubjectTabs.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setTopicSubjectFilter("__ALL__");
                  setStrengthFilter("all");
                }}
                style={{
                  padding: "6px 13px",
                  borderRadius: 999,
                  border: `1.5px solid ${activeTopicSubject === "__ALL__" ? "#0f2447" : "#cbd5e1"}`,
                  background: activeTopicSubject === "__ALL__" ? "#0f2447" : "#ffffff",
                  color: activeTopicSubject === "__ALL__" ? "#ffffff" : "#475569",
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                All ({totalQs} Qs)
              </button>
            )}
          </div>
        )}

        {/* 4-Box Strongness Summary Filter Strip */}
        <div className="cbt-an-strength-strip">
          {[
            { id: "strong", title: "Strong (≥75%)", count: strengthCounts.strong, bg: "#f0fdf4", border: "#bbf7d0", color: "#15803d" },
            { id: "average", title: "Moderate (45–74%)", count: strengthCounts.average, bg: "#eff6ff", border: "#bfdbfe", color: "#1d4ed8" },
            { id: "weak", title: "Weak (<45%)", count: strengthCounts.weak, bg: "#fef2f2", border: "#fecaca", color: "#b91c1c" },
            { id: "unattempted", title: "Unattempted", count: strengthCounts.unattempted, bg: "#f8fafc", border: "#cbd5e1", color: "#475569" },
          ].map((box) => {
            const active = strengthFilter === box.id;
            return (
              <button
                key={box.id}
                type="button"
                onClick={() => setStrengthFilter(active ? "all" : box.id)}
                className="cbt-an-strength-box"
                style={{
                  background: box.bg,
                  borderColor: active ? box.color : box.border,
                  boxShadow: active ? `0 0 0 2px ${box.color}33` : "none",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 700, color: box.color }}>{box.title}</span>
                <strong style={{ fontSize: 16, fontWeight: 800, color: "#0f172a" }}>{box.count}</strong>
              </button>
            );
          })}
        </div>

        {visibleTopicRows.length === 0 ? (
          <div style={{ padding: "18px 16px", color: "#64748b", fontSize: 13 }}>
            No {strengthFilter === "all" ? "" : strengthFilter} {topicViewMode}s recorded in this test.{" "}
            {strengthFilter !== "all" && (
              <button
                type="button"
                onClick={() => setStrengthFilter("all")}
                style={{ background: "none", border: "none", color: "#2563eb", fontWeight: 700, cursor: "pointer", padding: 0 }}
              >
                Show all
              </button>
            )}
          </div>
        ) : (
          <div className="cbt-an-topic-grid">
            {visibleTopicRows.map((t) => {
              const meta = STRENGTH_META[t.status] || STRENGTH_META.average;
              const tot = Math.max(1, t.totalQ);
              const cPct = (t.correct / tot) * 100;
              const pPct = (t.partial / tot) * 100;
              const wPct = (t.wrong / tot) * 100;
              const sPct = (t.skipped / tot) * 100;

              return (
                <div key={t.key} className="cbt-an-topic-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: 14, color: "#0f172a", lineHeight: 1.3 }}>
                        {t.title}
                      </div>
                      <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                        {t.subject}
                        {topicViewMode === "topic" && t.chapter ? ` · ${t.chapter}` : ""}
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0, flexWrap: "wrap", justifyContent: "flex-end" }}>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 800,
                          padding: "3px 8px",
                          borderRadius: 999,
                          background: "#0f2447",
                          color: "#ffffff",
                        }}
                        title={`${t.sharePct}% of total test questions`}
                      >
                        {t.totalQ} Q{t.totalQ === 1 ? "" : "s"} Came ({t.sharePct}%)
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          padding: "3px 8px",
                          borderRadius: 999,
                          background: meta.bg,
                          color: meta.text,
                          border: `1px solid ${meta.border}`,
                        }}
                      >
                        {meta.label}
                      </span>
                    </div>
                  </div>

                  {/* Proportional Correct / Wrong / Skipped Progress Bar */}
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div
                      style={{
                        flex: 1,
                        height: 9,
                        borderRadius: 999,
                        background: "#e2e8f0",
                        overflow: "hidden",
                        display: "flex",
                      }}
                      title={`${t.correct} Correct · ${t.wrong} Wrong · ${t.skipped} Skipped`}
                    >
                      {cPct > 0 && <div style={{ width: `${cPct}%`, background: "#16a34a" }} />}
                      {pPct > 0 && <div style={{ width: `${pPct}%`, background: "#3b82f6" }} />}
                      {wPct > 0 && <div style={{ width: `${wPct}%`, background: "#ef4444" }} />}
                      {sPct > 0 && <div style={{ width: `${sPct}%`, background: "#cbd5e1" }} />}
                    </div>
                    <strong style={{ fontSize: 13, color: meta.text, minWidth: 40, textAlign: "right" }}>
                      {t.status === "unattempted" ? "—" : `${t.acc}%`}
                    </strong>
                  </div>

                  {/* Compact Bottom Stats */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, fontSize: 11.5, color: "#475569", fontWeight: 600 }}>
                    <span>
                      <strong style={{ color: "#15803d" }}>{t.correct} Correct</strong> ·{" "}
                      <strong style={{ color: "#dc2626" }}>{t.wrong} Wrong</strong> ·{" "}
                      <span>{t.skipped} Skipped</span>
                    </span>
                    <span>
                      Marks: <strong style={{ color: "#0f172a" }}>{t.marks}/{t.maxMarks}</strong> · Time:{" "}
                      <strong style={{ color: "#0f172a" }}>{t.timeFmt}</strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Row 1: Two Circular Pie Graphs Side-by-Side (Answer Breakdown + 3-Color Time Pie Graph) */}
      <div className="cbt-tables-2col">
        {/* Left: Answer Breakdown Circular Donut */}
        <div className="cbt-an-card">
          <div className="cbt-an-navy-head">
            <span>Your Answer Breakdown</span>
            <span style={{ fontSize: 12, fontWeight: 500, color: "#cbd5e1" }}>
              +{chg.wrong_to_right || 0} fixed / -{chg.right_to_wrong || 0} lost
            </span>
          </div>
          <div
            style={{
              padding: "22px 22px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-around",
              flexWrap: "wrap",
              gap: 20,
            }}
          >
            <AnswerBreakdownDonut
              correct={Number(attempt.correct_count || 0)}
              wrong={Number(attempt.wrong_count || 0) + Number(attempt.partial_count || 0)}
              skipped={Number(attempt.skipped_count || 0)}
              accuracyPct={attempt.accuracy_pct}
            />

            <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 170 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, fontSize: 14 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#334155", fontWeight: 600 }}>
                  <span style={{ width: 11, height: 11, borderRadius: 999, background: "#16a34a" }} /> Correct
                </span>
                <strong style={{ fontSize: 15, color: "#0f172a" }}>{attempt.correct_count || 0}</strong>
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, fontSize: 14 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#334155", fontWeight: 600 }}>
                  <span style={{ width: 11, height: 11, borderRadius: 999, background: "#ef4444" }} /> Incorrect
                </span>
                <strong style={{ fontSize: 15, color: "#0f172a" }}>
                  {Number(attempt.wrong_count || 0) + Number(attempt.partial_count || 0)}
                </strong>
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, fontSize: 14 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#334155", fontWeight: 600 }}>
                  <span style={{ width: 11, height: 11, borderRadius: 999, background: "#cbd5e1" }} /> Unattempted
                </span>
                <strong style={{ fontSize: 15, color: "#0f172a" }}>{attempt.skipped_count || 0}</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Single 3-Color Circular Time Pie Graph */}
        <div className="cbt-an-card">
          <div className="cbt-an-navy-head">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <Clock size={16} color="#93c5fd" /> Time Distribution (Pie Graph)
            </span>
            <span style={{ fontSize: 12, fontWeight: 500, color: "#cbd5e1" }}>
              Avg/Q: {ta.avgTimePerQuestionFormatted || "0m 0s"}
            </span>
          </div>

          <div
            style={{
              padding: "20px 22px 14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-around",
              flexWrap: "wrap",
              gap: 18,
            }}
          >
            <TimeDistributionPie
              correctSec={correctSec}
              wrongSec={wrongSec}
              skippedSec={skippedSec}
              totalFormatted={totalTimeFormatted}
            />

            <div style={{ display: "flex", flexDirection: "column", gap: 11, minWidth: 205 }}>
              {[
                {
                  label: "Correct Questions",
                  color: "#16a34a",
                  time: ta.correctTime?.formatted || "0m 0s",
                  pct: Math.round((correctSec / timeBaseSec) * 100),
                  avg: ta.avgCorrectTimeFormatted || "0m 0s",
                },
                {
                  label: "Wrong Questions",
                  color: "#ef4444",
                  time: ta.wrongTime?.formatted || "0m 0s",
                  pct: Math.round((wrongSec / timeBaseSec) * 100),
                  avg: ta.avgWrongTimeFormatted || "0m 0s",
                },
                {
                  label: "Unattempted Questions",
                  color: "#f59e0b",
                  time: ta.skippedTime?.formatted || "0m 0s",
                  pct: Math.round((skippedSec / timeBaseSec) * 100),
                  avg: ta.avgSkippedTimeFormatted || "0m 0s",
                },
              ].map((slice) => (
                <div key={slice.label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ width: 11, height: 11, borderRadius: 999, background: slice.color, flexShrink: 0 }} />
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0f172a" }}>{slice.label}</div>
                      <div style={{ fontSize: 11, color: "#64748b" }}>Avg/Q: {slice.avg}</div>
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#0f172a" }}>{slice.time}</div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: slice.color }}>
                      {Math.min(100, Math.max(0, slice.pct))}%
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div
            style={{
              margin: "0 16px 14px",
              padding: "8px 12px",
              borderRadius: 8,
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              display: "flex",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8,
              fontSize: 12,
              color: "#475569",
              fontWeight: 600,
            }}
          >
            <span>
              Attempted Time: <strong style={{ color: "#0f172a" }}>{ta.attemptedTime?.formatted || "0m 0s"}</strong>
            </span>
            <span>
              Fast Correct: <strong style={{ color: "#15803d" }}>{ta.fastCorrectCount || 0}</strong> · Overtime:{" "}
              <strong style={{ color: "#b45309" }}>{ta.overtimeCount || 0}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Row 2: Question Review Pill Grid + Key Insights (Matched Height + Scrollable Grid) */}
      <div className="cbt-tables-2col cbt-an-review-row">
        {/* Question Review Quick Grid matching Mockup */}
        <div className="cbt-an-card cbt-an-review-left">
          <div className="cbt-an-navy-head">
            <span>Question Review</span>
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
              {[
                { id: "all", label: "All Questions" },
                { id: "correct", label: "Correct" },
                { id: "wrong", label: "Incorrect" },
                { id: "skipped", label: "Unattempted" },
              ].map((f) => {
                const active = filter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    style={{
                      padding: "4px 9px",
                      borderRadius: 999,
                      border: "none",
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: "pointer",
                      background: active ? "#2563eb" : "rgba(255,255,255,0.14)",
                      color: "#ffffff",
                    }}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="cbt-an-qgrid-scroll">
            {quickGridReview.length === 0 ? (
              <div style={{ color: "#64748b", fontSize: 13 }}>No questions in this filter.</div>
            ) : (
              <div className="cbt-an-qgrid">
                {quickGridReview.map((q) => {
                  const out = q.attempt_answer?.outcome || "skipped";
                  return (
                    <button
                      key={q.id}
                      type="button"
                      className={`cbt-an-qpill cbt-an-qpill--${out}`}
                      onClick={() => scrollToQuestion(q)}
                      title={`Jump to Q${q.qno}`}
                    >
                      <span>{q.qno}</span>
                      {out === "correct" && <CheckCircle2 size={15} color="#16a34a" />}
                      {(out === "wrong" || out === "partial") && <XCircle size={15} color="#ef4444" />}
                      {out === "skipped" && (
                        <span style={{ width: 13, height: 13, borderRadius: 999, background: "#94a3b8", display: "inline-block" }} />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Key Insights Card matching Mockup */}
        <div className="cbt-an-insights-card">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, fontWeight: 800, color: "#0f2447", marginBottom: 12 }}>
              <Lightbulb size={19} color="#2563eb" />
              <span>Key Insights</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {insights.map((line, i) => (
                <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 9, fontSize: 13.5, color: "#1e293b", lineHeight: 1.45 }}>
                  <CheckCircle2 size={16} color="#16a34a" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{line}</span>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="cbt-btn"
            style={{ width: "fit-content", alignSelf: "center", marginTop: 4, fontWeight: 700 }}
            onClick={() => scrollToSection("cbt-detailed-solutions")}
          >
            <span>View Detailed Analysis</span>
            <ArrowDown size={14} />
          </button>
        </div>
      </div>

      {/* Subject-wise + Difficulty-wise Detailed Breakdown */}
      <div className="cbt-tables-2col">
        <div className="cbt-an-card">
          <div className="cbt-an-navy-head">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <TrendingUp size={15} color="#93c5fd" /> Subject-wise Performance
            </span>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="cbt-table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th>Score</th>
                  <th>Accuracy</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {subjects.map((s) => (
                  <tr key={s.subject}>
                    <td style={{ fontWeight: 700 }}>{s.subject}</td>
                    <td>{s.marks} / {s.maxMarks}</td>
                    <td>{s.accuracyPct}%</td>
                    <td>{s.timeFormatted || "0m 0s"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="cbt-an-card">
          <div className="cbt-an-navy-head">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <Target size={15} color="#93c5fd" /> Difficulty-wise Analysis
            </span>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="cbt-table">
              <thead>
                <tr>
                  <th>Difficulty</th>
                  <th>Correct / Wrong</th>
                  <th>Accuracy</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {diffs.map((d) => (
                  <tr key={d.difficulty}>
                    <td style={{ fontWeight: 700, textTransform: "capitalize" }}>{d.difficulty}</td>
                    <td>{d.correct} / {d.wrong}</td>
                    <td>{d.accuracyPct}%</td>
                    <td>{d.timeFormatted || "0m 0s"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Mentor Feedback & Post-Test Student Self-Reflection */}
      <div className="cbt-tables-2col">
        {mentorMode ? (
          <form className="cbt-an-card" onSubmit={handleMentorReviewSubmit} style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontWeight: 800, fontSize: 14.5, color: "#0f2447" }}>Mentor Review Feedback (Visible to Student)</div>
            <textarea
              rows={3}
              value={mentorFb}
              onChange={(e) => setMentorFb(e.target.value)}
              placeholder="Write actionable feedback on weak topics, speed, or silly mistakes..."
              style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}
            />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: 12, color: "#15803d", fontWeight: 600 }}>
                {mentorSaved ? "Feedback & question notes saved!" : ""}
              </span>
              <button type="submit" className="cbt-btn cbt-btn--success" disabled={savingMentor}>
                {savingMentor ? "Saving..." : "Save Mentor Review"}
              </button>
            </div>
          </form>
        ) : (
          <div className="cbt-an-card" style={{ padding: 18 }}>
            <div style={{ fontWeight: 800, fontSize: 14.5, color: "#0f2447", marginBottom: 8 }}>Mentor Review Feedback</div>
            <p style={{ margin: 0, fontSize: 13.5, color: attempt.mentor_feedback ? "#0f172a" : "#64748b", lineHeight: 1.55 }}>
              {attempt.mentor_feedback || "Your mentor hasn't added review feedback for this attempt yet."}
            </p>
          </div>
        )}

        {mentorMode ? (
          <div className="cbt-an-card" style={{ padding: 18 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontWeight: 800, fontSize: 14.5, color: "#0f2447" }}>Student Self-Analysis Reflection</span>
              {attempt.self_rated_confidence && (
                <span style={{ fontSize: 12, color: "#475569", fontWeight: 700 }}>
                  Confidence: {attempt.self_rated_confidence}/5
                </span>
              )}
            </div>
            <p style={{ margin: 0, fontSize: 13.5, color: attempt.self_reflection ? "#0f172a" : "#64748b", lineHeight: 1.55 }}>
              {attempt.self_reflection || "Student hasn't written a self-reflection for this attempt yet."}
            </p>
          </div>
        ) : (
          <form className="cbt-an-card" onSubmit={handleReflectionSave} style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontWeight: 800, fontSize: 14.5, color: "#0f2447" }}>Self-Analysis Reflection</span>
              <label style={{ fontSize: 12, color: "#475569", fontWeight: 600 }}>
                Confidence:{" "}
                <select
                  value={confidence}
                  onChange={(e) => setConfidence(Number(e.target.value))}
                  style={{ padding: "2px 6px", border: "1px solid #cbd5e1", borderRadius: 4 }}
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>{n}/5</option>
                  ))}
                </select>
              </label>
            </div>
            <textarea
              rows={2}
              value={reflection}
              onChange={(e) => setReflection(e.target.value)}
              placeholder="Write what went well, silly mistakes to avoid, and next test target..."
              style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}
            />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: 12, color: "#15803d", fontWeight: 600 }}>{reflSaved ? "Saved!" : ""}</span>
              <button type="submit" className="cbt-btn cbt-btn--primary" disabled={savingRefl}>
                {savingRefl ? "Saving..." : "Save Self-Analysis"}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Section F: Question-by-Question Review, Solutions & Mistake Tagging */}
      <div id="cbt-detailed-solutions" className="cbt-an-card">
        <div className="cbt-an-navy-head">
          <span>Question-by-Question Review &amp; Solutions ({filteredReview.length})</span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[
              { id: "all", label: `All (${reviewOutcomeCounts.all})` },
              { id: "wrong", label: `Wrong/Partial (${reviewOutcomeCounts.wrong})` },
              { id: "correct", label: `Correct (${reviewOutcomeCounts.correct})` },
              { id: "skipped", label: `Skipped (${reviewOutcomeCounts.skipped})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                style={{
                  padding: "4px 10px",
                  borderRadius: 999,
                  border: "none",
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: "pointer",
                  background: filter === f.id ? "#2563eb" : "rgba(255,255,255,0.14)",
                  color: "#ffffff",
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Subject Filter Tabs for Question Review: All / Physics / Chemistry / Mathematics */}
        {reviewSubjectTabs.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "12px 16px 0" }}>
            {reviewSubjectTabs.length > 1 && (
              <button
                type="button"
                onClick={() => setReviewSubjectFilter("__ALL__")}
                style={{
                  padding: "6px 13px",
                  borderRadius: 999,
                  border: `1.5px solid ${activeReviewSubject === "__ALL__" ? "#0f2447" : "#cbd5e1"}`,
                  background: activeReviewSubject === "__ALL__" ? "#0f2447" : "#ffffff",
                  color: activeReviewSubject === "__ALL__" ? "#ffffff" : "#475569",
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                All Subjects ({review.length})
              </button>
            )}
            {reviewSubjectTabs.map((tab) => {
              const active = activeReviewSubject === tab.subject;
              return (
                <button
                  key={tab.subject}
                  type="button"
                  onClick={() => setReviewSubjectFilter(tab.subject)}
                  style={{
                    padding: "6px 13px",
                    borderRadius: 999,
                    border: `1.5px solid ${active ? "#1d4ed8" : "#cbd5e1"}`,
                    background: active ? "#1d4ed8" : "#f8fafc",
                    color: active ? "#ffffff" : "#0f2447",
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {tab.subject} ({tab.count})
                </button>
              );
            })}
          </div>
        )}

        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
          {filteredReview.map((q) => {
            const ans = q.attempt_answer || {};
            const outcome = ans.outcome || "skipped";
            const hasSolution = Boolean(
              q.solution_latex ||
                q.solution_image_signed_url ||
                (Array.isArray(q.solution_images) && q.solution_images.some((i) => i.signed_url))
            );
            return (
              <div
                key={q.id}
                id={`cbt-qrev-${q.id}`}
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: 8,
                  padding: 16,
                  background: "#fcfcfd",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 800, fontSize: 14 }}>Q{q.qno}</span>
                    {outcome === "correct" && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 700, color: "#15803d", background: "#dcfce7", padding: "2px 8px", borderRadius: 4 }}>
                        <CheckCircle2 size={13} /> Correct (+{ans.awarded_marks})
                      </span>
                    )}
                    {(outcome === "wrong" || outcome === "partial") && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 700, color: "#b91c1c", background: "#fee2e2", padding: "2px 8px", borderRadius: 4 }}>
                        <XCircle size={13} /> {outcome === "partial" ? `Partial (+${ans.awarded_marks})` : `Wrong (${ans.awarded_marks})`}
                      </span>
                    )}
                    {outcome === "skipped" && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 700, color: "#475569", background: "#f1f5f9", padding: "2px 8px", borderRadius: 4 }}>
                        <HelpCircle size={13} /> Unattempted (0)
                      </span>
                    )}
                    <span style={{ fontSize: 12, color: "#475569", fontWeight: 600 }}>
                      {q.subject} · {q.topic || q.chapter} · {q.difficulty}
                    </span>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12.5, color: "#334155", fontWeight: 600 }}>
                    <span>Time: <strong>{ans.time_formatted || "0m 0s"}</strong></span>
                    {!mentorMode && (
                      <button
                        type="button"
                        className="cbt-btn"
                        style={{ padding: "4px 8px", fontSize: 12, background: ans.is_bookmarked ? "#eff6ff" : "#fff", color: ans.is_bookmarked ? "#1d4ed8" : "#475569" }}
                        onClick={() =>
                          handleTagChange(q.id, {
                            mistake_tag: ans.mistake_tag || "",
                            student_note: ans.student_note || "",
                            is_bookmarked: !ans.is_bookmarked,
                          })
                        }
                      >
                        <Bookmark size={13} /> {ans.is_bookmarked ? "Saved" : "Bookmark"}
                      </button>
                    )}
                  </div>
                </div>

                {q.prompt_latex ? (
                  <div style={{ fontSize: 14.5, lineHeight: 1.65 }}>
                    <MathText text={q.prompt_latex} />
                  </div>
                ) : null}

                {(() => {
                  const seenP = new Set();
                  const pImgs = [];
                  if (q.prompt_image_signed_url) {
                    seenP.add(q.prompt_image_url || q.prompt_image_signed_url);
                    pImgs.push({ signed_url: q.prompt_image_signed_url, alt: "Question diagram" });
                  }
                  if (Array.isArray(q.prompt_images)) {
                    for (const img of q.prompt_images) {
                      if (!img?.signed_url) continue;
                      const k = img.path || img.signed_url;
                      if (seenP.has(k)) continue;
                      seenP.add(k);
                      pImgs.push(img);
                    }
                  }
                  return pImgs.length > 0 ? (
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                      {pImgs.map((img, i) => (
                        <img key={i} src={img.signed_url} alt={img.alt || "Diagram"} style={{ maxHeight: 200, borderRadius: 6, border: "1px solid #e2e8f0" }} />
                      ))}
                    </div>
                  ) : null;
                })()}

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap", fontSize: 13, background: "#ffffff", padding: "9px 12px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                  <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
                    <span>Your Answer: <strong>{fmtAns(ans.answer_payload)}</strong></span>
                    <span style={{ color: "#15803d" }}>Correct Answer: <strong>{fmtAns(q.correct_answer)}</strong></span>
                  </div>

                  <div style={{ display: "flex", gap: 8, marginLeft: "auto", flexWrap: "wrap" }}>
                    {Array.isArray(q.options) && q.options.length > 0 && (
                      <button
                        type="button"
                        className="cbt-btn cbt-btn--coral"
                        style={{ padding: "5px 12px", fontSize: 12, fontWeight: 700, borderRadius: 6 }}
                        onClick={() =>
                          setVisibleOptionsMap((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                        }
                      >
                        {visibleOptionsMap[q.id] ? "Hide Options" : "Show Options"}
                      </button>
                    )}

                    {hasSolution && (
                      <button
                        type="button"
                        className="cbt-btn cbt-btn--primary"
                        style={{ padding: "5px 12px", fontSize: 12, fontWeight: 700, borderRadius: 6 }}
                        onClick={() =>
                          setVisibleSolutionsMap((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                        }
                      >
                        {visibleSolutionsMap[q.id] ? "Hide Solution" : "Show Solution"}
                      </button>
                    )}
                  </div>
                </div>

                {visibleOptionsMap[q.id] && Array.isArray(q.options) && q.options.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, background: "#ffffff", padding: "10px 12px", borderRadius: 6, border: "1px solid #fed7aa" }}>
                    {q.options.map((opt) => {
                      const optKey = String(opt.key || "").toUpperCase();
                      const corrKeys = Array.isArray(q.correct_answer)
                        ? q.correct_answer.map((x) => String(x).toUpperCase())
                        : [String(q.correct_answer || "").toUpperCase()];
                      const userKeys = Array.isArray(ans.answer_payload)
                        ? ans.answer_payload.map((x) => String(x).toUpperCase())
                        : ans.answer_payload != null
                          ? [String(ans.answer_payload).toUpperCase()]
                          : [];
                      const isCorrectOpt = corrKeys.includes(optKey);
                      const isSelectedOpt = userKeys.includes(optKey);

                      return (
                        <div
                          key={optKey}
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            gap: 10,
                            padding: "8px 10px",
                            borderRadius: 6,
                            border: `1px solid ${
                              isCorrectOpt ? "#86efac" : isSelectedOpt ? "#fecaca" : "#e2e8f0"
                            }`,
                            background: isCorrectOpt ? "#f0fdf4" : isSelectedOpt ? "#fef2f2" : "#f8fafc",
                            fontSize: 13.5,
                          }}
                        >
                          <strong style={{ minWidth: 20, color: isCorrectOpt ? "#15803d" : "#0f172a" }}>
                            {optKey}.
                          </strong>
                          <div style={{ flex: 1 }}>
                            {opt.text ? <MathText text={opt.text} /> : null}
                            {opt.signed_url ? (
                              <img
                                src={opt.signed_url}
                                alt={`Option ${optKey}`}
                                style={{ display: "block", marginTop: opt.text ? 6 : 0, maxHeight: 140, borderRadius: 4, border: "1px solid #e2e8f0" }}
                              />
                            ) : null}
                          </div>
                          {isCorrectOpt && (
                            <span style={{ fontSize: 11, fontWeight: 700, color: "#15803d" }}>Correct</span>
                          )}
                          {!isCorrectOpt && isSelectedOpt && (
                            <span style={{ fontSize: 11, fontWeight: 700, color: "#dc2626" }}>Your Pick</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {(() => {
                  const chosenKey = typeof ans.answer_payload === "string" ? ans.answer_payload.trim().toUpperCase() : "";
                  const wrongMap = q.wrong_answer_explanations && typeof q.wrong_answer_explanations === "object" ? q.wrong_answer_explanations : {};
                  const specificTrap =
                    (outcome === "wrong" && chosenKey && wrongMap[chosenKey]) ||
                    ((outcome === "wrong" || outcome === "skipped") && wrongMap.trap) ||
                    "";
                  return specificTrap ? (
                    <div style={{ background: "#fffbeb", padding: "8px 12px", borderRadius: 6, border: "1px solid #fde68a", fontSize: 12.5, color: "#92400e" }}>
                      <strong>Common Trap / Note:</strong> {specificTrap}
                    </div>
                  ) : null;
                })()}

                {visibleSolutionsMap[q.id] && hasSolution && (
                  <div style={{ background: "#f8fafc", padding: "10px 12px", borderRadius: 6, borderLeft: "3px solid #2563eb", fontSize: 13.5 }}>
                    <div style={{ fontWeight: 700, color: "#1d4ed8", fontSize: 12, marginBottom: 4 }}>SOLUTION</div>
                    {q.solution_latex && <MathText text={q.solution_latex} />}
                    {(() => {
                      const seenS = new Set();
                      const sImgs = [];
                      if (q.solution_image_signed_url) {
                        seenS.add(q.solution_image_url || q.solution_image_signed_url);
                        sImgs.push({ signed_url: q.solution_image_signed_url, alt: "Solution diagram" });
                      }
                      if (Array.isArray(q.solution_images)) {
                        for (const img of q.solution_images) {
                          if (!img?.signed_url) continue;
                          const k = img.path || img.signed_url;
                          if (seenS.has(k)) continue;
                          seenS.add(k);
                          sImgs.push(img);
                        }
                      }
                      return sImgs.map((img, i) => (
                        <img key={i} src={img.signed_url} alt={img.alt || "Solution diagram"} style={{ display: "block", marginTop: 8, maxHeight: 220, borderRadius: 6, border: "1px solid #e2e8f0" }} />
                      ));
                    })()}
                  </div>
                )}

                {mentorMode ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", paddingTop: 4 }}>
                    {ans.mistake_tag && (
                      <span style={{ fontSize: 12, fontWeight: 700, padding: "4px 9px", borderRadius: 6, background: "#fef3c7", color: "#92400e" }}>
                        Student Tag: {MISTAKE_TAGS.find((t) => t.value === ans.mistake_tag)?.label || ans.mistake_tag}
                      </span>
                    )}
                    <input
                      type="text"
                      placeholder="Add mentor note for this question..."
                      value={qRemarks[q.id] ?? ans.mentor_remark ?? ""}
                      onChange={(e) => setQRemarks((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      style={{ flex: 1, minWidth: 220, padding: "6px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12.5 }}
                    />
                    <button
                      type="button"
                      className="cbt-btn"
                      style={{ padding: "6px 10px", fontSize: 12 }}
                      disabled={savingMentor}
                      onClick={handleMentorReviewSubmit}
                    >
                      Save Note
                    </button>
                  </div>
                ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", paddingTop: 4 }}>
                    <select
                      value={ans.mistake_tag || ""}
                      disabled={savingQid === q.id}
                      onChange={(e) =>
                        handleTagChange(q.id, {
                          mistake_tag: e.target.value,
                          student_note: ans.student_note || "",
                          is_bookmarked: Boolean(ans.is_bookmarked),
                        })
                      }
                      style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12.5, background: "#fff" }}
                    >
                      {MISTAKE_TAGS.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                    {ans.mentor_remark && (
                      <span style={{ fontSize: 12.5, color: "#1d4ed8", background: "#eff6ff", padding: "4px 10px", borderRadius: 6 }}>
                        <strong>Mentor Note:</strong> {ans.mentor_remark}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
