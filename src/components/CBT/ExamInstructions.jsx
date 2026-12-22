import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Hash,
  HelpCircle,
  KeyRound,
  ListChecks,
  ShieldCheck,
  Star,
  Target,
  User,
  UserCheck,
} from "lucide-react";
import StudentInfo from "./StudentInfo.jsx";

export const JEE_MAIN_INSTRUCTIONS = `JEE Main – Online Mock Test Instructions
1. Exam Duration: The test duration will be 3 hours. Manage your time effectively across all sections.
2. Question Pattern: Questions will include Multiple Choice Questions (MCQs) and Numerical Value Questions.
3. Marking Scheme: For standard JEE Main papers, +4 marks for a correct answer, -1 for an incorrect MCQ or numerical answer, and 0 for unanswered questions.
4. Question Navigation: You can move between questions, mark questions for review and change answers before final submission.
5. Submission: The test will automatically submit once the timer reaches zero. Ensure you submit before the deadline.`;

export const JEE_ADVANCED_INSTRUCTIONS = `JEE Advanced – Online Mock Test Instructions
1. Exam Duration: Each paper will have a duration of 3 hours. If the mock includes both Paper 1 and Paper 2, manage each paper separately.
2. Question Pattern: Questions may include Single Correct Answer, Multiple Correct Answers, Numerical Value, Matching List and other formats.
3. Marking Scheme: Marking schemes may vary across sections. Read the instructions provided with each question carefully.
4. Partial Marking: Some questions may award partial marks for partially correct responses, while incorrect answers may attract negative marking.
5. Submission: You can review and modify answers during the test. The test will automatically submit when the allotted time expires.`;

const LEGACY_DEFAULT_MARKER = "1. The clock will be set at the server.";

export function isPresetExamInstructions(text) {
  const s = String(text || "").trim();
  return (
    !s ||
    s === JEE_MAIN_INSTRUCTIONS.trim() ||
    s === JEE_ADVANCED_INSTRUCTIONS.trim() ||
    s.startsWith(LEGACY_DEFAULT_MARKER)
  );
}

export function getDefaultExamInstructions(examMode) {
  return String(examMode || "").toLowerCase() === "jee_advanced"
    ? JEE_ADVANCED_INSTRUCTIONS
    : JEE_MAIN_INSTRUCTIONS;
}

export function resolveExamInstructions(savedText, examMode) {
  const s = String(savedText || "").trim();
  if (!s || s.startsWith(LEGACY_DEFAULT_MARKER)) {
    return getDefaultExamInstructions(examMode);
  }
  return s;
}

export default function ExamInstructions({
  data,
  starting,
  error,
  onBack,
  onUploadPhoto,
  onStart,
  onRequestReattempt,
  requestingReattempt = false,
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [accessCode, setAccessCode] = useState("");
  const [selectedTopicSub, setSelectedTopicSub] = useState("");
  const [reqReason, setReqReason] = useState("");

  const {
    profile = {},
    test = {},
    markingScheme = {},
    topicDistribution = [],
    detailedBreakdown = [],
    hasActiveAttempt = false,
    attemptPolicy = {},
  } = data || {};

  const activeTopicSub =
    selectedTopicSub === "__ALL__" || topicDistribution.some((r) => r.subject === selectedTopicSub)
      ? selectedTopicSub
      : topicDistribution[0]?.subject || "";

  const visibleTopicRows =
    activeTopicSub === "__ALL__"
      ? topicDistribution
      : topicDistribution.filter((r) => r.subject === activeTopicSub);

  const hours = Math.floor(Number(test.duration_minutes || 180) / 60);
  const mins = Number(test.duration_minutes || 180);
  const needCode = test.require_access_code !== false && !hasActiveAttempt;

  const totalTopicQ = topicDistribution.reduce((s, r) => s + Number(r.questions || 0), 0);
  const totalTopicMarks = topicDistribution.reduce((s, r) => s + Number(r.marks || 0), 0);
  const totalDetailQ = detailedBreakdown.reduce((s, r) => s + Number(r.questions || 0), 0);
  const totalDetailMarks = detailedBreakdown.reduce((s, r) => s + Number(r.marks || 0), 0);

  const instructionLines = resolveExamInstructions(test.instructions, test.exam_mode)
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <div className="cbt-an-shell">
      {/* Top IIT Roorkee Pre-Exam Hero Banner */}
      <div className="cbt-hero-banner" style={{ minHeight: 118 }}>
        <div style={{ position: "relative", zIndex: 2, minWidth: 0, flex: 1 }}>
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
              gap: 6,
              cursor: "pointer",
              marginBottom: 8,
            }}
          >
            <ArrowLeft size={14} /> Back to Available Tests
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: "#0f2447", letterSpacing: "-0.02em" }}>
              {test.title}
            </h1>
            <span
              style={{
                padding: "3px 10px",
                borderRadius: 999,
                background: "#eff6ff",
                color: "#1d4ed8",
                fontSize: 11.5,
                fontWeight: 700,
                textTransform: "capitalize",
              }}
            >
              {String(test.category || "full").replace("_", " ")} · {String(test.exam_mode || "jee_main").replace("_", " ").toUpperCase()}
            </span>
          </div>

          {test.chapter ? (
            <div style={{ fontSize: 13, color: "#475569", fontWeight: 600, marginTop: 4 }}>
              Syllabus / Focus: <strong>{test.chapter}</strong>
            </div>
          ) : null}
        </div>

        <img
          src="/IITroorkee.png"
          alt="IIT Roorkee"
          className="cbt-hero-iitr-img"
        />

        <div
          style={{
            position: "relative",
            zIndex: 2,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "7px 13px",
            borderRadius: 999,
            background: "#dcfce7",
            border: "1px solid #bbf7d0",
            color: "#15803d",
            fontSize: 12.5,
            fontWeight: 800,
            flexShrink: 0,
          }}
        >
          <CheckCircle2 size={15} />
          <span>{hasActiveAttempt ? "In Progress · Resume Ready" : "Ready to Attempt"}</span>
        </div>
      </div>

      {/* 4-Column Connected Candidate Details Strip */}
      <div className="cbt-student-strip">
        <div className="cbt-strip-cell">
          <User size={18} color="#2563eb" style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>Student Name</div>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {profile.studentName || "Student"}
            </div>
          </div>
        </div>

        <div className="cbt-strip-cell">
          <Hash size={18} color="#2563eb" style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>Student ID</div>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0f172a" }}>{profile.studentId || "CP-STUDENT"}</div>
          </div>
        </div>

        <div className="cbt-strip-cell">
          <UserCheck size={18} color="#2563eb" style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>Mentor Name</div>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {profile.mentorName || "Campus Point Mentor"}
            </div>
          </div>
        </div>

        <div className="cbt-strip-cell" style={{ background: "#f8fafc" }}>
          <Hash size={18} color="#475569" style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>Test Number</div>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0f172a" }}>{test.test_number}</div>
          </div>
        </div>
      </div>

      {/* Student Photo verification strip */}
      {!profile.hasPhoto && <StudentInfo profile={profile} variant="dashboard" onUploadPhoto={onUploadPhoto} />}

      {/* 4-Column Connected Exam Pattern Strip */}
      <div className="cbt-an-kpi-strip">
        <div className="cbt-an-kpi-cell">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#64748b", fontWeight: 700 }}>
              <Clock size={14} color="#2563eb" /> Test Duration
            </div>
            <div style={{ fontSize: 21, fontWeight: 800, color: "#0f172a", marginTop: 3 }}>
              {hours >= 1 && mins % 60 === 0 ? `${hours} ${hours === 1 ? "Hour" : "Hours"}` : `${mins} Mins`}
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b" }}>({mins} Minutes · Auto-submits)</div>
          </div>
        </div>

        <div className="cbt-an-kpi-cell">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#64748b", fontWeight: 700 }}>
              <HelpCircle size={14} color="#2563eb" /> Total Questions
            </div>
            <div style={{ fontSize: 21, fontWeight: 800, color: "#0f172a", marginTop: 3 }}>
              {test.question_count || totalDetailQ}
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b" }}>({String(test.exam_mode || "jee_main").toUpperCase()})</div>
          </div>
        </div>

        <div className="cbt-an-kpi-cell">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#64748b", fontWeight: 700 }}>
              <Star size={14} color="#ca8a04" /> Total Marks
            </div>
            <div style={{ fontSize: 21, fontWeight: 800, color: "#0f172a", marginTop: 3 }}>
              {Number(test.total_marks || totalDetailMarks)}
            </div>
            <div style={{ fontSize: 11.5, color: "#15803d", fontWeight: 600 }}>Server Evaluated</div>
          </div>
        </div>

        <div className="cbt-an-kpi-cell">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#64748b", fontWeight: 700 }}>
              <Target size={14} color="#16a34a" /> Marking Scheme
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0f172a", marginTop: 4 }}>
              <span style={{ color: "#15803d" }}>+{markingScheme.marksCorrect ?? 4} Correct</span>
              {" · "}
              <span style={{ color: "#dc2626" }}>{markingScheme.marksWrong ?? -1} Wrong</span>
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
              0 for Unattempted{markingScheme.partialMarking ? " · Partial Marking Active" : ""}
            </div>
          </div>
        </div>
      </div>

      {/* Navy-Headed Topics Covered & Section Breakdown */}
      <div className="cbt-tables-2col">
        <div className="cbt-an-card">
          <div className="cbt-an-navy-head">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <BookOpen size={15} color="#93c5fd" /> Topics &amp; Syllabus Covered
            </span>
            <span style={{ fontSize: 11.5, color: "#cbd5e1", fontWeight: 600 }}>
              {totalTopicQ} Qs · {totalTopicMarks} Marks
            </span>
          </div>

          <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
            {topicDistribution.length === 0 ? (
              <div style={{ color: "#64748b", fontSize: 13 }}>{test.chapter || "Full Syllabus"}</div>
            ) : (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", paddingBottom: 10, borderBottom: "1px solid #e2e8f0" }}>
                  {topicDistribution.map((row) => {
                    const active = activeTopicSub === row.subject;
                    return (
                      <button
                        key={row.subject}
                        type="button"
                        onClick={() => setSelectedTopicSub(row.subject)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "6px 12px",
                          borderRadius: 999,
                          border: `1px solid ${active ? "#1d4ed8" : "#cbd5e1"}`,
                          background: active ? "#1d4ed8" : "#f8fafc",
                          color: active ? "#ffffff" : "#334155",
                          fontSize: 12.5,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        <span>{row.subject}</span>
                        <span
                          style={{
                            fontSize: 11,
                            padding: "1px 6px",
                            borderRadius: 999,
                            background: active ? "rgba(255,255,255,0.22)" : "#e2e8f0",
                            color: active ? "#ffffff" : "#334155",
                          }}
                        >
                          {row.questions}
                        </span>
                      </button>
                    );
                  })}
                  {topicDistribution.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setSelectedTopicSub("__ALL__")}
                      style={{
                        padding: "6px 11px",
                        borderRadius: 999,
                        border: `1px solid ${activeTopicSub === "__ALL__" ? "#0f2447" : "#cbd5e1"}`,
                        background: activeTopicSub === "__ALL__" ? "#0f2447" : "#ffffff",
                        color: activeTopicSub === "__ALL__" ? "#ffffff" : "#475569",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                        marginLeft: "auto",
                      }}
                    >
                      All Subjects
                    </button>
                  )}
                </div>

                {visibleTopicRows.map((row) => {
                  const pills = Array.isArray(row.topicList) && row.topicList.length
                    ? row.topicList
                    : String(row.topics || "Full Syllabus").split(",").map((x) => x.trim()).filter(Boolean);
                  return (
                    <div key={row.subject} style={{ borderBottom: visibleTopicRows.length > 1 ? "1px solid #f1f5f9" : "none", paddingBottom: visibleTopicRows.length > 1 ? 10 : 2 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                        <strong style={{ fontSize: 13.5, color: "#0f2447" }}>{row.subject}</strong>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>
                          {row.questions} Qs · {row.marks} Marks
                        </span>
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, maxHeight: 220, overflowY: "auto" }}>
                        {pills.map((tp, idx) => (
                          <span
                            key={idx}
                            style={{
                              fontSize: 11.5,
                              fontWeight: 600,
                              padding: "4px 10px",
                              borderRadius: 999,
                              background: "#eff6ff",
                              color: "#1e3a8a",
                              border: "1px solid #dbeafe",
                            }}
                          >
                            {tp}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>

        <div className="cbt-an-card">
          <div className="cbt-an-navy-head">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <ListChecks size={15} color="#93c5fd" /> Section-Wise Paper Structure
            </span>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="cbt-table">
              <thead>
                <tr>
                  <th>Section</th>
                  <th>Questions &amp; Types</th>
                  <th>Marking</th>
                  <th>Marks</th>
                </tr>
              </thead>
              <tbody>
                {detailedBreakdown.map((row) => (
                  <tr key={row.section}>
                    <td style={{ fontWeight: 700 }}>{row.section}</td>
                    <td>
                      {row.questions} {row.typeSummary ? `(${row.typeSummary})` : ""}
                    </td>
                    <td style={{ fontSize: 12 }}>
                      <strong style={{ color: "#15803d" }}>+{row.marksCorrect ?? 4}</strong> /{" "}
                      <strong style={{ color: "#dc2626" }}>{row.marksWrong ?? -1}</strong>
                    </td>
                    <td style={{ fontWeight: 700 }}>{row.marks}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td>{totalDetailQ} Questions</td>
                  <td>—</td>
                  <td>{totalDetailMarks} Marks</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>

      {/* General NTA Instructions & Question Palette Legend */}
      <div className="cbt-an-card">
        <div className="cbt-an-navy-head">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <ShieldCheck size={16} color="#93c5fd" /> Important Exam Instructions &amp; Palette Symbols
          </span>
        </div>

        <div className="cbt-tables-2col" style={{ padding: 16 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 9, fontSize: 13, color: "#334155", lineHeight: 1.55 }}>
            {instructionLines.map((line, i) => {
              const isHeading = i === 0 && !/^\d+\.\s*/.test(line);
              if (isHeading) {
                return (
                  <div key={i} style={{ fontSize: 14, fontWeight: 800, color: "#0f2447", marginBottom: 2 }}>
                    {line}
                  </div>
                );
              }
              return (
                <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                  <CheckCircle2 size={15} color="#2563eb" style={{ flexShrink: 0, marginTop: 3 }} />
                  <span>{line}</span>
                </div>
              );
            })}
            <div style={{ marginTop: 4, padding: "8px 10px", borderRadius: 7, background: "#fef2f2", border: "1px solid #fecaca", fontSize: 12.5, fontWeight: 700, color: "#991b1b" }}>
              Proctoring Rule: Reloading resumes your active question, while shifting windows/tabs triggers 1 final warning and auto-submits on the 2nd shift.
            </div>
          </div>

          <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 14 }}>
            <div style={{ fontSize: 12.5, fontWeight: 800, color: "#0f2447", marginBottom: 10 }}>
              Question Palette Status Guide
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, fontSize: 12, color: "#334155" }}>
              <div className="cbt-legend-item">
                <span className="cbt-chip cbt-chip--answered">1</span>
                <span>Answered</span>
              </div>
              <div className="cbt-legend-item">
                <span className="cbt-chip cbt-chip--not_answered">2</span>
                <span>Not Answered</span>
              </div>
              <div className="cbt-legend-item">
                <span className="cbt-chip cbt-chip--not_visited">3</span>
                <span>Not Visited</span>
              </div>
              <div className="cbt-legend-item">
                <span className="cbt-chip cbt-chip--marked">4</span>
                <span>Marked for Review</span>
              </div>
              <div className="cbt-legend-item" style={{ gridColumn: "span 2" }}>
                <span className="cbt-chip cbt-chip--answered_marked">5</span>
                <span>Answered &amp; Marked for Review (Considered for evaluation)</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Access Code + Declaration + Start Test Bar (or 3-Attempt Admin Permission Request) */}
      <div
        className="cbt-an-card"
        style={{
          padding: "18px 20px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 18,
          flexWrap: "wrap",
          background: attemptPolicy.limit_reached
            ? "linear-gradient(135deg, #fffbeb 0%, #ffffff 100%)"
            : "linear-gradient(135deg, #ffffff 0%, #f8fbff 100%)",
          borderColor: attemptPolicy.limit_reached ? "#fcd34d" : "#bfdbfe",
        }}
      >
        {attemptPolicy.limit_reached ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1, minWidth: 260 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: "#92400e" }}>
                Maximum Attempt Limit Reached ({attemptPolicy.attempts_used || 3} / {attemptPolicy.allowed_attempts || 3} Attempts Used)
              </div>
              <span style={{ fontSize: 12, fontWeight: 700, padding: "3px 10px", borderRadius: 999, background: "#fef3c7", color: "#b45309" }}>
                Admin Approval Required for Extra Attempt
              </span>
            </div>

            {attemptPolicy.latest_request?.status === "pending" ? (
              <div style={{ fontSize: 13.5, fontWeight: 600, color: "#b45309", background: "#fef3c7", padding: "10px 14px", borderRadius: 8, border: "1px solid #fde68a" }}>
                Your re-attempt request is <strong>Pending Admin Approval</strong>. Once Admin allows it, the Start Test button will unlock automatically.
              </div>
            ) : (
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                {attemptPolicy.latest_request?.status === "rejected" && (
                  <div style={{ width: "100%", fontSize: 12.5, color: "#b91c1c", fontWeight: 600 }}>
                    Previous request was declined{attemptPolicy.latest_request.admin_note ? `: "${attemptPolicy.latest_request.admin_note}"` : "."} You may submit a new request below.
                  </div>
                )}
                <input
                  type="text"
                  value={reqReason}
                  onChange={(e) => setReqReason(e.target.value)}
                  placeholder="Optional reason (e.g. want to re-practice weak topics after revision)"
                  style={{
                    flex: 1,
                    minWidth: 240,
                    padding: "9px 12px",
                    borderRadius: 8,
                    border: "1px solid #cbd5e1",
                    fontSize: 13,
                    background: "#ffffff",
                  }}
                />
                <button
                  type="button"
                  className="cbt-btn cbt-btn--primary"
                  style={{ padding: "10px 20px", fontSize: 13.5, fontWeight: 800, borderRadius: 999 }}
                  disabled={requestingReattempt}
                  onClick={() => onRequestReattempt?.(test.id, reqReason)}
                >
                  {requestingReattempt ? "Sending Request..." : "Request Admin for Extra Attempt"}
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1, minWidth: 260 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontSize: 12, fontWeight: 700, padding: "3px 10px", borderRadius: 999, background: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe" }}>
                  Attempt {hasActiveAttempt ? (attemptPolicy.attempts_used || 1) : (attemptPolicy.attempts_used || 0) + 1} of {attemptPolicy.allowed_attempts || 3}
                </span>
                {needCode && (
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <label
                      htmlFor="cbt-access-code"
                      style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13.5, fontWeight: 800, color: "#0f2447" }}
                    >
                      <KeyRound size={16} color="#ff693d" />
                      Enter Test Access Code (from Mentor / Admin):
                    </label>
                    <input
                      id="cbt-access-code"
                      type="text"
                      value={accessCode}
                      onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                      placeholder="e.g. MN-7K9M2X"
                      style={{
                        padding: "8px 12px",
                        border: "1.5px solid #93c5fd",
                        borderRadius: 8,
                        fontSize: 14,
                        fontWeight: 800,
                        letterSpacing: "0.06em",
                        width: 190,
                        textTransform: "uppercase",
                        background: "#ffffff",
                      }}
                    />
                  </div>
                )}
              </div>

              <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  style={{ marginTop: 3, width: 17, height: 17, accentColor: "#2563eb", cursor: "pointer" }}
                />
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>
                    Student is able to attend the test
                  </div>
                  <div style={{ fontSize: 12.5, color: "#64748b" }}>
                    I have verified my details, topics covered, marking scheme, and instructions, and confirm I am ready to begin.
                  </div>
                </div>
              </label>

              {error && (
                <div style={{ fontSize: 13, fontWeight: 600, color: "#dc2626", background: "#fef2f2", padding: "8px 12px", borderRadius: 6, border: "1px solid #fecaca" }}>
                  {error}
                </div>
              )}
            </div>

            <button
              type="button"
              className="cbt-btn cbt-btn--coral"
              style={{ padding: "12px 26px", fontSize: 15, fontWeight: 800, borderRadius: 999 }}
              disabled={!confirmed || starting || (needCode && !accessCode.trim())}
              onClick={() => onStart(accessCode.trim())}
            >
              {starting ? "Starting Test..." : hasActiveAttempt ? "Resume Test" : "Start Test"}
              <ArrowRight size={17} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
