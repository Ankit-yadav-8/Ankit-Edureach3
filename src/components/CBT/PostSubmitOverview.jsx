import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  MinusCircle,
  Percent,
  PlusCircle,
  ShieldCheck,
  Target,
  Trophy,
} from "lucide-react";

function fmtNum(val) {
  const n = Number(val || 0);
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

export default function PostSubmitOverview({
  attempt,
  onOpenDetailedAnalysis,
  onBackToTests,
  onRequestReattempt,
  requestingReattempt = false,
}) {
  const [reqReason, setReqReason] = useState("");
  if (!attempt) return null;

  const attemptsUsed = Number(attempt.attempts_used || attempt.attempt_number || 1);
  const allowedAttempts = Number(attempt.allowed_attempts || 3);
  const atAttemptLimit = attemptsUsed >= allowedAttempts;
  const reqPending = attempt.reattempt_request_status === "pending";

  const subjects = Array.isArray(attempt.subject_breakdown) ? attempt.subject_breakdown : [];
  const strategy = attempt.attempt_strategy || {};
  const ta = attempt.time_analytics || {};

  const showRankAndPercentile =
    attempt.category === "full" &&
    (attempt.exam_mode === "jee_main" || attempt.exam_mode === "jee_advanced") &&
    attempt.percentile != null;

  const totalQs =
    Number(strategy.totalQuestions || 0) ||
    Number(attempt.correct_count || 0) +
      Number(attempt.partial_count || 0) +
      Number(attempt.wrong_count || 0) +
      Number(attempt.skipped_count || 0);

  const attemptedQs =
    Number(strategy.attemptedCount || 0) ||
    Number(attempt.correct_count || 0) +
      Number(attempt.partial_count || 0) +
      Number(attempt.wrong_count || 0);

  const marksLost = Number(strategy.netNegativeMarksLost || 0);
  const positiveScore = Math.max(0, Number(attempt.score || 0) + marksLost);
  const maxMarks = Number(attempt.max_marks || 0);
  const timeFormatted = ta.totalTime?.formatted || `${Math.floor(Number(attempt.time_spent_seconds || 0) / 60)}m ${Number(attempt.time_spent_seconds || 0) % 60}s`;
  const scorePct = maxMarks > 0 ? Math.max(0, Math.round((Number(attempt.score || 0) / maxMarks) * 100)) : 0;

  return (
    <div className="cbt-an-shell" style={{ maxWidth: 1080 }}>
      {/* Clean Single-Page Header */}
      <div className="cbt-hero-banner" style={{ minHeight: 104, padding: "18px 24px" }}>
        <div style={{ position: "relative", zIndex: 2, minWidth: 0 }}>
          {attempt.auto_submit_reason === "window_switch_limit" ? (
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 11px", borderRadius: 999, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: 11.5, fontWeight: 800, marginBottom: 6 }}>
              Auto-Submitted · Repeated Window / Tab Switching Detected
            </div>
          ) : (
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "3px 10px", borderRadius: 999, background: "#dcfce7", color: "#15803d", fontSize: 11.5, fontWeight: 800, marginBottom: 6 }}>
              <CheckCircle2 size={13} /> {attempt.auto_submit_reason === "timer_expired" ? "Auto-Submitted · Time Expired" : "Test Submitted Successfully"}
            </div>
          )}
          <h1 style={{ margin: 0, fontSize: 23, fontWeight: 800, color: "#0f2447", letterSpacing: "-0.02em" }}>
            Overview — {attempt.test_title || "CBT Mock Test"}
          </h1>
          <div style={{ fontSize: 13, color: "#475569", fontWeight: 600, marginTop: 3 }}>
            Attempt #{attempt.attempt_number || 1} · Instant Evaluation Summary
          </div>
        </div>

        <img
          src="/IITroorkee.png"
          alt="IIT Roorkee"
          className="cbt-hero-iitr-img"
        />

        <div style={{ position: "relative", zIndex: 2, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className="cbt-btn"
            style={{ fontWeight: 700 }}
            onClick={onBackToTests}
          >
            <ArrowLeft size={14} /> Back to Tests
          </button>
          <button
            type="button"
            className="cbt-btn cbt-btn--primary"
            style={{ fontWeight: 800, padding: "9px 16px" }}
            onClick={() => onOpenDetailedAnalysis(attempt.id)}
          >
            <BarChart3 size={15} /> Complete Detailed Analysis <ArrowRight size={15} />
          </button>
        </div>
      </div>

      {/* 2-Column Overview Score + Percentile / Accuracy Banner */}
      <div className="cbt-ov-hero-2">
        {/* Overall Score Card */}
        <div className="cbt-an-card" style={{ padding: "20px 22px", background: "linear-gradient(135deg, #0f2447 0%, #1e3a6e 100%)", color: "#ffffff", borderColor: "#0f2447", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#cbd5e1", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Overall Score
            </span>
            <Trophy size={20} color="#fbbf24" />
          </div>

          <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
            <span style={{ fontSize: 46, fontWeight: 800, lineHeight: 1, letterSpacing: "-0.03em", color: "#ffffff" }}>
              {fmtNum(attempt.score)}
            </span>
            <span style={{ fontSize: 20, fontWeight: 700, color: "#93c5fd" }}>
              /{fmtNum(maxMarks)}
            </span>
          </div>

          {subjects.length > 0 && (
            <div style={{ display: "flex", gap: 18, flexWrap: "wrap", paddingTop: 10, borderTop: "1px solid rgba(255,255,255,0.14)" }}>
              {subjects.map((s) => (
                <div key={s.subject} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ fontSize: 11.5, color: "#cbd5e1", fontWeight: 600 }}>{s.subject} Score</span>
                  <span style={{ fontSize: 15, fontWeight: 800, color: "#ffffff" }}>
                    {fmtNum(s.marks)}
                    <span style={{ fontSize: 12, color: "#93c5fd", fontWeight: 600 }}>/{fmtNum(s.maxMarks)}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Hero Card: Predicted Percentile (Full Syllabus JEE) OR Accuracy Summary (Chapter Tests) */}
        <div className="cbt-an-card" style={{ padding: "20px 22px", background: "linear-gradient(135deg, #ffffff 0%, #eff6ff 100%)", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 14 }}>
          {showRankAndPercentile ? (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  {attempt.exam_mode === "jee_advanced" ? "Predicted JEE Advanced Percentile" : "Predicted JEE Main Percentile"}
                </span>
                <Percent size={20} color="#2563eb" />
              </div>

              <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontSize: 46, fontWeight: 800, lineHeight: 1, letterSpacing: "-0.03em", color: "#0f2447" }}>
                  {attempt.percentile}
                </span>
                <span style={{ fontSize: 18, fontWeight: 700, color: "#2563eb" }}>%ile</span>
                {attempt.predicted_rank?.crl ? (
                  <span style={{ fontSize: 13, fontWeight: 700, color: "#475569", marginLeft: 4 }}>
                    · Predicted AIR ~{Number(attempt.predicted_rank.crl).toLocaleString("en-IN")}
                  </span>
                ) : null}
              </div>

              <div style={{ display: "flex", gap: 18, flexWrap: "wrap", paddingTop: 10, borderTop: "1px solid #dbe6f5" }}>
                {subjects.map((s) => (
                  <div key={s.subject} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <span style={{ fontSize: 11.5, color: "#64748b", fontWeight: 600 }}>{s.subject}</span>
                    <span style={{ fontSize: 14.5, fontWeight: 800, color: "#0f2447" }}>
                      {Math.round(Number(s.accuracyPct || 0))}% Acc
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  Overall Accuracy
                </span>
                <Target size={20} color="#16a34a" />
              </div>

              <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
                <span style={{ fontSize: 46, fontWeight: 800, lineHeight: 1, letterSpacing: "-0.03em", color: "#15803d" }}>
                  {fmtNum(attempt.accuracy_pct)}%
                </span>
                <span style={{ fontSize: 14, fontWeight: 700, color: "#64748b" }}>
                  ({scorePct}% Score Rate)
                </span>
              </div>

              <div style={{ fontSize: 12.5, color: "#475569", fontWeight: 600, paddingTop: 10, borderTop: "1px solid #dbe6f5" }}>
                {attempt.category === "full"
                  ? "Full-syllabus practice summary · Inspect detailed breakdown in Performance."
                  : "Chapter / Practice Test · Rank is hidden; view full solution & timing analytics in Performance."}
              </div>
            </>
          )}
        </div>
      </div>

      {/* 6 Overview Metric Tiles (Matching Quizrr 3x2 Grid) */}
      <div className="cbt-ov-grid-6">
        <div className="cbt-an-card" style={{ padding: "16px 18px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
            <Trophy size={15} color="#ca8a04" />
            <span>{showRankAndPercentile ? (attempt.exam_mode === "jee_advanced" ? "JEE Adv Predicted Rank" : "JEE Main Predicted Rank") : "Attempt Status"}</span>
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#0f172a", marginTop: 8 }}>
            {showRankAndPercentile ? (
              attempt.predicted_rank?.crl ? (
                <>AIR ~{Number(attempt.predicted_rank.crl).toLocaleString("en-IN")}</>
              ) : (
                <>{attempt.percentile}%ile</>
              )
            ) : (
              <>
                Attempt #{attempt.attempt_number || 1}
              </>
            )}
          </div>
        </div>

        <div className="cbt-an-card" style={{ padding: "16px 18px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
            <ClipboardCheck size={15} color="#2563eb" />
            <span>Qs Attempted</span>
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: "#0f172a", marginTop: 8 }}>
            {attemptedQs}
            <span style={{ fontSize: 14, color: "#64748b", fontWeight: 700 }}>/{totalQs}</span>
          </div>
        </div>

        <div className="cbt-an-card" style={{ padding: "16px 18px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
            <Target size={15} color="#e11d48" />
            <span>Accuracy</span>
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: "#0f172a", marginTop: 8 }}>
            {fmtNum(attempt.accuracy_pct)}%
          </div>
        </div>

        <div className="cbt-an-card" style={{ padding: "16px 18px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
            <PlusCircle size={15} color="#16a34a" />
            <span>Positive Score</span>
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: "#15803d", marginTop: 8 }}>
            {fmtNum(positiveScore)}
            <span style={{ fontSize: 14, color: "#64748b", fontWeight: 700 }}>/{fmtNum(maxMarks)}</span>
          </div>
        </div>

        <div className="cbt-an-card" style={{ padding: "16px 18px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
            <MinusCircle size={15} color="#dc2626" />
            <span>Marks Lost</span>
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: "#dc2626", marginTop: 8 }}>
            {fmtNum(marksLost)}
            <span style={{ fontSize: 14, color: "#64748b", fontWeight: 700 }}>/{fmtNum(maxMarks)}</span>
          </div>
        </div>

        <div className="cbt-an-card" style={{ padding: "16px 18px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
            <Clock size={15} color="#0284c7" />
            <span>Time Taken</span>
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: "#0f172a", marginTop: 8 }}>
            {timeFormatted}{" "}
            {attempt.duration_minutes ? (
              <span style={{ fontSize: 13, color: "#64748b", fontWeight: 700 }}>
                / {attempt.duration_minutes}m
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* 3-Attempt Limit Admin Permission Card (Shown upon completing 3rd / final attempt) */}
      {atAttemptLimit && onRequestReattempt && (
        <div className="cbt-an-card" style={{ padding: "14px 18px", background: "#fffbeb", borderColor: "#fcd34d", display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, fontWeight: 800, color: "#92400e" }}>
            <ShieldCheck size={17} color="#b45309" />
            <span>
              You have completed {attemptsUsed} of {allowedAttempts} allowed attempts for this test.
            </span>
          </div>
          {reqPending ? (
            <div style={{ fontSize: 13, fontWeight: 700, color: "#b45309" }}>
              Your request for an extra attempt has been sent to Admin and is pending approval.
            </div>
          ) : (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <input
                type="text"
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
                placeholder="Optional reason for extra attempt..."
                style={{ flex: 1, minWidth: 210, padding: "8px 11px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, background: "#ffffff" }}
              />
              <button
                type="button"
                className="cbt-btn cbt-btn--primary"
                style={{ borderRadius: 999, padding: "8px 16px", fontWeight: 700 }}
                disabled={requestingReattempt}
                onClick={() => onRequestReattempt(attempt.test_id, reqReason)}
              >
                {requestingReattempt ? "Sending..." : "Request Admin for Extra Attempt"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Bottom Action Bar to Performance -> Detailed Analysis */}
      <div className="cbt-an-card" style={{ padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, background: "#f8fbff" }}>
        <div style={{ fontSize: 13.5, color: "#334155", fontWeight: 600 }}>
          Want question-wise solutions, circular time breakdown, topic strength &amp; mistake tagging?
        </div>
        <button
          type="button"
          className="cbt-btn cbt-btn--coral"
          style={{ borderRadius: 999, padding: "10px 20px", fontSize: 14, fontWeight: 800 }}
          onClick={() => onOpenDetailedAnalysis(attempt.id)}
        >
          <BarChart3 size={16} />
          <span>Complete Detailed Analysis</span>
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
