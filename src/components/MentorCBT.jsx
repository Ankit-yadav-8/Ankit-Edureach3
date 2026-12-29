import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Download,
  Eye,
  FileText,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import {
  apiCbtMentorAttemptDetail,
  apiCbtMentorReviewAttempt,
  apiCbtMentorStudentOverview,
  apiCbtMentorTestPaper,
  apiCbtMentorTests,
} from "../auth/api.js";
import MentorCbtReport from "./CBT/MentorCbtReport.jsx";
import MathText from "./CBT/MathText.jsx";
import { exportQuestionPaperPdf } from "../utils/exportQuestionPaperPdf.js";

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

function collectPromptImgs(q) {
  const out = [];
  const seen = new Set();
  if (q?.prompt_image_signed_url) {
    const key = q.prompt_image_url || q.prompt_image_signed_url;
    seen.add(key);
    out.push(q.prompt_image_signed_url);
  }
  if (Array.isArray(q?.prompt_images)) {
    for (const im of q.prompt_images) {
      if (!im?.signed_url) continue;
      const key = im.path || im.signed_url;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(im.signed_url);
    }
  }
  return out;
}

export default function MentorCBT({ token, students = [], activeStudentId = "" }) {
  const [mentorTests, setMentorTests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ type: "", text: "" });

  // Student CBT Analytics
  const [viewSid, setViewSid] = useState(activeStudentId || students[0]?.studentId || "");
  const [cbtSubTab, setCbtSubTab] = useState("review"); // "review" | "paper"
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [loadingReportId, setLoadingReportId] = useState("");
  const [reviewDetail, setReviewDetail] = useState(null);

  // Question Paper Preview & PDF state
  const [paperPreview, setPaperPreview] = useState(null);
  const [loadingPaperId, setLoadingPaperId] = useState("");
  const [downloadingPdfId, setDownloadingPdfId] = useState("");
  const [pdfProgressLabel, setPdfProgressLabel] = useState("");
  const lastRefreshRef = useRef(0);

  useEffect(() => {
    if (!viewSid && students[0]?.studentId) setViewSid(students[0].studentId);
  }, [students]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadMentorCbt = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const tRes = await apiCbtMentorTests(token);
      setMentorTests(Array.isArray(tRes?.tests) ? tRes.tests : []);
    } catch (e) {
      if (!silent) setMsg({ type: "err", text: e?.message || "Failed to load Mentor CBT portal" });
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadMentorCbt(false);
    lastRefreshRef.current = Date.now();
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastRefreshRef.current < 15000) return;
      lastRefreshRef.current = Date.now();
      loadMentorCbt(true);
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        lastRefreshRef.current = Date.now();
        loadMentorCbt(true);
      }
    }, 45000);
    return () => {
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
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

  const reviewSectionRef = useRef(null);
  const paperSectionRef = useRef(null);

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

  const handleViewQuestionPaper = async (testId) => {
    setMsg({ type: "", text: "" });
    setLoadingPaperId(testId);
    try {
      const data = await apiCbtMentorTestPaper(token, testId, false);
      setPaperPreview(data);
      setTimeout(() => {
        paperSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    } catch (err) {
      setMsg({ type: "err", text: err?.message || "Could not load question paper" });
    } finally {
      setLoadingPaperId("");
    }
  };

  const handleDownloadQuestionPaperPdf = async (testId) => {
    if (downloadingPdfId) return;
    setMsg({ type: "", text: "" });
    setDownloadingPdfId(testId);
    setPdfProgressLabel("Loading paper...");
    try {
      const data =
        paperPreview?.test?.id === testId && Array.isArray(paperPreview.questions)
          ? paperPreview
          : await apiCbtMentorTestPaper(token, testId, false);
      await exportQuestionPaperPdf({
        test: data.test,
        questions: data.questions || [],
        assignedStudents: data.assigned_students || [],
        token,
        onProgress: (info) => {
          if (info?.phase === "images") {
            setPdfProgressLabel(`Images ${info.done}/${info.total}...`);
          } else if (info?.phase === "rendering") {
            setPdfProgressLabel(`Page ${info.page}...`);
          }
        },
      });
    } catch (err) {
      setMsg({ type: "err", text: err?.message || "Failed to generate Question Paper PDF" });
    } finally {
      setDownloadingPdfId("");
      setPdfProgressLabel("");
    }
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

      {/* Clean 2-Tab Navigation Switcher: Review Mentee CBT + Question Paper */}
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
            onClick={() => { setCbtSubTab("paper"); loadMentorCbt(true); }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "8px 15px",
              borderRadius: 8,
              border: "none",
              background: cbtSubTab === "paper" ? CORAL : "transparent",
              color: cbtSubTab === "paper" ? "#ffffff" : "#475569",
              fontFamily: FONT_HEAD,
              fontSize: 12.5,
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: cbtSubTab === "paper" ? "0 3px 10px rgba(255,105,61,0.25)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            <FileText size={14} /> Question Paper
            {mentorTests.length > 0 && (
              <span style={{ fontSize: 11, padding: "1px 7px", borderRadius: 999, background: cbtSubTab === "paper" ? "rgba(255,255,255,0.22)" : "#fff7ed", color: cbtSubTab === "paper" ? "#fff" : CORAL }}>
                {mentorTests.length}
              </span>
            )}
          </button>
        </div>

        <button type="button" style={BTN} onClick={() => { loadMentorCbt(true); loadStudentOverview(); }} title="Refresh assigned question papers and attempts">
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {/* TAB 1: Mentee CBT Performance & Attempt Review */}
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

      {/* TAB 2: Question Papers for Tests Assigned to This Mentor's Students */}
      {cbtSubTab === "paper" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={CARD}>
            <div style={{ fontFamily: FONT_HEAD, fontWeight: 700, fontSize: 15.5, letterSpacing: "-0.015em", color: "#0f172a", marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
              <FileText size={17} color={CORAL} /> Assigned Student Question Papers ({mentorTests.length})
            </div>
            <p style={{ margin: "0 0 14px", fontSize: 13, color: "#64748b", lineHeight: 1.5 }}>
              Whenever Admin uploads and assigns a CBT test to any of your allotted students, its Question Paper and downloadable PDF automatically appear here.
            </p>

            {mentorTests.length === 0 ? (
              <div style={{ padding: "28px 16px", textAlign: "center", borderRadius: 10, border: "1px dashed #cbd5e1", background: "#f8fafc", color: "#64748b", fontSize: 13 }}>
                No CBT tests have been assigned to your allotted students yet.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {mentorTests.map((t) => {
                  const assignedList = Array.isArray(t.assigned_students) ? t.assigned_students : [];
                  return (
                    <div
                      key={t.id}
                      style={{
                        border: "1px solid #e2e8f0",
                        borderRadius: 11,
                        padding: "14px 16px",
                        background: "#fcfcfd",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: 12,
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 230 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <strong style={{ fontSize: 14.5, color: "#0f172a" }}>{t.title}</strong>
                          <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "#eff6ff", color: "#1d4ed8", textTransform: "uppercase" }}>
                            {String(t.exam_mode || "jee_main").replace("_", " ")} · {t.category}
                          </span>
                        </div>
                        <div style={{ fontSize: 12.5, color: "#475569", marginTop: 4 }}>
                          {t.subject || "General"} · {t.question_count || 0} Qs · {Number(t.total_marks || 0)} Marks · {t.duration_minutes} mins
                        </div>
                        {assignedList.length > 0 && (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 7 }}>
                            {assignedList.map((st) => (
                              <span
                                key={st.student_id}
                                style={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  padding: "2px 8px",
                                  borderRadius: 999,
                                  background: "#fff7ed",
                                  border: "1px solid #fed7aa",
                                  color: "#c2410c",
                                }}
                              >
                                {st.student_name} ({st.student_id})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          style={BTN}
                          disabled={loadingPaperId === t.id}
                          onClick={() => handleViewQuestionPaper(t.id)}
                        >
                          {loadingPaperId === t.id ? <Loader2 size={14} className="animate-spin" /> : <Eye size={14} />}
                          {loadingPaperId === t.id ? "Loading..." : "View Paper"}
                        </button>
                        <button
                          type="button"
                          style={{
                            ...BTN,
                            background: CORAL,
                            color: "#ffffff",
                            borderColor: CORAL,
                            boxShadow: "0 2px 8px rgba(255,105,61,0.22)",
                          }}
                          disabled={Boolean(downloadingPdfId)}
                          onClick={() => handleDownloadQuestionPaperPdf(t.id)}
                        >
                          {downloadingPdfId === t.id ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                          {downloadingPdfId === t.id ? (pdfProgressLabel || "Preparing PDF...") : "Download PDF"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Inline Question Paper Reader */}
          {paperPreview?.test && (
            <div ref={paperSectionRef} style={CARD}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, paddingBottom: 12, marginBottom: 14, borderBottom: "1px solid #e2e8f0" }}>
                <div>
                  <div style={{ fontFamily: FONT_HEAD, fontWeight: 800, fontSize: 16, color: "#0f2447" }}>
                    {paperPreview.test.title} — Question Paper
                  </div>
                  <div style={{ fontSize: 12.5, color: "#475569", marginTop: 2 }}>
                    {paperPreview.test.subject || "General"} · {(paperPreview.questions || []).length} Questions · {Number(paperPreview.test.total_marks || 0)} Marks · {paperPreview.test.duration_minutes} mins
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    style={{ ...BTN, background: CORAL, color: "#fff", borderColor: CORAL }}
                    disabled={Boolean(downloadingPdfId)}
                    onClick={() => handleDownloadQuestionPaperPdf(paperPreview.test.id)}
                  >
                    <Download size={14} />
                    {downloadingPdfId === paperPreview.test.id ? (pdfProgressLabel || "Preparing PDF...") : "Download PDF"}
                  </button>
                  <button type="button" style={BTN} onClick={() => setPaperPreview(null)}>
                    <X size={14} /> Close
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {(paperPreview.questions || []).map((q, idx) => {
                  const imgs = collectPromptImgs(q);
                  const opts = Array.isArray(q.options) ? q.options : [];
                  return (
                    <div key={q.id || idx} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: "12px 14px", background: "#fcfcfd" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8, paddingBottom: 6, borderBottom: "1px solid #f1f5f9" }}>
                        <div style={{ fontSize: 12.5, fontWeight: 800, color: "#0f2447" }}>
                          Q.{q.qno || idx + 1}
                          <span style={{ fontWeight: 600, color: "#64748b", marginLeft: 8 }}>
                            {q.subject}{q.chapter ? ` · ${q.chapter}` : ""}
                          </span>
                        </div>
                        <span style={{ fontSize: 11, fontWeight: 700, color: "#475569" }}>
                          +{Number(q.marks_correct ?? 4)} / {Number(q.marks_wrong ?? -1)}
                        </span>
                      </div>

                      {q.prompt_latex && (
                        <div style={{ fontSize: 13.5, lineHeight: 1.55, color: "#0f172a", marginBottom: 8 }}>
                          <MathText text={q.prompt_latex} />
                        </div>
                      )}

                      {imgs.length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                          {imgs.map((src, i) => (
                            <img
                              key={i}
                              src={src}
                              alt={`Q${q.qno || idx + 1} diagram ${i + 1}`}
                              style={{ maxHeight: 200, maxWidth: "100%", objectFit: "contain", border: "1px solid #e2e8f0", borderRadius: 6, padding: 3, background: "#fff" }}
                            />
                          ))}
                        </div>
                      )}

                      {opts.length > 0 && (
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                          {opts.map((o, oi) => {
                            const key = String(o?.key || String.fromCharCode(65 + oi)).toUpperCase();
                            return (
                              <div key={key} style={{ display: "flex", alignItems: "flex-start", gap: 6, padding: "7px 10px", borderRadius: 7, border: "1px solid #e2e8f0", background: "#ffffff", fontSize: 12.5 }}>
                                <strong style={{ color: "#1d4ed8", flexShrink: 0 }}>({key})</strong>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  {o?.text && <MathText text={o.text} />}
                                  {o?.signed_url && (
                                    <img
                                      src={o.signed_url}
                                      alt={`Option ${key}`}
                                      style={{ maxHeight: 100, maxWidth: "100%", objectFit: "contain", marginTop: 4, borderRadius: 4 }}
                                    />
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
