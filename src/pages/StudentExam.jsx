import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext.jsx";
import {
  apiCbtAnnotateAnswer,
  apiCbtAttemptAnalysis,
  apiCbtAttempts,
  apiCbtAutosaveAnswer,
  apiCbtInstructions,
  apiCbtMistakeNotebook,
  apiCbtReportIssue,
  apiCbtRetryMistake,
  apiCbtSaveReflection,
  apiCbtStartTest,
  apiCbtSubmitAttempt,
  apiCbtSyncAttempt,
  apiCbtTests,
  apiCbtUpdateMistake,
  apiCbtUploadPhoto,
} from "../auth/api.js";
import ExamHeader from "../components/CBT/ExamHeader.jsx";
import StudentInfo from "../components/CBT/StudentInfo.jsx";
import SubjectTabs from "../components/CBT/SubjectTabs.jsx";
import QuestionStatus from "../components/CBT/QuestionStatus.jsx";
import QuestionPalette from "../components/CBT/QuestionPalette.jsx";
import QuestionPanel from "../components/CBT/QuestionPanel.jsx";
import ExamFooter from "../components/CBT/ExamFooter.jsx";
import ExamInstructions from "../components/CBT/ExamInstructions.jsx";
import ExamAnalysis from "../components/CBT/ExamAnalysis.jsx";
import IssueReportModal from "../components/CBT/IssueReportModal.jsx";
import MathText from "../components/CBT/MathText.jsx";
import "../styles/exam.css";

function isAnswerEmpty(qType, val) {
  if (val === null || val === undefined) return true;
  if (qType === "multi") return !Array.isArray(val) || val.length === 0;
  return String(val).trim() === "";
}

export default function StudentExam() {
  const { user, token, openLogin } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const urlPlan = searchParams.get("plan") || "";

  // Views: 'dashboard' | 'instructions' | 'exam' | 'analysis'
  const [view, setView] = useState("dashboard");
  const [dashTab, setDashTab] = useState("tests"); // 'tests' | 'mistakes' | 'history'

  // Dashboard State
  const [loadingDash, setLoadingDash] = useState(true);
  const [dashError, setDashError] = useState("");
  const [profile, setProfile] = useState(null);
  const [tests, setTests] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [mistakes, setMistakes] = useState([]);
  const [retryInputs, setRetryInputs] = useState({});
  const [retryFeedback, setRetryFeedback] = useState({});

  // Instructions State
  const [instData, setInstData] = useState(null);
  const [loadingInst, setLoadingInst] = useState(false);
  const [startingExam, setStartingExam] = useState(false);
  const [startError, setStartError] = useState("");

  // Live Exam Session State
  const [examTest, setExamTest] = useState(null);
  const [examSections, setExamSections] = useState([]);
  const [examAttempt, setExamAttempt] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [paletteStates, setPaletteStates] = useState({});
  const [timeSpent, setTimeSpent] = useState({});
  const [activeQId, setActiveQId] = useState("");
  const [activeSectionKey, setActiveSectionKey] = useState("");
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [endsAtMs, setEndsAtMs] = useState(0);
  const [testRevision, setTestRevision] = useState(1);
  const [zoomPct, setZoomPct] = useState(100);
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [syncNotice, setSyncNotice] = useState("");

  // Modals
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [instructionsModalOpen, setInstructionsModalOpen] = useState(false);
  const [paperModalOpen, setPaperModalOpen] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  const [reportModal, setReportModal] = useState({ open: false, mode: "portal", question: null });

  // Analysis State
  const [analysisData, setAnalysisData] = useState(null);
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);

  // Ref for exact active-question elapsed tracking without stale closures
  const activeStartRef = useRef(Date.now());
  const stateRef = useRef({});
  stateRef.current = {
    examAttempt,
    examTest,
    questions,
    answers,
    paletteStates,
    timeSpent,
    activeQId,
    testRevision,
  };

  const loadDashboard = useCallback(async () => {
    if (!token) {
      setLoadingDash(false);
      return;
    }
    setLoadingDash(true);
    setDashError("");
    try {
      const [tData, attData, nbData] = await Promise.all([
        apiCbtTests(token, urlPlan),
        apiCbtAttempts(token, urlPlan),
        apiCbtMistakeNotebook(token, urlPlan),
      ]);
      setProfile(tData.profile || null);
      setTests(tData.tests || []);
      setAssignments(tData.assignments || []);
      setAttempts(attData.attempts || []);
      setMistakes(nbData.entries || []);
    } catch (e) {
      setDashError(e?.message || "Could not load CBT Test Portal");
    } finally {
      setLoadingDash(false);
    }
  }, [token, urlPlan]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Group questions into subject/section tabs seamlessly
  const groupedSections = useMemo(() => {
    if (!questions.length) return [];
    const secNameById = new Map((examSections || []).map((s) => [s.id, s.name]));
    const groups = new Map();

    for (const q of questions) {
      const key = q.section_id || q.subject || "General";
      const label = (q.section_id && secNameById.get(q.section_id)) || q.subject || "General";
      if (!groups.has(key)) groups.set(key, { key, label, questions: [] });
      groups.get(key).questions.push(q);
    }
    return Array.from(groups.values());
  }, [questions, examSections]);

  const currentQuestion = useMemo(
    () => questions.find((q) => q.id === activeQId) || questions[0] || null,
    [questions, activeQId]
  );

  const activeSectionQuestions = useMemo(() => {
    const grp = groupedSections.find((g) => g.key === activeSectionKey);
    return grp ? grp.questions : questions;
  }, [groupedSections, activeSectionKey, questions]);

  const paletteCounts = useMemo(() => {
    const c = { answered: 0, not_answered: 0, not_visited: 0, marked: 0, answered_marked: 0 };
    for (const q of questions) {
      const st = paletteStates[q.id] || "not_visited";
      c[st] = (c[st] || 0) + 1;
    }
    return c;
  }, [questions, paletteStates]);

  // ── Photo Upload Handler ─────────────────────────────────────────────────
  const handleUploadPhoto = async (dataUrl) => {
    const res = await apiCbtUploadPhoto(token, urlPlan, { dataUrl });
    setProfile((prev) => ({
      ...(prev || {}),
      photoSignedUrl: res.photoSignedUrl,
      hasPhoto: true,
    }));
    setInstData((prev) =>
      prev
        ? {
            ...prev,
            profile: { ...prev.profile, photoSignedUrl: res.photoSignedUrl, hasPhoto: true },
          }
        : prev
    );
  };

  // ── Open Pre-Exam Instructions Screen ────────────────────────────────────
  const handleOpenTest = async (testId) => {
    setStartError("");
    setLoadingInst(true);
    try {
      const d = await apiCbtInstructions(token, testId, urlPlan);
      setInstData(d);
      setView("instructions");
    } catch (e) {
      setDashError(e?.message || "Failed to load test instructions");
    } finally {
      setLoadingInst(false);
    }
  };

  // ── Start or Resume Exam Session ─────────────────────────────────────────
  const handleStartExam = async (accessCode) => {
    if (!instData?.test?.id) return;
    setStartingExam(true);
    setStartError("");
    try {
      const session = await apiCbtStartTest(token, instData.test.id, urlPlan, accessCode);
      const qs = session.questions || [];
      const ansMap = {};
      const palMap = {};
      const timeMap = {};

      for (const q of qs) {
        palMap[q.id] = "not_visited";
        timeMap[q.id] = 0;
      }
      for (const saved of session.savedAnswers || []) {
        ansMap[saved.question_id] = saved.answer_payload;
        palMap[saved.question_id] = saved.palette_state || "not_visited";
        timeMap[saved.question_id] = Number(saved.time_spent_seconds || 0);
      }

      const firstQ = qs[0];
      if (firstQ && (!palMap[firstQ.id] || palMap[firstQ.id] === "not_visited")) {
        palMap[firstQ.id] = isAnswerEmpty(firstQ.question_type, ansMap[firstQ.id]) ? "not_answered" : "answered";
      }

      setExamTest(session.test);
      setExamSections(session.sections || []);
      setExamAttempt(session.attempt);
      setQuestions(qs);
      setAnswers(ansMap);
      setPaletteStates(palMap);
      setTimeSpent(timeMap);
      setActiveQId(firstQ?.id || "");
      setActiveSectionKey(firstQ ? firstQ.section_id || firstQ.subject || "General" : "");
      setTestRevision(Number(session.test?.revision || 1));

      const ends = session.timer?.ends_at ? new Date(session.timer.ends_at).getTime() : Date.now() + 180 * 60000;
      setEndsAtMs(ends);
      setRemainingSeconds(Number(session.timer?.remaining_seconds ?? Math.max(0, Math.floor((ends - Date.now()) / 1000))));
      activeStartRef.current = Date.now();
      setView("exam");
    } catch (e) {
      setStartError(e?.message || "Could not start test");
    } finally {
      setStartingExam(false);
    }
  };

  // ── Compute Active Question Elapsed Time Helper ──────────────────────────
  const flushCurrentQuestionSeconds = useCallback((qid) => {
    const delta = Math.max(0, Math.round((Date.now() - activeStartRef.current) / 1000));
    activeStartRef.current = Date.now();
    if (!qid) return 0;
    const updated = Number(stateRef.current.timeSpent[qid] || 0) + delta;
    setTimeSpent((prev) => ({ ...prev, [qid]: updated }));
    return updated;
  }, []);

  // ── Persist Single Question State to PostgreSQL ──────────────────────────
  const persistQuestion = useCallback(
    async (q, overrideAns, overridePalette, eventType = "save_answer", visitInc = 0) => {
      const attempt = stateRef.current.examAttempt;
      if (!attempt?.id || !q?.id) return;

      const secs =
        q.id === stateRef.current.activeQId
          ? flushCurrentQuestionSeconds(q.id)
          : Number(stateRef.current.timeSpent[q.id] || 0);

      const totalElapsed = Math.max(
        0,
        Math.floor((Date.now() - new Date(attempt.started_at || Date.now()).getTime()) / 1000)
      );

      setSavingAnswer(true);
      try {
        await apiCbtAutosaveAnswer(token, attempt.id, urlPlan, {
          question_id: q.id,
          answer_payload: overrideAns === undefined ? stateRef.current.answers[q.id] ?? null : overrideAns,
          palette_state: overridePalette || stateRef.current.paletteStates[q.id] || "not_answered",
          time_spent_seconds: secs,
          event_type: eventType,
          elapsed_seconds: totalElapsed,
          visit_increment: visitInc,
        });
      } catch {
        // Resilient: local state remains intact; final submit flushes all responses too
      } finally {
        setSavingAnswer(false);
      }
    },
    [token, urlPlan, flushCurrentQuestionSeconds]
  );

  // ── Final Submit to Backend Evaluator ────────────────────────────────────
  const handleConfirmSubmit = useCallback(async () => {
    const { examAttempt: att, questions: qs, answers: ansMap, paletteStates: palMap, timeSpent: tMap, activeQId: curId } =
      stateRef.current;
    if (!att?.id || submitting) return;

    setSubmitting(true);
    try {
      const curSecs = curId ? flushCurrentQuestionSeconds(curId) : 0;
      const mergedTime = curId ? { ...tMap, [curId]: curSecs } : tMap;
      const payload = qs.map((q) => ({
        question_id: q.id,
        answer_payload: ansMap[q.id] ?? null,
        palette_state: palMap[q.id] || "not_visited",
        time_spent_seconds: Number(mergedTime[q.id] || 0),
      }));

      const totalElapsed = Math.max(
        0,
        Math.floor((Date.now() - new Date(att.started_at || Date.now()).getTime()) / 1000)
      );

      await apiCbtSubmitAttempt(token, att.id, urlPlan, {
        answers: payload,
        total_elapsed_seconds: totalElapsed,
      });

      setSubmitModalOpen(false);
      setLoadingAnalysis(true);
      const analysis = await apiCbtAttemptAnalysis(token, att.id, urlPlan);
      setAnalysisData(analysis);
      setView("analysis");
      loadDashboard();
    } catch (e) {
      setSyncNotice(e?.message || "Submit failed — retrying autosave...");
    } finally {
      setSubmitting(false);
      setLoadingAnalysis(false);
    }
  }, [token, urlPlan, submitting, flushCurrentQuestionSeconds, loadDashboard]);

  // ── Live Countdown Timer + Auto-Submit at Zero ───────────────────────────
  const autoSubmitFiredRef = useRef(false);
  useEffect(() => {
    if (view !== "exam" || !endsAtMs) return undefined;
    autoSubmitFiredRef.current = false;

    const tick = () => {
      const left = Math.max(0, Math.floor((endsAtMs - Date.now()) / 1000));
      setRemainingSeconds(left);
      if (left === 0 && !autoSubmitFiredRef.current) {
        autoSubmitFiredRef.current = true;
        handleConfirmSubmit();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [view, endsAtMs, handleConfirmSubmit]);

  // ── Sync Timer & Live Question/Diagram Fixes From Server Every 20s ────────
  const runLiveSync = useCallback(async () => {
    const { examAttempt: att, testRevision: rev } = stateRef.current;
    if (!att?.id || view !== "exam") return;
    try {
      const s = await apiCbtSyncAttempt(token, att.id, urlPlan, rev, false);
      if (s.timer?.ends_at) {
        const nextEnd = new Date(s.timer.ends_at).getTime();
        setEndsAtMs(nextEnd);
        setRemainingSeconds(Number(s.timer.remaining_seconds || 0));
      }
      if (s.refreshedQuestions && Array.isArray(s.refreshedQuestions)) {
        setQuestions(s.refreshedQuestions);
        setTestRevision(Number(s.test_revision || rev));
        setSyncNotice("Updated question/diagram synced live from Admin.");
        setTimeout(() => setSyncNotice(""), 5000);
      }
    } catch {
      // Silent background sync retry next cycle
    }
  }, [token, urlPlan, view]);

  useEffect(() => {
    if (view !== "exam") return undefined;
    const id = setInterval(runLiveSync, 20000);
    const onVis = () => {
      if (document.visibilityState === "visible") runLiveSync();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [view, runLiveSync]);

  // ── Question Navigation & Immediate Palette Updates ──────────────────────
  const moveToQuestion = useCallback(
    async (targetQId) => {
      const curQ = stateRef.current.questions.find((q) => q.id === stateRef.current.activeQId);
      const nextQ = stateRef.current.questions.find((q) => q.id === targetQId);
      if (!nextQ) return;

      if (curQ && curQ.id !== nextQ.id) {
        await persistQuestion(curQ, undefined, undefined, "visit", 0);
      }

      setActiveQId(nextQ.id);
      setActiveSectionKey(nextQ.section_id || nextQ.subject || "General");
      activeStartRef.current = Date.now();

      setPaletteStates((prev) => {
        if (prev[nextQ.id] && prev[nextQ.id] !== "not_visited") return prev;
        const empty = isAnswerEmpty(nextQ.question_type, stateRef.current.answers[nextQ.id]);
        return { ...prev, [nextQ.id]: empty ? "not_answered" : "answered" };
      });
    },
    [persistQuestion]
  );

  const handleSelectSection = (secKey) => {
    setActiveSectionKey(secKey);
    const grp = groupedSections.find((g) => g.key === secKey);
    if (grp?.questions?.[0]) {
      moveToQuestion(grp.questions[0].id);
    }
  };

  // Requirement #1: Question palette updates immediately when student selects/edits an answer
  const handleAnswerChange = (newVal) => {
    if (!currentQuestion) return;
    const qid = currentQuestion.id;
    const empty = isAnswerEmpty(currentQuestion.question_type, newVal);

    setAnswers((prev) => ({ ...prev, [qid]: newVal }));
    setPaletteStates((prev) => {
      const wasMarked = prev[qid] === "marked" || prev[qid] === "answered_marked";
      const nextState = empty
        ? wasMarked
          ? "marked"
          : "not_answered"
        : wasMarked
          ? "answered_marked"
          : "answered";
      return { ...prev, [qid]: nextState };
    });
  };

  // Requirement #2: Save & Next
  const handleSaveNext = async () => {
    if (!currentQuestion) return;
    const val = answers[currentQuestion.id] ?? null;
    const empty = isAnswerEmpty(currentQuestion.question_type, val);
    const nextState = empty ? "not_answered" : "answered";

    setPaletteStates((prev) => ({ ...prev, [currentQuestion.id]: nextState }));
    await persistQuestion(currentQuestion, val, nextState, empty ? "visit" : "save_answer", 1);

    const curIdx = questions.findIndex((q) => q.id === currentQuestion.id);
    if (curIdx >= 0 && curIdx < questions.length - 1) {
      moveToQuestion(questions[curIdx + 1].id);
    }
  };

  // Requirement #3: Mark for Review & Next
  const handleMarkReviewNext = async () => {
    if (!currentQuestion) return;
    const val = answers[currentQuestion.id] ?? null;
    const empty = isAnswerEmpty(currentQuestion.question_type, val);
    const nextState = empty ? "marked" : "answered_marked";

    setPaletteStates((prev) => ({ ...prev, [currentQuestion.id]: nextState }));
    await persistQuestion(currentQuestion, val, nextState, "mark_review", 1);

    const curIdx = questions.findIndex((q) => q.id === currentQuestion.id);
    if (curIdx >= 0 && curIdx < questions.length - 1) {
      moveToQuestion(questions[curIdx + 1].id);
    }
  };

  // Requirement #4: Clear Response
  const handleClearResponse = async () => {
    if (!currentQuestion) return;
    const nextState = "not_answered";
    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: null }));
    setPaletteStates((prev) => ({ ...prev, [currentQuestion.id]: nextState }));
    await persistQuestion(currentQuestion, null, nextState, "clear_answer", 0);
  };

  const handleOpenAnalysis = async (attemptId) => {
    setLoadingAnalysis(true);
    try {
      const d = await apiCbtAttemptAnalysis(token, attemptId, urlPlan);
      setAnalysisData(d);
      setView("analysis");
    } catch (e) {
      setDashError(e?.message || "Could not load test analysis");
    } finally {
      setLoadingAnalysis(false);
    }
  };

  const handleAnnotateAnswer = async (attemptId, qId, patch) => {
    const res = await apiCbtAnnotateAnswer(token, attemptId, qId, urlPlan, patch);
    setAnalysisData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        review: prev.review.map((r) =>
          r.id === qId
            ? {
                ...r,
                attempt_answer: {
                  ...r.attempt_answer,
                  ...res.answer,
                },
              }
            : r
        ),
      };
    });
  };

  const handleRetryMistake = async (entry) => {
    const rawAns = retryInputs[entry.id];
    const res = await apiCbtRetryMistake(token, entry.id, urlPlan, rawAns);
    setRetryFeedback((prev) => ({ ...prev, [entry.id]: res }));
    setMistakes((prev) => prev.map((m) => (m.id === entry.id ? { ...m, ...res.entry } : m)));
  };

  // ── Auth Guard ───────────────────────────────────────────────────────────
  if (!user || !token) {
    return (
      <div className="cbt-root" style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <div className="cbt-square-card" style={{ maxWidth: 440, textAlign: "center" }}>
          <span className="cbt-cp-badge" style={{ width: 42, height: 42, fontSize: 15, marginBottom: 10 }}>CP</span>
          <h2 style={{ margin: "6px 0 8px", fontSize: 20, fontWeight: 800 }}>Campus Point CBT Portal</h2>
          <p style={{ margin: "0 0 18px", fontSize: 13.5, color: "#475569" }}>
            Sign in with your enrolled mentorship student account to access tests, timers, and analytics.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
            <button type="button" className="cbt-btn" onClick={() => navigate("/mentorship-dashboard")}>
              Back to Console
            </button>
            <button type="button" className="cbt-btn cbt-btn--primary" onClick={() => openLogin?.()}>
              Sign In
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // VIEW 1: EXAM PORTAL (Full NTA Screen — Screenshot 3)
  // ══════════════════════════════════════════════════════════════════════════
  if (view === "exam" && examTest && examAttempt) {
    const activeSectionObj = groupedSections.find((g) => g.key === activeSectionKey) || groupedSections[0];
    const isLastQ = questions.findIndex((q) => q.id === currentQuestion?.id) === questions.length - 1;
    const hasCurrentAns = currentQuestion ? !isAnswerEmpty(currentQuestion.question_type, answers[currentQuestion.id]) : false;

    return (
      <div className="cbt-shell">
        <ExamHeader
          testTitle={examTest.title}
          testNumber={`CP-${String(examTest.exam_mode || "JEE").toUpperCase().slice(0, 3)}-${String(examTest.id).slice(0, 6).toUpperCase()}`}
          studentName={profile?.studentName || examAttempt.student_name}
          studentId={profile?.studentId || examAttempt.student_id}
          mentorName={profile?.mentorName || "Campus Point Mentor"}
          remainingSeconds={remainingSeconds}
          zoomPct={zoomPct}
          onCycleZoom={() => setZoomPct((z) => (z === 100 ? 115 : z === 115 ? 130 : 100))}
          onOpenInstructions={() => setInstructionsModalOpen(true)}
          onOpenPaper={() => setPaperModalOpen(true)}
          onOpenReport={(mode) => setReportModal({ open: true, mode: mode || "portal", question: null })}
        />

        {syncNotice && (
          <div style={{ background: "#ecfdf5", color: "#065f46", borderBottom: "1px solid #a7f3d0", padding: "6px 18px", fontSize: 12.5, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span>{syncNotice}</span>
            <button type="button" onClick={() => setSyncNotice("")} style={{ background: "none", border: "none", cursor: "pointer", color: "#065f46" }}>
              <X size={14} />
            </button>
          </div>
        )}

        <div className="cbt-body">
          <div className="cbt-left-pane">
            <SubjectTabs
              sections={groupedSections}
              activeSectionKey={activeSectionObj?.key || ""}
              onSelectSection={handleSelectSection}
              currentQuestion={currentQuestion}
            />

            <QuestionPanel
              question={currentQuestion}
              totalQuestions={questions.length}
              value={currentQuestion ? answers[currentQuestion.id] : null}
              zoomPct={zoomPct}
              onChangeAnswer={handleAnswerChange}
              onZoomImage={(url, title) => setLightbox({ url, title })}
              onReportQuestion={(q) => setReportModal({ open: true, mode: "question", question: q })}
            />

            <ExamFooter
              saving={savingAnswer}
              hasAnswer={hasCurrentAns}
              isLastQuestion={isLastQ}
              onMarkReviewNext={handleMarkReviewNext}
              onClearResponse={handleClearResponse}
              onSaveNext={handleSaveNext}
              onRequestSubmit={() => setSubmitModalOpen(true)}
            />
          </div>

          <aside className="cbt-right-pane">
            <StudentInfo profile={profile} variant="sidebar" />
            <div className="cbt-palette-card">
              <div className="cbt-palette-card-head">Question Palette</div>
              <div className="cbt-palette-split">
                <div className="cbt-palette-split-legend">
                  <QuestionStatus counts={paletteCounts} />
                </div>
                <div className="cbt-palette-split-nums">
                  <QuestionPalette
                    sectionLabel={activeSectionObj?.label}
                    questions={activeSectionQuestions}
                    currentQuestionId={currentQuestion?.id}
                    paletteStates={paletteStates}
                    onSelectQuestion={moveToQuestion}
                  />
                </div>
              </div>
            </div>
          </aside>
        </div>

        {/* Unanswered Confirmation Submit Modal */}
        {submitModalOpen && (
          <div className="cbt-modal-backdrop" role="dialog" aria-modal="true">
            <div className="cbt-modal">
              <h3 style={{ margin: "0 0 8px", fontSize: 18, fontWeight: 800 }}>Submit Test Confirmation</h3>
              <p style={{ margin: "0 0 14px", fontSize: 13.5, color: "#475569" }}>
                Once submitted, you cannot change your answers. Please review your question summary below:
              </p>

              <table className="cbt-table" style={{ marginBottom: 16 }}>
                <tbody>
                  <tr><td>Total Questions</td><td style={{ fontWeight: 800 }}>{questions.length}</td></tr>
                  <tr><td style={{ color: "#15803d" }}>Answered</td><td style={{ fontWeight: 800, color: "#15803d" }}>{paletteCounts.answered}</td></tr>
                  <tr><td style={{ color: "#7c3aed" }}>Answered &amp; Marked for Review (Evaluated)</td><td style={{ fontWeight: 800, color: "#7c3aed" }}>{paletteCounts.answered_marked}</td></tr>
                  <tr><td style={{ color: "#7c3aed" }}>Marked for Review Only (Unanswered)</td><td style={{ fontWeight: 800 }}>{paletteCounts.marked}</td></tr>
                  <tr><td style={{ color: "#dc2626" }}>Not Answered (Unanswered)</td><td style={{ fontWeight: 800, color: "#dc2626" }}>{paletteCounts.not_answered}</td></tr>
                  <tr><td>Not Visited (Unanswered)</td><td style={{ fontWeight: 800 }}>{paletteCounts.not_visited}</td></tr>
                </tbody>
              </table>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button type="button" className="cbt-btn" onClick={() => setSubmitModalOpen(false)} disabled={submitting}>
                  Continue Test
                </button>
                <button type="button" className="cbt-btn cbt-btn--success" onClick={handleConfirmSubmit} disabled={submitting}>
                  {submitting ? "Evaluating & Submitting..." : "Confirm Final Submit"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Instructions Quick Modal */}
        {instructionsModalOpen && (
          <div className="cbt-modal-backdrop" role="dialog" aria-modal="true">
            <div className="cbt-modal">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Exam Instructions</h3>
                <button type="button" onClick={() => setInstructionsModalOpen(false)} style={{ background: "none", border: "none", cursor: "pointer" }}><X size={18} /></button>
              </div>
              <div style={{ fontSize: 13.5, color: "#334155", lineHeight: 1.65, whiteSpace: "pre-wrap" }}>
                {examTest.instructions ||
                  "1. Use Save & Next to record answers.\n2. Marked & Answered responses are evaluated.\n3. Timer is synced with the backend server and auto-submits at 00:00:00."}
              </div>
            </div>
          </div>
        )}

        {/* Full Question Paper Quick Modal */}
        {paperModalOpen && (
          <div className="cbt-modal-backdrop" role="dialog" aria-modal="true">
            <div className="cbt-modal cbt-modal--wide">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Question Paper Overview</h3>
                <button type="button" onClick={() => setPaperModalOpen(false)} style={{ background: "none", border: "none", cursor: "pointer" }}><X size={18} /></button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {questions.map((q) => (
                  <div
                    key={q.id}
                    onClick={() => { setPaperModalOpen(false); moveToQuestion(q.id); }}
                    style={{ border: "1px solid #e2e8f0", borderRadius: 6, padding: 12, cursor: "pointer", background: "#f8fafc" }}
                  >
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: "#1d4ed8", marginBottom: 4 }}>
                      Q{q.qno} · {q.subject} ({q.question_type})
                    </div>
                    <div style={{ fontSize: 13.5 }}>
                      <MathText text={q.prompt_latex} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Diagram Zoom Lightbox */}
        {lightbox && (
          <div className="cbt-modal-backdrop" onClick={() => setLightbox(null)}>
            <div className="cbt-modal cbt-modal--wide" onClick={(e) => e.stopPropagation()} style={{ textAlign: "center" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <strong style={{ fontSize: 14 }}>{lightbox.title || "Diagram"}</strong>
                <button type="button" onClick={() => setLightbox(null)} style={{ background: "none", border: "none", cursor: "pointer" }}><X size={18} /></button>
              </div>
              <img src={lightbox.url} alt={lightbox.title} style={{ maxWidth: "100%", maxHeight: "74vh", objectFit: "contain" }} />
            </div>
          </div>
        )}

        {/* Report Question or Portal Issue Modal (Instant Email to Admin) */}
        <IssueReportModal
          open={reportModal.open}
          mode={reportModal.mode}
          question={reportModal.question}
          testId={examTest?.id}
          attemptId={examAttempt?.id}
          onSubmitReport={(body) => apiCbtReportIssue(token, urlPlan, body)}
          onClose={() => setReportModal({ open: false, mode: "portal", question: null })}
        />
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DASHBOARD / PRE-EXAM INSTRUCTIONS / POST-TEST ANALYSIS SHELL
  // ══════════════════════════════════════════════════════════════════════════
  return (
    <div className="cbt-root">
      <div className="cbt-dash-layout">
        <aside className="cbt-dash-rail">
          <div className="cbt-brand" style={{ paddingBottom: 8, borderBottom: "1px solid rgba(255,255,255,0.12)" }}>
            <span className="cbt-cp-badge">CP</span>
            <span className="cbt-brand-name" style={{ color: "#ffffff" }}>CampusPoint</span>
          </div>

          <nav style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <button
              type="button"
              className={`cbt-dash-nav-btn ${view === "dashboard" && dashTab === "tests" ? "cbt-dash-nav-btn--active" : ""}`}
              onClick={() => { setView("dashboard"); setDashTab("tests"); }}
            >
              <ClipboardList size={16} /> Tests
            </button>
            <button
              type="button"
              className={`cbt-dash-nav-btn ${view === "dashboard" && dashTab === "history" ? "cbt-dash-nav-btn--active" : ""}`}
              onClick={() => { setView("dashboard"); setDashTab("history"); }}
            >
              <BarChart3 size={16} /> Performance
            </button>
            <button
              type="button"
              className={`cbt-dash-nav-btn ${view === "dashboard" && dashTab === "mistakes" ? "cbt-dash-nav-btn--active" : ""}`}
              onClick={() => { setView("dashboard"); setDashTab("mistakes"); }}
            >
              <BookOpen size={16} /> Mistake Notebook
            </button>
          </nav>

          <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
            <button
              type="button"
              className="cbt-dash-nav-btn"
              style={{ color: "#fde68a" }}
              onClick={() => setReportModal({ open: true, mode: "portal", question: null })}
            >
              <AlertTriangle size={15} /> Report Portal Issue
            </button>
            <button
              type="button"
              className="cbt-dash-nav-btn"
              onClick={() => navigate(`/mentorship-dashboard${urlPlan ? `?plan=${encodeURIComponent(urlPlan)}` : ""}`)}
            >
              <ArrowLeft size={15} /> Mentorship Console
            </button>
          </div>
        </aside>

        <main style={{ minWidth: 0, overflowY: "auto" }}>
          {(loadingInst || loadingAnalysis) && (
            <div style={{ padding: 48, textAlign: "center", color: "#475569" }}>
              <Loader2 size={24} className="animate-spin" style={{ margin: "0 auto 10px" }} />
              <div style={{ fontSize: 14, fontWeight: 600 }}>Loading...</div>
            </div>
          )}

          {!loadingInst && !loadingAnalysis && view === "instructions" && instData && (
            <ExamInstructions
              data={instData}
              starting={startingExam}
              error={startError}
              onBack={() => setView("dashboard")}
              onUploadPhoto={handleUploadPhoto}
              onStart={handleStartExam}
            />
          )}

          {!loadingInst && !loadingAnalysis && view === "analysis" && analysisData && (
            <ExamAnalysis
              analysis={analysisData}
              onBack={() => setView("dashboard")}
              onAnnotateAnswer={handleAnnotateAnswer}
              onSaveReflection={(attId, body) => apiCbtSaveReflection(token, attId, urlPlan, body)}
            />
          )}

          {!loadingInst && !loadingAnalysis && view === "dashboard" && (
            <div style={{ maxWidth: 1120, margin: "0 auto", padding: "22px 24px 48px", display: "flex", flexDirection: "column", gap: 18 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                <div>
                  <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: "#0f172a" }}>
                    CBT Examination Dashboard
                  </h1>
                  <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "#64748b" }}>
                    Attend mentor-assigned and batch tests using your test access code, inspect timing analytics, and practice your Mistake Notebook.
                  </p>
                </div>
                <button type="button" className="cbt-btn" onClick={loadDashboard} disabled={loadingDash}>
                  <RefreshCw size={14} /> Refresh
                </button>
              </div>

              {/* Initial Photo Upload / Update Prompt Card */}
              {profile && (
                <StudentInfo profile={profile} variant="dashboard" onUploadPhoto={handleUploadPhoto} />
              )}

              {dashError && (
                <div className="cbt-square-card" style={{ borderColor: "#fecaca", background: "#fef2f2", color: "#dc2626", fontSize: 13.5, fontWeight: 600 }}>
                  {dashError}
                </div>
              )}

              {loadingDash ? (
                <div className="cbt-square-card" style={{ textAlign: "center", padding: 36, color: "#64748b" }}>
                  Loading your test portal...
                </div>
              ) : dashTab === "tests" ? (
                <>
                  {assignments.length > 0 && (
                    <div className="cbt-square-card">
                      <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
                        <ShieldAlert size={16} color="#ea580c" /> Assigned by Your Mentor
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
                        {assignments.map((a) => (
                          <div key={a.id} style={{ border: "1px solid #fed7aa", background: "#fff7ed", borderRadius: 8, padding: 14 }}>
                            <div style={{ fontWeight: 700, fontSize: 14.5, color: "#0f172a" }}>{a.test_title}</div>
                            <div style={{ fontSize: 12, color: "#9a3412", marginTop: 4 }}>
                              Mentor: {a.mentor_name || "Mentor"} · Status: <strong style={{ textTransform: "uppercase" }}>{a.status}</strong>
                            </div>
                            {a.note ? <div style={{ fontSize: 12.5, color: "#475569", marginTop: 6 }}>{a.note}</div> : null}
                            <button
                              type="button"
                              className="cbt-btn cbt-btn--coral"
                              style={{ marginTop: 10, width: "100%" }}
                              onClick={() => handleOpenTest(a.test_id)}
                            >
                              Open Test Instructions <ArrowRight size={14} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="cbt-square-card">
                    <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 12 }}>Available CBT Tests</div>
                    {tests.length === 0 ? (
                      <div style={{ color: "#64748b", fontSize: 13.5, padding: "18px 0" }}>
                        No approved CBT tests are published for your batch yet. Once your mentor or admin uploads and approves a test, it will appear right here.
                      </div>
                    ) : (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 14 }}>
                        {tests.map((t) => (
                          <div
                            key={t.id}
                            style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 16, background: "#ffffff", display: "flex", flexDirection: "column", gap: 10 }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
                              <div>
                                <div style={{ fontSize: 11.5, fontWeight: 700, color: "#2563eb" }}>{t.test_number}</div>
                                <h3 style={{ margin: "2px 0 0", fontSize: 16, fontWeight: 800, color: "#0f172a" }}>{t.title}</h3>
                              </div>
                              <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 4, background: "#f1f5f9", color: "#334155", textTransform: "uppercase" }}>
                                {t.category}
                              </span>
                            </div>

                            <div style={{ display: "flex", gap: 14, fontSize: 12.5, color: "#475569", fontWeight: 600, flexWrap: "wrap" }}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Clock size={13} /> {t.duration_minutes} mins</span>
                              <span>{t.question_count} Qs</span>
                              <span>{t.total_marks} Marks</span>
                              {t.require_access_code !== false && (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#b45309" }}>
                                  <KeyRound size={13} /> Access Code
                                </span>
                              )}
                            </div>

                            <div style={{ marginTop: "auto", display: "flex", gap: 8 }}>
                              <button
                                type="button"
                                className="cbt-btn cbt-btn--primary"
                                style={{ flex: 1 }}
                                onClick={() => handleOpenTest(t.id)}
                              >
                                {t.latest_attempt_status === "in_progress" ? "Resume Test" : "Attend Test"}
                                <ArrowRight size={14} />
                              </button>
                              {t.latest_attempt_status === "submitted" && t.latest_attempt_id && (
                                <button
                                  type="button"
                                  className="cbt-btn"
                                  onClick={() => handleOpenAnalysis(t.latest_attempt_id)}
                                >
                                  Analysis
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : dashTab === "history" ? (
                <div className="cbt-square-card" style={{ padding: 0, overflow: "hidden" }}>
                  <div style={{ padding: "14px 16px", borderBottom: "1px solid #e2e8f0", fontWeight: 800, fontSize: 15 }}>
                    Test Attempts &amp; Performance Reports
                  </div>
                  {attempts.length === 0 ? (
                    <div style={{ padding: 24, color: "#64748b", fontSize: 13.5 }}>No completed attempts yet.</div>
                  ) : (
                    <div style={{ overflowX: "auto" }}>
                      <table className="cbt-table">
                        <thead>
                          <tr>
                            <th>Test</th>
                            <th>Score</th>
                            <th>Accuracy</th>
                            <th>Percentile</th>
                            <th>Time</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {attempts.map((a) => (
                            <tr key={a.id}>
                              <td style={{ fontWeight: 700 }}>{a.test_title}</td>
                              <td>{a.score} / {a.max_marks}</td>
                              <td>{a.accuracy_pct}%</td>
                              <td>{a.percentile != null ? `${a.percentile}%ile` : "-"}</td>
                              <td>{a.time_analytics?.totalTime?.formatted || `${Math.floor((a.time_spent_seconds || 0) / 60)}m ${(a.time_spent_seconds || 0) % 60}s`}</td>
                              <td>
                                {a.status === "submitted" ? (
                                  <button type="button" className="cbt-btn cbt-btn--primary" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => handleOpenAnalysis(a.id)}>
                                    View Analysis
                                  </button>
                                ) : (
                                  <button type="button" className="cbt-btn" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => handleOpenTest(a.test_id)}>
                                    Resume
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
              ) : (
                <div className="cbt-square-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>
                    Mistake Notebook &amp; Retry Practice ({mistakes.length})
                  </div>
                  {mistakes.length === 0 ? (
                    <div style={{ color: "#64748b", fontSize: 13.5 }}>
                      Wrong answers, overtime questions, and bookmarked items appear here automatically after submitting a test.
                    </div>
                  ) : (
                    mistakes.map((m) => {
                      const fb = retryFeedback[m.id];
                      return (
                        <div key={m.id} style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 14, background: "#ffffff", display: "flex", flexDirection: "column", gap: 10 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#1d4ed8" }}>
                              {m.subject} · {m.topic || m.chapter} · Reason: {m.entry_reason}
                            </div>
                            <span style={{ fontSize: 11.5, fontWeight: 700, padding: "2px 8px", borderRadius: 4, background: m.review_status === "mastered" ? "#dcfce7" : "#fef3c7", color: m.review_status === "mastered" ? "#15803d" : "#92400e", textTransform: "uppercase" }}>
                              {m.review_status} (Retries: {m.retry_count})
                            </span>
                          </div>

                          <div style={{ fontSize: 14 }}>
                            <MathText text={m.prompt_latex} />
                          </div>

                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                            <input
                              type="text"
                              placeholder={m.question_type === "multi" ? "e.g. A,C" : "Retry answer (A/B/C/D or number)"}
                              value={retryInputs[m.id] || ""}
                              onChange={(e) => setRetryInputs((p) => ({ ...p, [m.id]: e.target.value }))}
                              style={{ padding: "7px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, width: 230 }}
                            />
                            <button type="button" className="cbt-btn cbt-btn--primary" onClick={() => handleRetryMistake(m)}>
                              Check Retry
                            </button>
                            <button
                              type="button"
                              className="cbt-btn"
                              onClick={() => apiCbtUpdateMistake(token, m.id, urlPlan, { review_status: "mastered" }).then(loadDashboard)}
                            >
                              <CheckCircle2 size={14} color="#15803d" /> Mark Mastered
                            </button>
                          </div>

                          {fb && (
                            <div style={{ fontSize: 13, padding: "8px 10px", borderRadius: 6, background: fb.solvedCorrectly ? "#f0fdf4" : "#fef2f2", color: fb.solvedCorrectly ? "#15803d" : "#b91c1c", fontWeight: 600 }}>
                              {fb.solvedCorrectly ? "Correct! Scheduled next review." : "Incorrect — review solution below:"}
                              {fb.solution_latex && (
                                <div style={{ marginTop: 6, color: "#0f172a", fontWeight: 400 }}>
                                  <MathText text={fb.solution_latex} />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Dashboard-level Portal Issue Reporter */}
      <IssueReportModal
        open={reportModal.open}
        mode="portal"
        onSubmitReport={(body) => apiCbtReportIssue(token, urlPlan, body)}
        onClose={() => setReportModal({ open: false, mode: "portal", question: null })}
      />
    </div>
  );
}
