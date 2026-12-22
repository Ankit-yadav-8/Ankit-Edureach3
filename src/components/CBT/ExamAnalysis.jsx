import React, { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  Bookmark,
  Check,
  CheckCircle2,
  Clock,
  HelpCircle,
  Lightbulb,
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

export default function ExamAnalysis({
  analysis,
  onBack,
  onAnnotateAnswer,
  onSaveReflection,
  mentorMode = false,
  onSaveMentorReview,
}) {
  const { attempt = {}, topicStats = [], review = [] } = analysis || {};
  const [filter, setFilter] = useState("all"); // all | wrong | correct | skipped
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

  const showRankAndPercentile =
    attempt.category === "full" &&
    (attempt.exam_mode === "jee_main" || attempt.exam_mode === "jee_advanced") &&
    attempt.percentile != null;

  const ta = attempt.time_analytics || {};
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

  const timeBaseSec = Math.max(1, totalTimeSec || totalExamLimitSec);
  const attemptedSec = Number(ta.attemptedTime?.seconds || 0);
  const correctSec = Number(ta.correctTime?.seconds || 0);
  const wrongSec = Number(ta.wrongTime?.seconds || 0);
  const skippedSec = Number(ta.skippedTime?.seconds || 0);

  const weakTopics = useMemo(
    () => topicStats.filter((t) => Number(t.accuracy_pct || 0) < 60).map((t) => t.topic || t.chapter),
    [topicStats]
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

    if (weakTopics.length > 0) {
      list.push(`Focus more on ${weakTopics.slice(0, 3).join(", ")} in your Mistake Notebook.`);
    } else if (topicStats.length > 0) {
      list.push("Balanced topic accuracy across this test — push speed on Moderate & Hard problems.");
    }

    if (Number(ta.wastedSkipCount || 0) > 0) {
      list.push(`Avoid spending excess time before skipping (${ta.wastedSkipCount} overtime skip${ta.wastedSkipCount > 1 ? "s" : ""}).`);
    } else {
      list.push("Keep practicing timed mocks consistently to maintain accuracy under exam pressure.");
    }
    return list;
  }, [attempt.accuracy_pct, scorePct, weakTopics, topicStats.length, ta.wastedSkipCount]);

  const filteredReview = review.filter((item) => {
    const out = item.attempt_answer?.outcome || "skipped";
    if (filter === "wrong") return out === "wrong" || out === "partial";
    if (filter === "correct") return out === "correct";
    if (filter === "skipped") return out === "skipped";
    return true;
  });

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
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
              marginBottom: 8,
            }}
          >
            <ArrowLeft size={14} /> {mentorMode ? "Back to Mentee CBT List" : "Back to Test Dashboard"}
          </button>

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
            {attempt.test_avg_score != null ? (
              <div style={{ fontSize: 11.5, color: "#15803d", fontWeight: 600, marginTop: 2 }}>
                Avg: {attempt.test_avg_score} · Top: {attempt.test_top_score}
              </div>
            ) : null}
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

        {/* 4. Rank (ONLY for full-syllabus JEE Main / JEE Advanced tests) */}
        <div className="cbt-an-kpi-cell">
          {showRankAndPercentile ? (
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "#475569", fontWeight: 700 }}>
                <Trophy size={15} color="#f59e0b" /> Rank
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: "#0f172a", marginTop: 3 }}>
                #{attempt.cohort_rank || 1}{" "}
                <span style={{ fontSize: 14, color: "#64748b", fontWeight: 700 }}>
                  / {attempt.test_total_attempts || 1}
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: "#1d4ed8", fontWeight: 700, marginTop: 2 }}>
                {attempt.percentile}%ile Percentile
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

      {/* Row 1: Topic-Wise Performance Bars + Answer Breakdown Circular Donut */}
      <div className="cbt-tables-2col">
        {/* Topic-Wise Performance */}
        <div className="cbt-an-card">
          <div className="cbt-an-navy-head">
            <span>Topic-Wise Performance</span>
            <span style={{ fontSize: 12, fontWeight: 500, color: "#cbd5e1" }}>
              {topicStats.length} Topic{topicStats.length === 1 ? "" : "s"}
            </span>
          </div>
          <div style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 13 }}>
            {topicStats.length === 0 ? (
              <div style={{ color: "#64748b", fontSize: 13 }}>No topic breakdown recorded.</div>
            ) : (
              topicStats.map((t) => {
                const acc = Math.max(0, Math.min(100, Math.round(Number(t.accuracy_pct || 0))));
                const barColor = acc >= 75 ? "#16a34a" : acc >= 45 ? "#2563eb" : "#f97316";
                return (
                  <div key={`${t.subject}-${t.chapter}-${t.topic}`} className="cbt-an-topic-row">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {t.topic || t.chapter || t.subject}
                      </div>
                      <div style={{ fontSize: 11, color: "#64748b" }}>
                        {t.correct_count}C · {t.wrong_count}W · {t.skipped_count}S · {t.total_time_parts?.formatted || "0m 0s"}
                      </div>
                    </div>

                    <div className="cbt-an-topic-bar-wrap" style={{ width: "100%", height: 9, background: "#f1f5f9", borderRadius: 999, overflow: "hidden" }}>
                      <div
                        style={{
                          width: `${Math.max(acc > 0 ? 4 : 0, acc)}%`,
                          height: "100%",
                          background: barColor,
                          borderRadius: 999,
                          transition: "width 0.4s ease",
                        }}
                      />
                    </div>

                    <div style={{ fontWeight: 800, color: "#0f172a", minWidth: 42, textAlign: "right" }}>
                      {acc}%
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Your Answer Breakdown Circular Donut */}
        <div className="cbt-an-card">
          <div className="cbt-an-navy-head">
            <span>Your Answer Breakdown</span>
            <span style={{ fontSize: 12, fontWeight: 500, color: "#cbd5e1" }}>
              +{chg.wrong_to_right || 0} fixed / -{chg.right_to_wrong || 0} lost
            </span>
          </div>
          <div
            style={{
              padding: "20px 22px",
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

            <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 165 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, fontSize: 14 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#334155", fontWeight: 600 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 999, background: "#16a34a" }} /> Correct
                </span>
                <strong style={{ fontSize: 15, color: "#0f172a" }}>{attempt.correct_count || 0}</strong>
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, fontSize: 14 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#334155", fontWeight: 600 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 999, background: "#ef4444" }} /> Incorrect
                </span>
                <strong style={{ fontSize: 15, color: "#0f172a" }}>
                  {Number(attempt.wrong_count || 0) + Number(attempt.partial_count || 0)}
                </strong>
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, fontSize: 14 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#334155", fontWeight: 600 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 999, background: "#cbd5e1" }} /> Unattempted
                </span>
                <strong style={{ fontSize: 15, color: "#0f172a" }}>{attempt.skipped_count || 0}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Time Management Breakdown in Circular Graphs (Exact 4 Labels, Minutes & Seconds) */}
      <div className="cbt-an-card">
        <div className="cbt-an-navy-head">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <Clock size={16} color="#93c5fd" /> Time Management Breakdown (Minutes &amp; Seconds)
          </span>
          <span style={{ fontSize: 12, fontWeight: 500, color: "#cbd5e1" }}>
            Avg per Q: {ta.avgTimePerQuestionFormatted || "0m 0s"}
          </span>
        </div>

        <div className="cbt-info-grid-4" style={{ padding: 16 }}>
          {[
            {
              title: "Total Time on Attempted Questions",
              formatted: ta.attemptedTime?.formatted || "0m 0s",
              avg: `Avg/Q: ${ta.avgAttemptedTimeFormatted || "0m 0s"}`,
              pct: Math.round((attemptedSec / timeBaseSec) * 100),
              color: "#2563eb",
              bg: "#f8fafc",
              border: "#e2e8f0",
            },
            {
              title: "Total Time on Correct Questions",
              formatted: ta.correctTime?.formatted || "0m 0s",
              avg: `Avg/Q: ${ta.avgCorrectTimeFormatted || "0m 0s"}`,
              pct: Math.round((correctSec / timeBaseSec) * 100),
              color: "#16a34a",
              bg: "#f0fdf4",
              border: "#bbf7d0",
            },
            {
              title: "Total Time on Wrong Questions",
              formatted: ta.wrongTime?.formatted || "0m 0s",
              avg: `Avg/Q: ${ta.avgWrongTimeFormatted || "0m 0s"}`,
              pct: Math.round((wrongSec / timeBaseSec) * 100),
              color: "#dc2626",
              bg: "#fef2f2",
              border: "#fecaca",
            },
            {
              title: "Total Time on Skipped Questions",
              formatted: ta.skippedTime?.formatted || "0m 0s",
              avg: `Avg/Q: ${ta.avgSkippedTimeFormatted || "0m 0s"} · Wasted: ${ta.wastedSkipCount || 0}`,
              pct: Math.round((skippedSec / timeBaseSec) * 100),
              color: "#d97706",
              bg: "#fffbeb",
              border: "#fde68a",
            },
          ].map((item) => (
            <div
              key={item.title}
              style={{
                padding: "14px 12px",
                border: `1px solid ${item.border}`,
                borderRadius: 10,
                background: item.bg,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                textAlign: "center",
                gap: 8,
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0f172a", lineHeight: 1.3, minHeight: 32, display: "flex", alignItems: "center" }}>
                {item.title}
              </div>
              <CircularRing
                pct={item.pct}
                color={item.color}
                size={90}
                stroke={7}
                centerText={item.formatted}
                subText={`${Math.min(100, Math.max(0, item.pct))}%`}
              />
              <div style={{ fontSize: 11.5, color: "#475569", fontWeight: 600 }}>{item.avg}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Row 2: Question Review Pill Grid + Key Insights */}
      <div className="cbt-tables-2col">
        {/* Question Review Quick Grid matching Mockup */}
        <div className="cbt-an-card">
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

          <div style={{ padding: 16 }}>
            {filteredReview.length === 0 ? (
              <div style={{ color: "#64748b", fontSize: 13 }}>No questions in this filter.</div>
            ) : (
              <div className="cbt-an-qgrid">
                {filteredReview.map((q) => {
                  const out = q.attempt_answer?.outcome || "skipped";
                  return (
                    <button
                      key={q.id}
                      type="button"
                      className={`cbt-an-qpill cbt-an-qpill--${out}`}
                      onClick={() => scrollToSection(`cbt-qrev-${q.id}`)}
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
              { id: "all", label: `All (${review.length})` },
              { id: "wrong", label: `Wrong/Partial (${Number(attempt.wrong_count || 0) + Number(attempt.partial_count || 0)})` },
              { id: "correct", label: `Correct (${attempt.correct_count || 0})` },
              { id: "skipped", label: `Skipped (${attempt.skipped_count || 0})` },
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

        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
          {filteredReview.map((q) => {
            const ans = q.attempt_answer || {};
            const outcome = ans.outcome || "skipped";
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

                  {Array.isArray(q.options) && q.options.length > 0 && (
                    <button
                      type="button"
                      className="cbt-btn cbt-btn--coral"
                      style={{ padding: "5px 12px", fontSize: 12, fontWeight: 700, borderRadius: 6, marginLeft: "auto" }}
                      onClick={() =>
                        setVisibleOptionsMap((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                      }
                    >
                      {visibleOptionsMap[q.id] ? "Hide Options" : "Show Options"}
                    </button>
                  )}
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

                {(q.solution_latex || q.solution_image_signed_url || (Array.isArray(q.solution_images) && q.solution_images.some((i) => i.signed_url))) && (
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
