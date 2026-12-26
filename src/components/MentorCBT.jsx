import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldAlert,
  UploadCloud,
} from "lucide-react";
import {
  apiCbtMentorAttemptDetail,
  apiCbtMentorReviewAttempt,
  apiCbtMentorStatus,
  apiCbtMentorStudentOverview,
  apiCbtMentorTests,
  apiCbtMentorUploadTestWithCode,
} from "../auth/api.js";
import MentorCbtReport from "./CBT/MentorCbtReport.jsx";

const FONT_BODY = "'Plus Jakarta Sans', 'DM Sans', system-ui, -apple-system, sans-serif";
const FONT_HEAD = "'Sora', 'Plus Jakarta Sans', system-ui, sans-serif";
const CORAL = "#FF693D";

const CARD = {
  background: "#ffffff",
  border: "1px solid #e2e8f0",
  borderRadius: 12,
  padding: "18px 20px",
  boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
  fontFamily: FONT_BODY,
};

const INPUT = {
  width: "100%",
  padding: "9px 12px",
  borderRadius: 8,
  border: "1px solid #cbd5e1",
  fontSize: 13.5,
  fontFamily: FONT_BODY,
  color: "#0f172a",
  background: "#ffffff",
  boxSizing: "border-box",
};

const SELECT = {
  ...INPUT,
  appearance: "none",
  WebkitAppearance: "none",
  MozAppearance: "none",
  paddingRight: 34,
  lineHeight: 1.35,
  backgroundImage:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%23475569' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E\")",
  backgroundRepeat: "no-repeat",
  backgroundPosition: "right 11px center",
  backgroundSize: "14px 14px",
  cursor: "pointer",
};

const BTN = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  padding: "8px 14px",
  borderRadius: 8,
  border: "1px solid #cbd5e1",
  background: "#ffffff",
  color: "#0f172a",
  fontFamily: FONT_BODY,
  fontSize: 13,
  fontWeight: 600,
  cursor: "pointer",
};

export default function MentorCBT({ token, students = [], activeStudentId = "" }) {
  const [status, setStatus] = useState(null);
  const [mentorTests, setMentorTests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ type: "", text: "" });

  // Upload test with code form
  const [codeInput, setCodeInput] = useState("");
  const [selectedSids, setSelectedSids] = useState([]);
  const [studentFilterQuery, setStudentFilterQuery] = useState("");
  const [note, setNote] = useState("");
  const [uploading, setUploading] = useState(false);

  // Student CBT Analytics
  const [viewSid, setViewSid] = useState(activeStudentId || students[0]?.studentId || "");
  const [cbtSubTab, setCbtSubTab] = useState("review"); // "review" | "release"
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [loadingReportId, setLoadingReportId] = useState("");
  const [reviewDetail, setReviewDetail] = useState(null);

  useEffect(() => {
    setSelectedSids((prev) => {
      const valid = new Set(students.map((s) => s.studentId).filter(Boolean));
      const kept = prev.filter((id) => valid.has(id));
      if (kept.length > 0) return kept;
      return students.length === 1 && students[0]?.studentId ? [students[0].studentId] : [];
    });
    if (!viewSid && students[0]?.studentId) setViewSid(students[0].studentId);
  }, [students]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadMentorCbt = useCallback(async () => {
    setLoading(true);
    try {
      const [st, tRes] = await Promise.all([
        apiCbtMentorStatus(token),
        apiCbtMentorTests(token).catch(() => ({ tests: [] })),
      ]);
      setStatus(st);
      setMentorTests(tRes?.tests || []);
    } catch (e) {
      setMsg({ type: "err", text: e?.message || "Failed to load Mentor CBT portal" });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadMentorCbt();
  }, [loadMentorCbt]);

  const loadStudentOverview = useCallback(async () => {
    if (!viewSid) {
      setOverview(null);
      return;
    }
    setLoadingOverview(true);
    try {
      const res = await apiCbtMentorStudentOverview(token, viewSid);
      setOverview(res);
    } catch {
      setOverview(null);
    } finally {
      setLoadingOverview(false);
    }
  }, [token, viewSid]);

  useEffect(() => {
    loadStudentOverview();
  }, [loadStudentOverview]);

  const handleUploadWithCode = async (e) => {
    e.preventDefault();
    setMsg({ type: "", text: "" });
    if (!codeInput.trim()) return setMsg({ type: "err", text: "Enter the test upload code given by Admin." });
    if (students.length > 0 && selectedSids.length === 0) {
      return setMsg({ type: "err", text: "Please select at least one student to give this test to." });
    }
    setUploading(true);
    try {
      const res = await apiCbtMentorUploadTestWithCode(token, {
        code: codeInput.trim().toUpperCase(),
        student_ids: selectedSids,
        note: note.trim() || undefined,
      });
      const newlyAssigned = Number(res.assignedCount || 0);
      const alreadyAssigned = Number(res.alreadyAssignedCount || 0);
      const summaryText =
        newlyAssigned > 0 && alreadyAssigned > 0
          ? `Uploaded "${res.testTitle}" to ${newlyAssigned} new student(s) (${alreadyAssigned} already had this test). Share code ${res.code.code} with your student to start.`
          : newlyAssigned > 0
            ? `Uploaded "${res.testTitle}" to ${newlyAssigned} student dashboard(s)! Share code ${res.code.code} with your student to start the test.`
            : alreadyAssigned > 0
              ? `"${res.testTitle}" is already live on ${alreadyAssigned} selected student dashboard(s). Share code ${res.code.code} with them to start the test.`
              : `Code verified for "${res.testTitle}" (${res.code.code}), but no selected student matched.`;
      setMsg({ type: newlyAssigned + alreadyAssigned > 0 ? "ok" : "err", text: summaryText });
      setCodeInput("");
      setNote("");
      await loadMentorCbt();
      await loadStudentOverview();
    } catch (err) {
      setMsg({ type: "err", text: err?.message || "Could not upload test with this code" });
    } finally {
      setUploading(false);
    }
  };

  const reviewSectionRef = useRef(null);

  const handleOpenAttemptReview = async (attemptId) => {
    setLoadingReportId(attemptId);
    try {
      const res = await apiCbtMentorAttemptDetail(token, viewSid, attemptId);
      setReviewDetail(res);
      setTimeout(() => {
        reviewSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    } catch (err) {
      setMsg({ type: "err", text: err?.message || "Could not load attempt review" });
    } finally {
      setLoadingReportId("");
    }
  };

  const handleSaveMentorReview = async (attemptId, payload) => {
    await apiCbtMentorReviewAttempt(token, viewSid, attemptId, payload);
    setMsg({ type: "ok", text: "Mentor review feedback & question notes saved to student's report." });
    const refreshed = await apiCbtMentorAttemptDetail(token, viewSid, attemptId);
    setReviewDetail(refreshed);
    await loadStudentOverview();
  };

  if (loading) {
    return (
      <div style={{ ...CARD, textAlign: "center", padding: 36, color: "#64748b", fontSize: 13.5 }}>
        <Loader2 size={22} className="animate-spin" style={{ margin: "0 auto 8px" }} /> Loading CBT Portal...
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, fontFamily: FONT_BODY, WebkitFontSmoothing: "antialiased" }}>
      {/* Admin Approval Status Banner */}
      <div
        style={{
          ...CARD,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          background: status?.cbtUploadApproved ? "#f0fdf4" : "#fffbeb",
          borderColor: status?.cbtUploadApproved ? "#bbf7d0" : "#fde68a",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
          {status?.cbtUploadApproved ? (
            <CheckCircle2 size={20} color="#15803d" />
          ) : (
            <ShieldAlert size={20} color="#b45309" />
          )}
          <div>
            <div style={{ fontFamily: FONT_HEAD, fontWeight: 700, fontSize: 15, letterSpacing: "-0.015em", color: "#0f172a" }}>
              CBT Upload Permission: {status?.cbtUploadApproved ? "Approved by Admin" : "Pending Admin Approval"}
            </div>
            <div style={{ fontSize: 13, color: "#475569", marginTop: 2, lineHeight: 1.45 }}>
              {status?.cbtUploadApproved
                ? "Enter the confidential code provided to you by Admin below to upload a test to your mentees, then share the same code with students to begin."
                : "Ask Admin to approve your CBT upload permission and share a confidential test code with you before uploading tests to students."}
            </div>
          </div>
        </div>
        <button type="button" style={BTN} onClick={loadMentorCbt}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {msg.text && (
        <div
          style={{
            ...CARD,
            padding: "11px 16px",
            background: msg.type === "err" ? "#fef2f2" : "#f0fdf4",
            borderColor: msg.type === "err" ? "#fecaca" : "#bbf7d0",
            color: msg.type === "err" ? "#b91c1c" : "#15803d",
            fontWeight: 600,
            fontSize: 13.5,
          }}
        >
          {msg.text}
        </div>
      )}

      {/* Clean 2-Tab Navigation Switcher */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "inline-flex", background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 11, padding: 4, gap: 4, boxShadow: "0 1px 3px rgba(15,23,42,0.03)" }}>
          <button
            type="button"
            onClick={() => setCbtSubTab("review")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "8px 15px",
              borderRadius: 8,
              border: "none",
              background: cbtSubTab === "review" ? CORAL : "transparent",
              color: cbtSubTab === "review" ? "#ffffff" : "#475569",
              fontFamily: FONT_HEAD,
              fontSize: 12.5,
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: cbtSubTab === "review" ? "0 3px 10px rgba(255,105,61,0.25)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            <BarChart3 size={14} /> Review Mentee CBT
            {overview?.attempts?.length > 0 && (
              <span style={{ fontSize: 11, padding: "1px 7px", borderRadius: 999, background: cbtSubTab === "review" ? "rgba(255,255,255,0.22)" : "#fff7ed", color: cbtSubTab === "review" ? "#fff" : CORAL }}>
                {overview.attempts.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCbtSubTab("release")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "8px 15px",
              borderRadius: 8,
              border: "none",
              background: cbtSubTab === "release" ? CORAL : "transparent",
              color: cbtSubTab === "release" ? "#ffffff" : "#475569",
              fontFamily: FONT_HEAD,
              fontSize: 12.5,
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: cbtSubTab === "release" ? "0 3px 10px rgba(255,105,61,0.25)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            <UploadCloud size={14} /> Release Test with Code
            {mentorTests.length > 0 && (
              <span style={{ fontSize: 11, padding: "1px 7px", borderRadius: 999, background: cbtSubTab === "release" ? "rgba(255,255,255,0.22)" : "#fff7ed", color: cbtSubTab === "release" ? "#fff" : CORAL }}>
                {mentorTests.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Upload Test Using Confidential Admin Code */}
      {cbtSubTab === "release" && (
      <form onSubmit={handleUploadWithCode} style={CARD}>
        <div style={{ fontFamily: FONT_HEAD, fontWeight: 700, fontSize: 15.5, letterSpacing: "-0.015em", color: "#0f172a", marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
          <UploadCloud size={17} color={CORAL} /> Upload Test to Student Dashboard (With Admin Code)
        </div>
        <p style={{ margin: "0 0 14px", fontSize: 13, color: "#64748b", lineHeight: 1.5 }}>
          Admin prepares the paper and gives you a confidential access code privately. Enter that code below to release the test to your assigned students, then share the same code with students to attend.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          <div>
            <label style={{ fontSize: 12.5, fontWeight: 600, color: "#334155", display: "block", marginBottom: 5 }}>
              Confidential Test Code from Admin *
            </label>
            <input
              style={{
                ...INPUT,
                fontWeight: codeInput ? 700 : 500,
                letterSpacing: codeInput ? "0.08em" : "normal",
              }}
              placeholder="e.g. MN-7K9M2X"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              disabled={!status?.cbtUploadApproved}
            />
          </div>
          <div>
            <label style={{ fontSize: 12.5, fontWeight: 600, color: "#334155", display: "block", marginBottom: 5 }}>
              Message / Note for Student
            </label>
            <input
              style={INPUT}
              placeholder="Optional instructions or deadline..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={!status?.cbtUploadApproved}
            />
          </div>
        </div>

        {students.length > 0 && (
          <div style={{ marginTop: 14, padding: "12px 14px", borderRadius: 10, border: "1px solid #e2e8f0", background: "#f8fafc" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 9 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
                Give Test to Which Student? ({selectedSids.length}/{students.length} selected)
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <button
                  type="button"
                  style={{ ...BTN, padding: "4px 10px", fontSize: 11.5 }}
                  onClick={() => setSelectedSids(students.map((s) => s.studentId).filter(Boolean))}
                >
                  Select All
                </button>
                <button
                  type="button"
                  style={{ ...BTN, padding: "4px 10px", fontSize: 11.5 }}
                  onClick={() => setSelectedSids([])}
                >
                  Clear
                </button>
                {Array.from(new Set(students.map((s) => s.batchLabel || s.plan).filter(Boolean))).length > 1 &&
                  Array.from(new Set(students.map((s) => s.batchLabel || s.plan).filter(Boolean))).map((bLabel) => (
                    <button
                      key={bLabel}
                      type="button"
                      style={{ ...BTN, padding: "4px 10px", fontSize: 11.5, borderColor: "#fed7aa", color: CORAL, background: "#fff7ed" }}
                      onClick={() =>
                        setSelectedSids(
                          students.filter((s) => (s.batchLabel || s.plan) === bLabel).map((s) => s.studentId)
                        )
                      }
                    >
                      Only {bLabel}
                    </button>
                  ))}
              </div>
            </div>

            {students.length > 4 && (
              <input
                type="text"
                placeholder="Search student by name, ID, or batch..."
                value={studentFilterQuery}
                onChange={(e) => setStudentFilterQuery(e.target.value)}
                style={{ ...INPUT, marginBottom: 9, padding: "7px 11px", fontSize: 12.5 }}
              />
            )}

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {students
                .filter((st) => {
                  const q = studentFilterQuery.trim().toLowerCase();
                  if (!q) return true;
                  return `${st.name} ${st.studentId} ${st.batchLabel || ""} ${st.plan || ""}`
                    .toLowerCase()
                    .includes(q);
                })
                .map((st) => {
                  const checked = selectedSids.includes(st.studentId);
                  const batchTag =
                    st.batchLabel ||
                    (st.plan ? String(st.plan).replace(/^mentor-|-6m$|-intl$/g, "").toUpperCase() : "");
                  return (
                    <label
                      key={st.studentId}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 7,
                        padding: "7px 11px",
                        borderRadius: 8,
                        border: `1.5px solid ${checked ? CORAL : "#cbd5e1"}`,
                        background: checked ? "#fff7ed" : "#ffffff",
                        fontSize: 12.5,
                        fontWeight: 600,
                        color: "#0f172a",
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedSids((prev) =>
                            prev.includes(st.studentId)
                              ? prev.filter((x) => x !== st.studentId)
                              : [...prev, st.studentId]
                          )
                        }
                      />
                      <span>{st.name}</span>
                      <span style={{ fontSize: 11.5, color: "#475569", fontFamily: "monospace" }}>
                        ({st.studentId})
                      </span>
                      {batchTag && (
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: "2px 6px",
                            borderRadius: 999,
                            background: batchTag.toLowerCase().includes("neet") ? "#fef3c7" : "#fff7ed",
                            color: batchTag.toLowerCase().includes("neet") ? "#92400e" : CORAL,
                          }}
                        >
                          {batchTag}
                        </span>
                      )}
                    </label>
                  );
                })}
            </div>
          </div>
        )}

        <div style={{ marginTop: 16, display: "flex", justifyContent: "flex-end" }}>
          <button
            type="submit"
            disabled={!status?.cbtUploadApproved || uploading}
            style={{
              ...BTN,
              background: status?.cbtUploadApproved ? CORAL : "#94a3b8",
              color: "#ffffff",
              borderColor: status?.cbtUploadApproved ? CORAL : "#94a3b8",
              padding: "9px 16px",
              boxShadow: status?.cbtUploadApproved ? "0 3px 10px rgba(255,105,61,0.25)" : "none",
            }}
          >
            <UploadCloud size={15} />
            {uploading ? "Uploading Test..." : "Upload Test to Student Dashboard"}
          </button>
        </div>
      </form>
      )}

      {/* Tests Released to Mentor Dashboard by Admin (Codes kept confidential) */}
      {cbtSubTab === "release" && mentorTests.length > 0 && (
        <div style={CARD}>
          <div style={{ fontFamily: FONT_HEAD, fontWeight: 700, fontSize: 15, letterSpacing: "-0.015em", color: "#0f172a", marginBottom: 4 }}>
            Available CBT Tests Released by Admin ({mentorTests.length})
          </div>
          <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "#64748b" }}>
            Ask Admin privately for the confidential code for any test below, then enter it above to release that test to your students.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
            {mentorTests.map((t) => (
              <div
                key={t.id}
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: 9,
                  padding: "11px 13px",
                  background: "#f8fafc",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 13.5, color: "#0f172a" }}>{t.title}</div>
                <div style={{ fontSize: 12, color: "#475569" }}>
                  {t.subject || "JEE"} · {t.question_count || 0} Qs · {Number(t.total_marks || 0)} Marks · {t.duration_minutes} mins
                </div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: t.is_published ? "#15803d" : CORAL, marginTop: 2 }}>
                  {t.is_published ? "Live for Student Access" : "Ready for Mentor Upload (Ask Admin for Code)"}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Mentee CBT Performance & Attempt Review */}
      {cbtSubTab === "review" && (
      <div style={CARD}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
          <div style={{ fontFamily: FONT_HEAD, fontWeight: 700, fontSize: 15.5, letterSpacing: "-0.015em", color: "#0f172a", display: "flex", alignItems: "center", gap: 8 }}>
            <BarChart3 size={16} color={CORAL} /> Mentee CBT Performance &amp; Review
          </div>
          <select style={{ ...SELECT, width: 250 }} value={viewSid} onChange={(e) => { setViewSid(e.target.value); setReviewDetail(null); }}>
            {students.map((st) => (
              <option key={st.studentId} value={st.studentId}>
                {st.name} ({st.studentId})
              </option>
            ))}
          </select>
        </div>

        {loadingOverview ? (
          <div style={{ color: "#64748b", fontSize: 13 }}>Loading mentee CBT stats...</div>
        ) : !overview ? (
          <div style={{ color: "#64748b", fontSize: 13 }}>Select a student to inspect their CBT analytics.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {overview.attempts?.length === 0 ? (
              <div style={{ color: "#64748b", fontSize: 13 }}>This student hasn't submitted any CBT tests yet.</div>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: "#f8fafc", textAlign: "left" }}>
                      <th style={{ padding: 9, fontWeight: 600, color: "#475569" }}>Test</th>
                      <th style={{ padding: 9, fontWeight: 600, color: "#475569" }}>Score</th>
                      <th style={{ padding: 9, fontWeight: 600, color: "#475569" }}>Accuracy</th>
                      <th style={{ padding: 9, fontWeight: 600, color: "#475569" }}>Percentile</th>
                      <th style={{ padding: 9, fontWeight: 600, color: "#475569" }}>Review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.attempts.map((a) => {
                      const showRank =
                        a.category === "full" &&
                        (a.exam_mode === "jee_main" || a.exam_mode === "jee_advanced") &&
                        a.percentile != null;
                      return (
                        <tr key={a.id} style={{ borderTop: "1px solid #f1f5f9" }}>
                          <td style={{ padding: 9, fontWeight: 600, color: "#0f172a" }}>
                            {a.test_title}
                            <span style={{ marginLeft: 6, fontSize: 11.5, color: "#64748b", fontWeight: 500 }}>
                              (Attempt #{a.attempt_number || 1})
                            </span>
                          </td>
                          <td style={{ padding: 9 }}>{a.score} / {a.max_marks}</td>
                          <td style={{ padding: 9 }}>{a.accuracy_pct}%</td>
                          <td style={{ padding: 9 }}>
                            {showRank ? `${a.percentile}%ile` : <span style={{ color: "#64748b", fontSize: 12 }}>Practice (No Rank)</span>}
                          </td>
                          <td style={{ padding: 9 }}>
                            <button
                              type="button"
                              style={{ ...BTN, padding: "6px 13px", fontSize: 12, background: CORAL, color: "#fff", borderColor: CORAL, boxShadow: "0 2px 8px rgba(255,105,61,0.22)" }}
                              disabled={loadingReportId === a.id}
                              onClick={() => handleOpenAttemptReview(a.id)}
                            >
                              {loadingReportId === a.id ? "Loading..." : "View Complete Report"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {reviewDetail && (
              <div ref={reviewSectionRef} style={{ marginTop: 10, borderTop: "2px solid #e2e8f0", paddingTop: 14 }}>
                <MentorCbtReport
                  analysis={reviewDetail}
                  onClose={() => setReviewDetail(null)}
                  onSaveMentorReview={handleSaveMentorReview}
                />
              </div>
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
