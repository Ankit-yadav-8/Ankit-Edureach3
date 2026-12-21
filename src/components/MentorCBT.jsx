import React, { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  UploadCloud,
} from "lucide-react";
import {
  apiCbtMentorAttemptDetail,
  apiCbtMentorCodes,
  apiCbtMentorReviewAttempt,
  apiCbtMentorStatus,
  apiCbtMentorStudentOverview,
  apiCbtMentorUploadTestWithCode,
} from "../auth/api.js";
import ExamAnalysis from "./CBT/ExamAnalysis.jsx";

const CARD = {
  background: "#ffffff",
  border: "1px solid #e2e8f0",
  borderRadius: 10,
  padding: 18,
};

const INPUT = {
  width: "100%",
  padding: "8px 10px",
  borderRadius: 7,
  border: "1px solid #cbd5e1",
  fontSize: 13,
  color: "#0f172a",
  boxSizing: "border-box",
};

const BTN = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  padding: "8px 13px",
  borderRadius: 7,
  border: "1px solid #cbd5e1",
  background: "#ffffff",
  color: "#0f172a",
  fontSize: 12.5,
  fontWeight: 600,
  cursor: "pointer",
};

export default function MentorCBT({ token, students = [], activeStudentId = "" }) {
  const [status, setStatus] = useState(null);
  const [codes, setCodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [copied, setCopied] = useState("");

  // Upload test with code form
  const [codeInput, setCodeInput] = useState("");
  const [selectedSids, setSelectedSids] = useState([]);
  const [note, setNote] = useState("");
  const [uploading, setUploading] = useState(false);

  // Student CBT Analytics
  const [viewSid, setViewSid] = useState(activeStudentId || students[0]?.studentId || "");
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [loadingReportId, setLoadingReportId] = useState("");
  const [reviewDetail, setReviewDetail] = useState(null);

  useEffect(() => {
    setSelectedSids(students.map((s) => s.studentId).filter(Boolean));
    if (!viewSid && students[0]?.studentId) setViewSid(students[0].studentId);
  }, [students]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadMentorCbt = useCallback(async () => {
    setLoading(true);
    try {
      const [st, cRes] = await Promise.all([apiCbtMentorStatus(token), apiCbtMentorCodes(token)]);
      setStatus(st);
      setCodes(cRes.codes || []);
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
    setUploading(true);
    try {
      const res = await apiCbtMentorUploadTestWithCode(token, {
        code: codeInput.trim().toUpperCase(),
        student_ids: selectedSids,
        note: note.trim() || undefined,
      });
      setMsg({
        type: "ok",
        text: `Uploaded "${res.testTitle}" to ${res.assignedCount} student dashboard(s)! Share code ${res.code.code} with your student to start the test.`,
      });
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

  const handleOpenAttemptReview = async (attemptId) => {
    setLoadingReportId(attemptId);
    try {
      const res = await apiCbtMentorAttemptDetail(token, viewSid, attemptId);
      setReviewDetail(res);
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

  const copyCode = (c) => {
    navigator.clipboard?.writeText(c).catch(() => {});
    setCopied(c);
    setTimeout(() => setCopied(""), 2000);
  };

  if (loading) {
    return (
      <div style={{ ...CARD, textAlign: "center", padding: 36, color: "#64748b" }}>
        <Loader2 size={22} className="animate-spin" style={{ margin: "0 auto 8px" }} /> Loading CBT Portal...
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Admin Approval Status Banner */}
      <div
        style={{
          ...CARD,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
          background: status?.cbtUploadApproved ? "#f0fdf4" : "#fffbeb",
          borderColor: status?.cbtUploadApproved ? "#bbf7d0" : "#fde68a",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {status?.cbtUploadApproved ? (
            <CheckCircle2 size={20} color="#15803d" />
          ) : (
            <ShieldAlert size={20} color="#b45309" />
          )}
          <div>
            <div style={{ fontWeight: 800, fontSize: 14.5, color: "#0f172a" }}>
              CBT Upload Permission: {status?.cbtUploadApproved ? "Approved by Admin" : "Pending Admin Approval"}
            </div>
            <div style={{ fontSize: 12.5, color: "#475569" }}>
              {status?.cbtUploadApproved
                ? "Enter the specific Mentor Code given by Admin below to release a test to your mentees, then give the same code to your students."
                : "Ask Admin to approve your CBT upload permission and issue a test code before uploading tests to students."}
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
            padding: "11px 15px",
            background: msg.type === "err" ? "#fef2f2" : "#f0fdf4",
            borderColor: msg.type === "err" ? "#fecaca" : "#bbf7d0",
            color: msg.type === "err" ? "#b91c1c" : "#15803d",
            fontWeight: 700,
            fontSize: 13,
          }}
        >
          {msg.text}
        </div>
      )}

      {/* Upload Test Using Specific Admin Code */}
      <form onSubmit={handleUploadWithCode} style={CARD}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
          <UploadCloud size={17} color="#1d4ed8" /> Upload Test to Student Dashboard (With Admin Code)
        </div>
        <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "#64748b" }}>
          Admin builds the paper and provides a specific code. Enter that code here to upload the test to your students, then share the same code with students to attend.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Specific Test Code from Admin *</label>
            <input
              style={{ ...INPUT, fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase" }}
              placeholder="e.g. MN-7K9M2X"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              disabled={!status?.cbtUploadApproved}
            />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Message / Note for Student</label>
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
          <div style={{ marginTop: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
              Assign to Students ({selectedSids.length}/{students.length} selected):
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {students.map((st) => {
                const checked = selectedSids.includes(st.studentId);
                return (
                  <label
                    key={st.studentId}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "5px 10px",
                      borderRadius: 6,
                      border: `1px solid ${checked ? "#93c5fd" : "#e2e8f0"}`,
                      background: checked ? "#eff6ff" : "#f8fafc",
                      fontSize: 12,
                      fontWeight: 600,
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
                    {st.name} ({st.studentId})
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div style={{ marginTop: 14, display: "flex", justifyContent: "flex-end" }}>
          <button
            type="submit"
            disabled={!status?.cbtUploadApproved || uploading}
            style={{
              ...BTN,
              background: status?.cbtUploadApproved ? "#1d4ed8" : "#94a3b8",
              color: "#ffffff",
              borderColor: status?.cbtUploadApproved ? "#1d4ed8" : "#94a3b8",
            }}
          >
            <UploadCloud size={15} />
            {uploading ? "Uploading Test..." : "Upload Test to Student Dashboard"}
          </button>
        </div>
      </form>

      {/* Assigned Test Codes List */}
      <div style={CARD}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10, display: "flex", alignItems: "center", gap: 8 }}>
          <KeyRound size={16} color="#ff693d" /> Your CBT Test Codes (Share with Student After Uploading)
        </div>
        {codes.length === 0 ? (
          <div style={{ color: "#64748b", fontSize: 13 }}>No CBT test codes assigned yet.</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: "#f8fafc", textAlign: "left" }}>
                  <th style={{ padding: 9 }}>Code</th>
                  <th style={{ padding: 9 }}>Test</th>
                  <th style={{ padding: 9 }}>Status</th>
                  <th style={{ padding: 9 }}>Student Uses</th>
                  <th style={{ padding: 9 }}>Quick Action</th>
                </tr>
              </thead>
              <tbody>
                {codes.map((c) => (
                  <tr key={c.id} style={{ borderTop: "1px solid #f1f5f9" }}>
                    <td style={{ padding: 9, fontWeight: 800, fontFamily: "monospace", fontSize: 13.5 }}>
                      {c.code}{" "}
                      <button type="button" onClick={() => copyCode(c.code)} style={{ border: "none", background: "none", cursor: "pointer", color: "#2563eb" }} title="Copy code">
                        {copied === c.code ? <Check size={13} /> : <Copy size={13} />}
                      </button>
                    </td>
                    <td style={{ padding: 9 }}>
                      <strong>{c.test_title}</strong> ({c.question_count || 0} Qs · {c.duration_minutes}m)
                    </td>
                    <td style={{ padding: 9 }}>
                      {c.mentor_uploaded_at ? (
                        <span style={{ color: "#15803d", fontWeight: 700 }}>Uploaded to Students ✓</span>
                      ) : (
                        <span style={{ color: "#b45309", fontWeight: 700 }}>Pending Mentor Upload</span>
                      )}
                    </td>
                    <td style={{ padding: 9 }}>
                      {c.unique_students_count ?? c.used_count} student(s) ({c.used_count}/{c.max_uses} uses)
                    </td>
                    <td style={{ padding: 9 }}>
                      {!c.mentor_uploaded_at && (
                        <button type="button" style={{ ...BTN, padding: "4px 9px", fontSize: 11.5 }} onClick={() => setCodeInput(c.code)}>
                          Use Code
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Mentee CBT Performance & Attempt Review */}
      <div style={CARD}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
          <div style={{ fontWeight: 800, fontSize: 15, display: "flex", alignItems: "center", gap: 8 }}>
            <BarChart3 size={16} color="#1d4ed8" /> Mentee CBT Performance &amp; Review
          </div>
          <select style={{ ...INPUT, width: 250 }} value={viewSid} onChange={(e) => { setViewSid(e.target.value); setReviewDetail(null); }}>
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
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                  <thead>
                    <tr style={{ background: "#f8fafc", textAlign: "left" }}>
                      <th style={{ padding: 8 }}>Test</th>
                      <th style={{ padding: 8 }}>Score</th>
                      <th style={{ padding: 8 }}>Accuracy</th>
                      <th style={{ padding: 8 }}>Percentile</th>
                      <th style={{ padding: 8 }}>Review</th>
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
                          <td style={{ padding: 8, fontWeight: 700 }}>
                            {a.test_title}
                            <span style={{ marginLeft: 6, fontSize: 11, color: "#64748b", fontWeight: 600 }}>
                              (Attempt #{a.attempt_number || 1})
                            </span>
                          </td>
                          <td style={{ padding: 8 }}>{a.score} / {a.max_marks}</td>
                          <td style={{ padding: 8 }}>{a.accuracy_pct}%</td>
                          <td style={{ padding: 8 }}>
                            {showRank ? `${a.percentile}%ile` : <span style={{ color: "#64748b", fontSize: 11.5 }}>Practice (No Rank)</span>}
                          </td>
                          <td style={{ padding: 8 }}>
                            <button
                              type="button"
                              style={{ ...BTN, padding: "5px 11px", fontSize: 12, background: "#1d4ed8", color: "#fff", borderColor: "#1d4ed8" }}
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
              <div style={{ marginTop: 8, borderTop: "2px solid #e2e8f0", paddingTop: 12 }}>
                <ExamAnalysis
                  analysis={reviewDetail}
                  mentorMode
                  onBack={() => setReviewDetail(null)}
                  onSaveMentorReview={handleSaveMentorReview}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
