import React, { useState } from "react";
import { ArrowLeft, Bookmark, CheckCircle2, Clock, HelpCircle, Target, TrendingUp, XCircle } from "lucide-react";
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

  const showRankAndPercentile =
    attempt.category === "full" &&
    (attempt.exam_mode === "jee_main" || attempt.exam_mode === "jee_advanced") &&
    attempt.percentile != null;

  const ta = attempt.time_analytics || {};
  const chg = attempt.changed_answer_summary || {};
  const subjects = Array.isArray(attempt.subject_breakdown) ? attempt.subject_breakdown : [];
  const diffs = Array.isArray(attempt.difficulty_breakdown) ? attempt.difficulty_breakdown : [];

  const filteredReview = review.filter((item) => {
    const out = item.attempt_answer?.outcome || "skipped";
    if (filter === "wrong") return out === "wrong" || out === "partial";
    if (filter === "correct") return out === "correct";
    if (filter === "skipped") return out === "skipped";
    return true;
  });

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
    <div style={{ maxWidth: 1140, margin: "0 auto", padding: "20px 24px 48px", display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Header */}
      <div className="cbt-square-card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <button
            type="button"
            onClick={onBack}
            style={{ background: "none", border: "none", padding: 0, color: "#475569", fontSize: 13, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", marginBottom: 6 }}
          >
            <ArrowLeft size={15} /> {mentorMode ? "Back to Mentee CBT List" : "Back to Test Dashboard"}
          </button>
          <h1 style={{ margin: 0, fontSize: 21, fontWeight: 800, color: "#0f172a" }}>
            {attempt.test_title || "Test Analysis"} — Post-Test Report
          </h1>
          <div style={{ fontSize: 12.5, color: "#64748b", marginTop: 4 }}>
            Attempt #{attempt.attempt_number || 1} · Submitted{" "}
            {attempt.submitted_at ? new Date(attempt.submitted_at).toLocaleString("en-IN") : ""}
          </div>
        </div>

        {showRankAndPercentile ? (
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700 }}>PERCENTILE / RANK</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: "#1d4ed8" }}>
              {attempt.percentile}%ile{" "}
              <span style={{ fontSize: 13, color: "#475569" }}>
                (#{attempt.cohort_rank || 1} of {attempt.test_total_attempts || 1})
              </span>
            </div>
          </div>
        ) : (
          <div style={{ textAlign: "right" }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, padding: "4px 10px", borderRadius: 999, background: "#f1f5f9", color: "#475569" }}>
              {attempt.category === "full" ? "Full Syllabus Practice" : "Chapter / Practice Test (Rank Hidden)"}
            </span>
          </div>
        )}
      </div>

      {/* Section A: Overall Performance Cards */}
      <div className="cbt-info-grid-4">
        <div className="cbt-square-card">
          <div style={{ fontSize: 12, color: "#64748b", fontWeight: 600 }}>Total Score</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: "#0f172a", marginTop: 4 }}>
            {attempt.score} <span style={{ fontSize: 14, color: "#64748b" }}>/ {attempt.max_marks}</span>
          </div>
          {attempt.test_avg_score != null && (
            <div style={{ fontSize: 12, color: "#475569", marginTop: 4 }}>
              Batch Avg: <strong>{attempt.test_avg_score}</strong> · Top: <strong>{attempt.test_top_score}</strong>
            </div>
          )}
        </div>

        <div className="cbt-square-card">
          <div style={{ fontSize: 12, color: "#64748b", fontWeight: 600 }}>Accuracy</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: "#15803d", marginTop: 4 }}>
            {attempt.accuracy_pct}%
          </div>
          <div style={{ fontSize: 12, color: "#475569", marginTop: 4 }}>
            Correct: <strong>{attempt.correct_count}</strong> · Partial: <strong>{attempt.partial_count || 0}</strong>
          </div>
        </div>

        <div className="cbt-square-card">
          <div style={{ fontSize: 12, color: "#64748b", fontWeight: 600 }}>Wrong &amp; Unattempted</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#dc2626", marginTop: 4 }}>
            {attempt.wrong_count} Wrong <span style={{ color: "#64748b", fontSize: 14 }}>/ {attempt.skipped_count} Skipped</span>
          </div>
          <div style={{ fontSize: 12, color: "#475569", marginTop: 4 }}>
            Changed Answers: +{chg.wrong_to_right || 0} fixed / -{chg.right_to_wrong || 0} lost
          </div>
        </div>

        <div className="cbt-square-card">
          <div style={{ fontSize: 12, color: "#64748b", fontWeight: 600 }}>Total Time Taken</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#0f172a", marginTop: 4 }}>
            {ta.totalTime?.formatted || attempt.total_time_parts?.formatted || "0m 0s"}
          </div>
          <div style={{ fontSize: 12, color: "#475569", marginTop: 4 }}>
            Avg per Q: <strong>{ta.avgTimePerQuestionFormatted || "0m 0s"}</strong>
          </div>
        </div>
      </div>

      {/* Section E: Time Management in Minutes & Seconds (Attempted, Correct, Wrong, Unattempted) */}
      <div className="cbt-square-card">
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14.5, marginBottom: 12 }}>
          <Clock size={16} color="#2563eb" /> Time Management Breakdown (Minutes &amp; Seconds)
        </div>
        <div className="cbt-info-grid-4">
          <div style={{ padding: 12, border: "1px solid #e2e8f0", borderRadius: 6, background: "#f8fafc" }}>
            <div style={{ fontSize: 12, color: "#475569", fontWeight: 600 }}>Total Time on Attempted Questions</div>
            <div style={{ fontSize: 19, fontWeight: 800, color: "#0f172a", marginTop: 4 }}>
              {ta.attemptedTime?.formatted || "0m 0s"}
            </div>
            <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
              Avg/Q: {ta.avgAttemptedTimeFormatted || "0m 0s"}
            </div>
          </div>

          <div style={{ padding: 12, border: "1px solid #bbf7d0", borderRadius: 6, background: "#f0fdf4" }}>
            <div style={{ fontSize: 12, color: "#15803d", fontWeight: 600 }}>Total Time on Correct Questions</div>
            <div style={{ fontSize: 19, fontWeight: 800, color: "#15803d", marginTop: 4 }}>
              {ta.correctTime?.formatted || "0m 0s"}
            </div>
            <div style={{ fontSize: 12, color: "#166534", marginTop: 2 }}>
              Avg/Q: {ta.avgCorrectTimeFormatted || "0m 0s"}
            </div>
          </div>

          <div style={{ padding: 12, border: "1px solid #fecaca", borderRadius: 6, background: "#fef2f2" }}>
            <div style={{ fontSize: 12, color: "#b91c1c", fontWeight: 600 }}>Total Time on Wrong Questions</div>
            <div style={{ fontSize: 19, fontWeight: 800, color: "#dc2626", marginTop: 4 }}>
              {ta.wrongTime?.formatted || "0m 0s"}
            </div>
            <div style={{ fontSize: 12, color: "#991b1b", marginTop: 2 }}>
              Avg/Q: {ta.avgWrongTimeFormatted || "0m 0s"}
            </div>
          </div>

          <div style={{ padding: 12, border: "1px solid #fde68a", borderRadius: 6, background: "#fffbeb" }}>
            <div style={{ fontSize: 12, color: "#92400e", fontWeight: 600 }}>Total Time on Skipped Questions</div>
            <div style={{ fontSize: 19, fontWeight: 800, color: "#b45309", marginTop: 4 }}>
              {ta.skippedTime?.formatted || "0m 0s"}
            </div>
            <div style={{ fontSize: 12, color: "#92400e", marginTop: 2 }}>
              Avg/Q: {ta.avgSkippedTimeFormatted || "0m 0s"} · Wasted Skips: {ta.wastedSkipCount || 0}
            </div>
          </div>
        </div>
      </div>

      {/* Section B & D: Subject-wise + Difficulty-wise */}
      <div className="cbt-tables-2col">
        <div className="cbt-square-card" style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #e2e8f0", fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 8 }}>
            <TrendingUp size={16} color="#2563eb" /> Subject-wise Performance
          </div>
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

        <div className="cbt-square-card" style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #e2e8f0", fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 8 }}>
            <Target size={16} color="#2563eb" /> Difficulty-wise Analysis
          </div>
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

      {/* Section C: Chapter & Topic-wise Analysis */}
      <div className="cbt-square-card" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "12px 16px", borderBottom: "1px solid #e2e8f0", fontWeight: 700, fontSize: 14 }}>
          Topic-wise Analysis &amp; Strength Rating
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="cbt-table">
            <thead>
              <tr>
                <th>Subject</th>
                <th>Chapter / Topic</th>
                <th>Correct</th>
                <th>Wrong</th>
                <th>Skipped</th>
                <th>Accuracy</th>
                <th>Time</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {topicStats.map((t) => (
                <tr key={`${t.subject}-${t.chapter}-${t.topic}`}>
                  <td style={{ fontWeight: 600 }}>{t.subject}</td>
                  <td>{t.chapter ? `${t.chapter} → ${t.topic}` : t.topic}</td>
                  <td style={{ color: "#15803d", fontWeight: 700 }}>{t.correct_count}</td>
                  <td style={{ color: "#dc2626", fontWeight: 700 }}>{t.wrong_count}</td>
                  <td>{t.skipped_count}</td>
                  <td style={{ fontWeight: 700 }}>{t.accuracy_pct}%</td>
                  <td>{t.total_time_parts?.formatted || "0m 0s"}</td>
                  <td>
                    <span
                      style={{
                        padding: "2px 8px",
                        borderRadius: 4,
                        fontSize: 11.5,
                        fontWeight: 700,
                        textTransform: "capitalize",
                        background:
                          t.topic_status === "strong"
                            ? "#dcfce7"
                            : t.topic_status === "weak"
                              ? "#fee2e2"
                              : "#fef3c7",
                        color:
                          t.topic_status === "strong"
                            ? "#15803d"
                            : t.topic_status === "weak"
                              ? "#b91c1c"
                              : "#92400e",
                      }}
                    >
                      {t.topic_status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mentor Feedback & Post-Test Student Self-Reflection */}
      <div className="cbt-tables-2col">
        {mentorMode ? (
          <form className="cbt-square-card" onSubmit={handleMentorReviewSubmit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Mentor Review Feedback (Visible to Student)</div>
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
          <div className="cbt-square-card">
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>Mentor Review Feedback</div>
            <p style={{ margin: 0, fontSize: 13.5, color: attempt.mentor_feedback ? "#0f172a" : "#64748b", lineHeight: 1.55 }}>
              {attempt.mentor_feedback || "Your mentor hasn't added review feedback for this attempt yet."}
            </p>
          </div>
        )}

        {mentorMode ? (
          <div className="cbt-square-card">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>Student Self-Analysis Reflection</span>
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
          <form className="cbt-square-card" onSubmit={handleReflectionSave} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>Self-Analysis Reflection</span>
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

      {/* Section F: Question-by-Question Review + Mistake Notebook Tagging */}
      <div className="cbt-square-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div style={{ fontWeight: 800, fontSize: 15 }}>Question-by-Question Review &amp; Mistake Tagging</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[
              { id: "all", label: `All (${review.length})` },
              { id: "wrong", label: `Wrong/Partial (${attempt.wrong_count + (attempt.partial_count || 0)})` },
              { id: "correct", label: `Correct (${attempt.correct_count})` },
              { id: "skipped", label: `Skipped (${attempt.skipped_count})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`cbt-tab-btn ${filter === f.id ? "cbt-tab-btn--active" : ""}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredReview.map((q) => {
          const ans = q.attempt_answer || {};
          const outcome = ans.outcome || "skipped";
          return (
            <div
              key={q.id}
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

              <div style={{ fontSize: 14.5, lineHeight: 1.65 }}>
                <MathText text={q.prompt_latex} />
              </div>

              {Array.isArray(q.prompt_images) && q.prompt_images.some((i) => i.signed_url) && (
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  {q.prompt_images.map((img, i) =>
                    img.signed_url ? (
                      <img key={i} src={img.signed_url} alt={img.alt || "Diagram"} style={{ maxHeight: 200, borderRadius: 6, border: "1px solid #e2e8f0" }} />
                    ) : null
                  )}
                </div>
              )}

              <div style={{ display: "flex", gap: 20, flexWrap: "wrap", fontSize: 13, background: "#ffffff", padding: "9px 12px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                <span>Your Answer: <strong>{fmtAns(ans.answer_payload)}</strong></span>
                <span style={{ color: "#15803d" }}>Correct Answer: <strong>{fmtAns(q.correct_answer)}</strong></span>
              </div>

              {(q.solution_latex || (Array.isArray(q.solution_images) && q.solution_images.some((i) => i.signed_url))) && (
                <div style={{ background: "#f8fafc", padding: "10px 12px", borderRadius: 6, borderLeft: "3px solid #2563eb", fontSize: 13.5 }}>
                  <div style={{ fontWeight: 700, color: "#1d4ed8", fontSize: 12, marginBottom: 4 }}>SOLUTION</div>
                  {q.solution_latex && <MathText text={q.solution_latex} />}
                  {Array.isArray(q.solution_images) && q.solution_images.map((img, i) =>
                    img.signed_url ? (
                      <img key={i} src={img.signed_url} alt="Solution diagram" style={{ display: "block", marginTop: 8, maxHeight: 220, borderRadius: 6, border: "1px solid #e2e8f0" }} />
                    ) : null
                  )}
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
  );
}
