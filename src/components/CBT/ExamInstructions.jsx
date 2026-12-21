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
  Star,
  Target,
  User,
  UserCheck,
} from "lucide-react";
import StudentInfo from "./StudentInfo.jsx";

export default function ExamInstructions({
  data,
  starting,
  error,
  onBack,
  onUploadPhoto,
  onStart,
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [accessCode, setAccessCode] = useState("");

  const {
    profile = {},
    test = {},
    markingScheme = {},
    topicDistribution = [],
    detailedBreakdown = [],
    hasActiveAttempt = false,
  } = data || {};

  const hours = Math.floor(Number(test.duration_minutes || 180) / 60);
  const mins = Number(test.duration_minutes || 180);
  const needCode = test.require_access_code !== false && !hasActiveAttempt;

  const totalTopicQ = topicDistribution.reduce((s, r) => s + Number(r.questions || 0), 0);
  const totalTopicMarks = topicDistribution.reduce((s, r) => s + Number(r.marks || 0), 0);
  const totalDetailQ = detailedBreakdown.reduce((s, r) => s + Number(r.questions || 0), 0);
  const totalDetailMarks = detailedBreakdown.reduce((s, r) => s + Number(r.marks || 0), 0);

  return (
    <div style={{ padding: "22px 24px 36px", maxWidth: 1120, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Top Breadcrumb + Test Title Bar (Screenshot 4) */}
      <div className="cbt-square-card">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={onBack}
            style={{
              background: "none",
              border: "none",
              padding: 0,
              color: "#475569",
              fontSize: 13,
              fontWeight: 600,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              cursor: "pointer",
            }}
          >
            <ArrowLeft size={15} /> Back to Tests
          </button>

          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 11px",
              borderRadius: 999,
              background: "#dcfce7",
              color: "#15803d",
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            <CheckCircle2 size={14} /> {hasActiveAttempt ? "In Progress (Resume Available)" : "Test Available"}
          </span>
        </div>

        <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: "#0f172a" }}>{test.title}</h1>
          <span
            style={{
              padding: "3px 9px",
              borderRadius: 5,
              background: "#eff6ff",
              color: "#1d4ed8",
              fontSize: 12,
              fontWeight: 700,
              textTransform: "capitalize",
            }}
          >
            {String(test.category || "full").replace("_", " ")} Test
          </span>
        </div>

        {/* 4-column Student / Mentor / Test Number row */}
        <div
          className="cbt-info-grid-4"
          style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid #e2e8f0" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <User size={18} color="#64748b" />
            <div>
              <div style={{ fontSize: 11.5, color: "#64748b", fontWeight: 600 }}>Student Name</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>{profile.studentName || "Student"}</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Hash size={18} color="#64748b" />
            <div>
              <div style={{ fontSize: 11.5, color: "#64748b", fontWeight: 600 }}>Student ID</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>{profile.studentId || "CP-STUDENT"}</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <UserCheck size={18} color="#2563eb" />
            <div>
              <div style={{ fontSize: 11.5, color: "#64748b", fontWeight: 600 }}>Mentor Name</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>{profile.mentorName || "Campus Point Mentor"}</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Hash size={18} color="#64748b" />
            <div>
              <div style={{ fontSize: 11.5, color: "#64748b", fontWeight: 600 }}>Test Number</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#0f172a" }}>{test.test_number}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Student Photo verification strip */}
      {!profile.hasPhoto && <StudentInfo profile={profile} variant="dashboard" onUploadPhoto={onUploadPhoto} />}

      {/* 4 Metric Square Cards (Duration, Total Questions, Total Marks, Marking Scheme) */}
      <div className="cbt-info-grid-4">
        <div className="cbt-square-card">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 34, height: 34, borderRadius: 999, background: "#eff6ff", color: "#2563eb", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
              <Clock size={17} />
            </span>
            <div>
              <div style={{ fontSize: 12, color: "#64748b", fontWeight: 600 }}>Test Duration</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: "#0f172a" }}>
                {hours >= 1 && mins % 60 === 0 ? `${hours} ${hours === 1 ? "Hour" : "Hours"}` : `${mins} Mins`}
              </div>
              <div style={{ fontSize: 11.5, color: "#64748b" }}>({mins} Minutes)</div>
            </div>
          </div>
        </div>

        <div className="cbt-square-card">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 34, height: 34, borderRadius: 999, background: "#eff6ff", color: "#2563eb", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
              <HelpCircle size={17} />
            </span>
            <div>
              <div style={{ fontSize: 12, color: "#64748b", fontWeight: 600 }}>Total Questions</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: "#0f172a" }}>{test.question_count || totalDetailQ}</div>
              <div style={{ fontSize: 11.5, color: "#64748b" }}>({String(test.exam_mode || "jee_main").toUpperCase()})</div>
            </div>
          </div>
        </div>

        <div className="cbt-square-card">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 34, height: 34, borderRadius: 999, background: "#fef9c3", color: "#ca8a04", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
              <Star size={17} />
            </span>
            <div>
              <div style={{ fontSize: 12, color: "#64748b", fontWeight: 600 }}>Total Marks</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: "#0f172a" }}>{Number(test.total_marks || totalDetailMarks)}</div>
              <div style={{ fontSize: 11.5, color: "#64748b" }}>Backend Evaluated</div>
            </div>
          </div>
        </div>

        <div className="cbt-square-card">
          <div style={{ display: "flex", alignItems: "start", gap: 10 }}>
            <span style={{ width: 34, height: 34, borderRadius: 999, background: "#eff6ff", color: "#2563eb", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <Target size={17} />
            </span>
            <div style={{ fontSize: 12, color: "#0f172a", lineHeight: 1.45 }}>
              <div style={{ fontSize: 12, color: "#64748b", fontWeight: 600 }}>Marking Scheme</div>
              <div><strong>+{markingScheme.marksCorrect ?? 4}</strong> for Correct</div>
              <div><strong>{markingScheme.marksWrong ?? -1}</strong> for Incorrect</div>
              <div><strong>0</strong> for Unattempted</div>
            </div>
          </div>
        </div>
      </div>

      {/* Topic-wise Distribution & Detailed Breakdown Side-by-Side Tables */}
      <div className="cbt-tables-2col">
        <div className="cbt-square-card" style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #e2e8f0", display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14 }}>
            <BookOpen size={16} color="#2563eb" /> Topic-wise Distribution
          </div>
          <table className="cbt-table">
            <thead>
              <tr>
                <th>Subject</th>
                <th>Topics</th>
                <th>Questions</th>
                <th>Marks</th>
              </tr>
            </thead>
            <tbody>
              {topicDistribution.map((row) => (
                <tr key={row.subject}>
                  <td style={{ fontWeight: 600 }}>{row.subject}</td>
                  <td style={{ color: "#475569" }}>{row.topics}</td>
                  <td>{row.questions}</td>
                  <td>{row.marks}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>Total</td>
                <td>{totalTopicQ}</td>
                <td>{totalTopicMarks}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="cbt-square-card" style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #e2e8f0", display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14 }}>
            <ListChecks size={16} color="#2563eb" /> Detailed Breakdown
          </div>
          <table className="cbt-table">
            <thead>
              <tr>
                <th>Section</th>
                <th>Questions</th>
                <th>Marks</th>
              </tr>
            </thead>
            <tbody>
              {detailedBreakdown.map((row) => (
                <tr key={row.section}>
                  <td style={{ fontWeight: 600 }}>{row.section}</td>
                  <td>
                    {row.questions} {row.typeSummary ? `(${row.typeSummary})` : ""}
                  </td>
                  <td>{row.marks}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td>{totalDetailQ}</td>
                <td>{totalDetailMarks}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* General NTA Instructions */}
      {test.instructions ? (
        <div className="cbt-square-card" style={{ fontSize: 13, color: "#334155", lineHeight: 1.6 }}>
          <div style={{ fontWeight: 700, color: "#0f172a", marginBottom: 6 }}>Instructions</div>
          <div style={{ whiteSpace: "pre-wrap" }}>{test.instructions}</div>
        </div>
      ) : null}

      {/* Access Code + Student Ready Confirmation Checkbox + Start Test CTA (Screenshot 4 bottom bar) */}
      <div
        className="cbt-square-card"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
          background: "#ffffff",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1, minWidth: 260 }}>
          {needCode && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <label
                htmlFor="cbt-access-code"
                style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700, color: "#0f172a" }}
              >
                <KeyRound size={15} color="#2563eb" />
                Test Access Code (from Mentor / Admin):
              </label>
              <input
                id="cbt-access-code"
                type="text"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                placeholder="e.g. MN-7K9M2X"
                style={{
                  padding: "8px 12px",
                  border: "1px solid #cbd5e1",
                  borderRadius: 6,
                  fontSize: 14,
                  fontWeight: 700,
                  letterSpacing: "0.06em",
                  width: 190,
                  textTransform: "uppercase",
                }}
              />
            </div>
          )}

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
                I have verified my details, marking scheme, and instructions, and confirm I am ready to attend the test.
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
          className="cbt-btn cbt-btn--primary"
          style={{ padding: "11px 22px", fontSize: 14.5 }}
          disabled={!confirmed || starting || (needCode && !accessCode.trim())}
          onClick={() => onStart(accessCode.trim())}
        >
          {starting ? "Starting..." : hasActiveAttempt ? "Resume Test" : "Start Test"}
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
