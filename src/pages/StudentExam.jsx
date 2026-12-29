import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Atom,
  BarChart3,
  BookOpen,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  EyeOff,
  FileText,
  HelpCircle,
  KeyRound,
  Lightbulb,
  Loader2,
  Menu,
  RefreshCw,
  Search,
  Star,
  Trophy,
  User,
  UserCheck,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext.jsx";
import {
  API_BASE,
  apiCbtAnnotateAnswer,
  apiCbtAttemptAnalysis,
  apiCbtAttempts,
  apiCbtAutosaveAnswer,
  apiCbtInstructions,
  apiCbtMistakeNotebook,
  apiCbtProctorAttempt,
  apiCbtReportIssue,
  apiCbtRequestReattempt,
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
import ExamCalculator from "../components/CBT/ExamCalculator.jsx";
import StudentInfo, { resizeAvatarDataUrl } from "../components/CBT/StudentInfo.jsx";
import SubjectTabs from "../components/CBT/SubjectTabs.jsx";
import QuestionStatus from "../components/CBT/QuestionStatus.jsx";
import QuestionPalette from "../components/CBT/QuestionPalette.jsx";
import QuestionPanel from "../components/CBT/QuestionPanel.jsx";
import ExamFooter from "../components/CBT/ExamFooter.jsx";
import ExamInstructions, { resolveExamInstructions } from "../components/CBT/ExamInstructions.jsx";
import ExamAnalysis from "../components/CBT/ExamAnalysis.jsx";
import PostSubmitOverview from "../components/CBT/PostSubmitOverview.jsx";
import IssueReportModal from "../components/CBT/IssueReportModal.jsx";
import MathText from "../components/CBT/MathText.jsx";
import PlanExpiredModal from "../components/PlanExpiredModal.jsx";
import { purchasePathForPlan, subscribePlanAccessEvents } from "../utils/planAccess.js";
import { lazyRetry } from "../utils/lazyRetry.js";
import "../styles/exam.css";

const PerformanceTrends = lazyRetry(() => import("../components/CBT/PerformanceTrends.jsx"));

function isAnswerEmpty(qType, val) {
  if (val === null || val === undefined) return true;
  if (qType === "multi") return !Array.isArray(val) || val.length === 0;
  return String(val).trim() === "";
}

const EXAM_CACHE_PREFIX = "cp_cbt_attempt_state_v1_";

function readAttemptCache(attemptId) {
  if (typeof window === "undefined" || !attemptId) return null;
  try {
    const raw = window.localStorage.getItem(`${EXAM_CACHE_PREFIX}${attemptId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeAttemptCache(attemptId, snapshot) {
  if (typeof window === "undefined" || !attemptId) return;
  try {
    window.localStorage.setItem(`${EXAM_CACHE_PREFIX}${attemptId}`, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function clearAttemptCache(attemptId) {
  if (typeof window === "undefined" || !attemptId) return;
  try {
    window.localStorage.removeItem(`${EXAM_CACHE_PREFIX}${attemptId}`);
  } catch {
    // Ignore
  }
}

const CBT_DASH_CACHE_PREFIX = "cp_cbt_dash_v1_";

function readCbtDashCache(email, plan) {
  if (typeof window === "undefined" || !email) return null;
  try {
    const raw = window.localStorage.getItem(`${CBT_DASH_CACHE_PREFIX}${email.toLowerCase()}_${plan || "default"}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.tests)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCbtDashCache(email, plan, data) {
  if (typeof window === "undefined" || !email) return;
  try {
    window.localStorage.setItem(
      `${CBT_DASH_CACHE_PREFIX}${email.toLowerCase()}_${plan || "default"}`,
      JSON.stringify({ ...data, cachedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export default function StudentExam() {
  const { user, token, openLogin } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const urlPlan = searchParams.get("plan") || "";
  const initialDashCache = readCbtDashCache(user?.email || "", urlPlan);

  // Views: 'dashboard' | 'instructions' | 'exam' | 'analysis'
  const [view, setView] = useState("dashboard");
  const [dashTab, setDashTab] = useState("tests"); // 'tests' | 'mistakes' | 'history'
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Dashboard State (pre-populated from cache if available for instant paint)
  const [loadingDash, setLoadingDash] = useState(() => !initialDashCache);
  const [dashError, setDashError] = useState("");
  const [dashNotice, setDashNotice] = useState("");
  const [requestingTestId, setRequestingTestId] = useState("");
  const [profile, setProfile] = useState(() => initialDashCache?.profile || null);
  const [tests, setTests] = useState(() => initialDashCache?.tests || []);
  const [assignments, setAssignments] = useState(() => initialDashCache?.assignments || []);
  const [attempts, setAttempts] = useState(() => initialDashCache?.attempts || []);
  const [mistakes, setMistakes] = useState([]);
  const [mistakesLoaded, setMistakesLoaded] = useState(false);
  const [retryInputs, setRetryInputs] = useState({});
  const [retryFeedback, setRetryFeedback] = useState({});
  const [visibleMistakeSolutions, setVisibleMistakeSolutions] = useState({});
  const [retryingId, setRetryingId] = useState("");
  const [masteringId, setMasteringId] = useState("");
  const [testSearch, setTestSearch] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [revokedPlan, setRevokedPlan] = useState(null);
  const photoInputRef = useRef(null);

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
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [modalTopicTab, setModalTopicTab] = useState("");
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [syncNotice, setSyncNotice] = useState("");
  const [autoResuming, setAutoResuming] = useState(false);
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [switchAlertModal, setSwitchAlertModal] = useState({ open: false, count: 0 });

  // Modals
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [exportingAttemptId, setExportingAttemptId] = useState("");
  const [instructionsModalOpen, setInstructionsModalOpen] = useState(false);
  const [paperModalOpen, setPaperModalOpen] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  const [reportModal, setReportModal] = useState({ open: false, mode: "portal", question: null });

  // Analysis & Post-Submit Overview State
  const [overviewAttempt, setOverviewAttempt] = useState(null);
  const [analysisData, setAnalysisData] = useState(null);
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);

  // Ref for exact active-question elapsed tracking & anti-cheat state without stale closures
  const activeStartRef = useRef(Date.now());
  const autoResumedOnBootRef = useRef(false);
  const tabSwitchCountRef = useRef(0);
  const awayActiveRef = useRef(false);
  const lastViolationAtRef = useRef(0);
  const unloadingRef = useRef(false);
  const tabAutoSubmittingRef = useRef(false);
  const submitInFlightRef = useRef(false);
  const launchExamSessionRef = useRef(null);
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
    tabSwitchCount,
    zoomPct,
  };

  const loadMistakes = useCallback(async () => {
    if (!token) return;
    try {
      const nbData = await apiCbtMistakeNotebook(token, urlPlan);
      setMistakes(nbData.entries || []);
      setMistakesLoaded(true);
    } catch {
      // Soft fail so main dashboard never blocks
    }
  }, [token, urlPlan]);

  const loadDashboard = useCallback(async () => {
    if (!token) {
      setLoadingDash(false);
      return;
    }
    const cached = readCbtDashCache(user?.email || "", urlPlan);
    if (!cached) setLoadingDash(true);
    setDashError("");
    try {
      const [tData, attData] = await Promise.all([
        apiCbtTests(token, urlPlan),
        apiCbtAttempts(token, urlPlan),
      ]);
      setProfile(tData.profile || null);
      setTests(tData.tests || []);
      setAssignments(tData.assignments || []);
      setAttempts(attData.attempts || []);
      setRevokedPlan(null);
      writeCbtDashCache(user?.email || "", urlPlan, {
        profile: tData.profile || null,
        tests: tData.tests || [],
        assignments: tData.assignments || [],
        attempts: attData.attempts || [],
      });
      const inProgress = (tData.tests || []).find((t) => t.latest_attempt_status === "in_progress");
      if (!autoResumedOnBootRef.current) {
        autoResumedOnBootRef.current = true;
        if (inProgress && launchExamSessionRef.current) {
          setAutoResuming(true);
          try {
            await launchExamSessionRef.current(inProgress.id, "");
          } catch {
            // Fallback to dashboard Resume Test button
          } finally {
            setAutoResuming(false);
          }
        }
      }
    } catch (e) {
      if (e?.data?.code === "PLAN_REVOKED") {
        setRevokedPlan({
          plan: e.data.plan || urlPlan,
          purchasePath: e.data.purchasePath || purchasePathForPlan(urlPlan),
        });
        setLoadingDash(false);
        return;
      }
      if (!cached) setDashError(e?.message || "Could not load CBT Test Portal");
    } finally {
      setLoadingDash(false);
    }
  }, [token, urlPlan, user?.email]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Real-time access sync so revoking / restoring access reflects immediately
  useEffect(() => {
    if (!token) return undefined;
    return subscribePlanAccessEvents({
      token,
      pollMs: 15000,
      onEvent: () => {
        if (view !== "exam") loadDashboard();
      },
    });
  }, [token, view, loadDashboard]);

  // Merge batch tests + mentor assignments into ONE unified Available Tests list
  const mergedTests = useMemo(() => {
    const assignByTest = new Map();
    for (const a of assignments) {
      if (!assignByTest.has(a.test_id)) assignByTest.set(a.test_id, a);
    }
    const q = testSearch.trim().toLowerCase();
    return tests
      .map((t) => {
        const assign = assignByTest.get(t.id) || null;
        return {
          ...t,
          assignment: assign,
          isAssigned: Boolean(assign),
        };
      })
      .filter((t) => {
        if (!q) return true;
        return `${t.title} ${t.subject} ${t.chapter} ${t.category} ${t.test_number}`
          .toLowerCase()
          .includes(q);
      });
  }, [tests, assignments, testSearch]);

  const activeResumeTest = useMemo(
    () => mergedTests.find((t) => t.latest_attempt_status === "in_progress") || null,
    [mergedTests]
  );

  // Lock page background scrolling whenever mobile hamburger drawer is open
  useEffect(() => {
    if (!mobileMenuOpen || view === "exam") return undefined;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [mobileMenuOpen, view]);

  const latestAssignedDate = useMemo(() => {
    const raw = assignments[0]?.created_at || mergedTests[0]?.created_at;
    if (!raw) return new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
    return new Date(raw).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  }, [assignments, mergedTests]);

  const handlePhotoFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const dataUrl = await resizeAvatarDataUrl(file);
      await handleUploadPhoto(dataUrl);
    } catch (err) {
      setDashError(err?.message || "Failed to upload photo");
    } finally {
      setUploadingPhoto(false);
    }
  };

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

  // ── Launch or Resume Exam Session (Preserves exact Question, Answers & Proctoring Count)
  const launchExamSession = useCallback(
    async (testId, accessCode = "") => {
      const session = await apiCbtStartTest(token, testId, urlPlan, accessCode);
      const qs = session.questions || [];
      const cached = readAttemptCache(session.attempt?.id);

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

      if (cached) {
        for (const q of qs) {
          if (cached.answers && cached.answers[q.id] !== undefined) {
            const cVal = cached.answers[q.id];
            if (!isAnswerEmpty(q.question_type, cVal) || isAnswerEmpty(q.question_type, ansMap[q.id])) {
              ansMap[q.id] = cVal;
            }
          }
          if (cached.paletteStates?.[q.id] && cached.paletteStates[q.id] !== "not_visited") {
            palMap[q.id] = cached.paletteStates[q.id];
          }
          if (cached.timeSpent?.[q.id] != null) {
            timeMap[q.id] = Math.max(Number(timeMap[q.id] || 0), Number(cached.timeSpent[q.id] || 0));
          }
        }
      }

      const preferredQId = cached?.activeQId || session.attempt?.last_question_id || "";
      const resumeQ = qs.find((q) => q.id === preferredQId) || qs[0] || null;
      if (resumeQ && (!palMap[resumeQ.id] || palMap[resumeQ.id] === "not_visited")) {
        palMap[resumeQ.id] = isAnswerEmpty(resumeQ.question_type, ansMap[resumeQ.id]) ? "not_answered" : "answered";
      }

      const restoredSwitchCount = Math.max(
        Number(session.attempt?.tab_switch_count || 0),
        Number(cached?.tabSwitchCount || 0)
      );

      setExamTest(session.test);
      setExamSections(session.sections || []);
      setExamAttempt(session.attempt);
      setQuestions(qs);
      setAnswers(ansMap);
      setPaletteStates(palMap);
      setTimeSpent(timeMap);
      setActiveQId(resumeQ?.id || "");
      setActiveSectionKey(resumeQ ? resumeQ.section_id || resumeQ.subject || "General" : "");
      setTestRevision(Number(session.test?.revision || 1));
      if (cached?.zoomPct) setZoomPct(Number(cached.zoomPct));

      tabSwitchCountRef.current = restoredSwitchCount;
      setTabSwitchCount(restoredSwitchCount);
      awayActiveRef.current = false;
      tabAutoSubmittingRef.current = false;
      setSwitchAlertModal(
        restoredSwitchCount === 1
          ? { open: true, count: 1 }
          : { open: false, count: 0 }
      );

      const ends = session.timer?.ends_at ? new Date(session.timer.ends_at).getTime() : Date.now() + 180 * 60000;
      setEndsAtMs(ends);
      setRemainingSeconds(Number(session.timer?.remaining_seconds ?? Math.max(0, Math.floor((ends - Date.now()) / 1000))));
      activeStartRef.current = Date.now();
      setView("exam");

      // Preload all question and option diagram signed URLs in the background for instant navigation
      if (typeof window !== "undefined") {
        const urls = [];
        for (const q of qs) {
          if (Array.isArray(q.prompt_images)) {
            for (const im of q.prompt_images) {
              if (im?.signed_url) urls.push(im.signed_url);
            }
          }
          if (q.prompt_image_signed_url) urls.push(q.prompt_image_signed_url);
          if (Array.isArray(q.options)) {
            for (const opt of q.options) {
              if (opt?.signed_url) urls.push(opt.signed_url);
            }
          }
        }
        urls.slice(0, 120).forEach((u) => {
          const img = new window.Image();
          img.decoding = "async";
          img.src = u;
        });
      }

      return { session, restoredSwitchCount };
    },
    [token, urlPlan]
  );
  launchExamSessionRef.current = launchExamSession;

  // ── Start or Resume Exam from Instructions Page ──────────────────────────
  const handleStartExam = async (accessCode) => {
    if (!instData?.test?.id) return;
    setStartingExam(true);
    setStartError("");
    try {
      await launchExamSession(instData.test.id, accessCode);
    } catch (e) {
      setStartError(e?.message || "Could not start test");
    } finally {
      setStartingExam(false);
    }
  };

  // ── Persist Local Snapshot Whenever Exam State Changes ────────────────────
  useEffect(() => {
    if (view !== "exam" || !examAttempt?.id || submitting) return;
    writeAttemptCache(examAttempt.id, {
      testId: examTest?.id,
      activeQId,
      answers,
      paletteStates,
      timeSpent,
      tabSwitchCount,
      zoomPct,
      updatedAt: Date.now(),
    });
  }, [view, examAttempt?.id, examTest?.id, activeQId, answers, paletteStates, timeSpent, tabSwitchCount, zoomPct, submitting]);

  // ── Compute Active Question Elapsed Time Helper ──────────────────────────
  const flushCurrentQuestionSeconds = useCallback((qid) => {
    const delta = Math.max(0, Math.round((Date.now() - activeStartRef.current) / 1000));
    activeStartRef.current = Date.now();
    if (!qid) return 0;
    const updated = Number(stateRef.current.timeSpent[qid] || 0) + delta;
    setTimeSpent((prev) => ({ ...prev, [qid]: updated }));
    return updated;
  }, []);

  // ── Persist Single Question State to PostgreSQL (Non-Blocking Background) ──
  const persistQuestion = useCallback(
    (q, overrideAns, overridePalette, eventType = "save_answer", visitInc = 0, secsOverride = null) => {
      const attempt = stateRef.current.examAttempt;
      if (!attempt?.id || !q?.id) return;

      const secs =
        secsOverride !== null
          ? secsOverride
          : q.id === stateRef.current.activeQId
            ? flushCurrentQuestionSeconds(q.id)
            : Number(stateRef.current.timeSpent[q.id] || 0);

      const totalElapsed = Math.max(
        0,
        Math.floor((Date.now() - new Date(attempt.started_at || Date.now()).getTime()) / 1000)
      );

      apiCbtAutosaveAnswer(token, attempt.id, urlPlan, {
        question_id: q.id,
        answer_payload: overrideAns === undefined ? stateRef.current.answers[q.id] ?? null : overrideAns,
        palette_state: overridePalette || stateRef.current.paletteStates[q.id] || "not_answered",
        time_spent_seconds: secs,
        event_type: eventType,
        elapsed_seconds: totalElapsed,
        visit_increment: visitInc,
      }).catch(() => {
        // Resilient: local state remains intact; final submit flushes all responses in one batch
      });
    },
    [token, urlPlan, flushCurrentQuestionSeconds]
  );

  // ── Final Submit to Backend Evaluator ────────────────────────────────────
  const handleConfirmSubmit = useCallback(async (autoReason = "") => {
    const { examAttempt: att, questions: qs, answers: ansMap, paletteStates: palMap, timeSpent: tMap, activeQId: curId } =
      stateRef.current;
    if (!att?.id || submitInFlightRef.current) return;

    const cleanReason = typeof autoReason === "string" ? autoReason : "";
    submitInFlightRef.current = true;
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

      const subRes = await apiCbtSubmitAttempt(token, att.id, urlPlan, {
        answers: payload,
        total_elapsed_seconds: totalElapsed,
        auto_submit_reason: cleanReason,
      });

      clearAttemptCache(att.id);
      setSubmitModalOpen(false);
      setSwitchAlertModal({ open: false, count: 0 });
      setOverviewAttempt(subRes?.attempt || null);
      setView("overview");
      loadDashboard();
    } catch (e) {
      setSyncNotice(e?.message || "Submit failed — retrying autosave...");
    } finally {
      submitInFlightRef.current = false;
      setSubmitting(false);
    }
  }, [token, urlPlan, flushCurrentQuestionSeconds, loadDashboard]);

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
        handleConfirmSubmit("timer_expired");
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [view, endsAtMs, handleConfirmSubmit]);

  // ── If Resumed Right After a 2nd Window Switch Violation, Submit Immediately
  useEffect(() => {
    if (view !== "exam" || !examAttempt?.id) return;
    if (tabSwitchCountRef.current >= 2 && !tabAutoSubmittingRef.current && !submitInFlightRef.current) {
      tabAutoSubmittingRef.current = true;
      autoSubmitFiredRef.current = true;
      setSyncNotice("Repeated window switch detected — auto-submitting your test...");
      handleConfirmSubmit("window_switch_limit");
    }
  }, [view, examAttempt?.id, handleConfirmSubmit]);

  // ── Persist Exact Question & Draft State on Page Reload / Tab Close ─────
  useEffect(() => {
    if (view !== "exam" || !examAttempt?.id) return undefined;

    const flushSnapshotBeforeUnload = () => {
      unloadingRef.current = true;
      setTimeout(() => {
        unloadingRef.current = false;
      }, 1500);

      const {
        examAttempt: att,
        examTest: tst,
        answers: ansMap,
        paletteStates: palMap,
        timeSpent: tMap,
        activeQId: curId,
        tabSwitchCount: swCnt,
        zoomPct: zp,
      } = stateRef.current;

      if (!att?.id || submitInFlightRef.current) return;
      const curSecs = curId ? flushCurrentQuestionSeconds(curId) : 0;
      const mergedTime = curId ? { ...tMap, [curId]: curSecs } : tMap;

      writeAttemptCache(att.id, {
        testId: tst?.id,
        activeQId: curId,
        answers: ansMap,
        paletteStates: palMap,
        timeSpent: mergedTime,
        tabSwitchCount: swCnt,
        zoomPct: zp,
        updatedAt: Date.now(),
      });

      if (curId && token) {
        const qs = urlPlan ? `?plan=${encodeURIComponent(urlPlan)}` : "";
        fetch(`${API_BASE}/api/cbt/attempts/${att.id}/proctor${qs}`, {
          method: "POST",
          keepalive: true,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ event: "ping", last_question_id: curId }),
        }).catch(() => {});
      }
    };

    window.addEventListener("beforeunload", flushSnapshotBeforeUnload);
    window.addEventListener("pagehide", flushSnapshotBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", flushSnapshotBeforeUnload);
      window.removeEventListener("pagehide", flushSnapshotBeforeUnload);
    };
  }, [view, examAttempt?.id, token, urlPlan, flushCurrentQuestionSeconds]);

  // ── Anti-Cheat Window / Tab Switch Enforcement (1st = Alert, 2nd = Auto-Submit)
  useEffect(() => {
    if (view !== "exam" || !examAttempt?.id) return undefined;

    let hiddenCheckTimer = null;
    let blurCheckTimer = null;
    let focusClearTimer = null;

    const recordViolation = () => {
      if (
        unloadingRef.current ||
        awayActiveRef.current ||
        submitInFlightRef.current ||
        tabAutoSubmittingRef.current ||
        stateRef.current.examAttempt?.status === "submitted"
      ) {
        return;
      }
      const now = Date.now();
      if (now - lastViolationAtRef.current < 900) return;

      awayActiveRef.current = true;
      lastViolationAtRef.current = now;

      const att = stateRef.current.examAttempt;
      const curId = stateRef.current.activeQId;
      const nextCount = Number(tabSwitchCountRef.current || 0) + 1;

      tabSwitchCountRef.current = nextCount;
      setTabSwitchCount(nextCount);

      if (att?.id) {
        writeAttemptCache(att.id, {
          testId: stateRef.current.examTest?.id,
          activeQId: curId,
          answers: stateRef.current.answers,
          paletteStates: stateRef.current.paletteStates,
          timeSpent: stateRef.current.timeSpent,
          tabSwitchCount: nextCount,
          zoomPct: stateRef.current.zoomPct,
          updatedAt: now,
        });

        apiCbtProctorAttempt(token, att.id, urlPlan, {
          event: "window_switch",
          last_question_id: curId,
        })
          .then((res) => {
            const srvCount = Number(res?.tab_switch_count || nextCount);
            if (srvCount > tabSwitchCountRef.current) {
              tabSwitchCountRef.current = srvCount;
              setTabSwitchCount(srvCount);
            }
            if ((res?.should_auto_submit || srvCount >= 2) && !tabAutoSubmittingRef.current) {
              tabAutoSubmittingRef.current = true;
              autoSubmitFiredRef.current = true;
              setSwitchAlertModal({ open: false, count: srvCount });
              setSyncNotice("2nd window/tab switch detected — auto-submitting your test now...");
              handleConfirmSubmit("window_switch_limit");
            }
          })
          .catch(() => {});
      }

      if (nextCount === 1) {
        setSwitchAlertModal({ open: true, count: 1 });
      } else {
        tabAutoSubmittingRef.current = true;
        autoSubmitFiredRef.current = true;
        setSwitchAlertModal({ open: false, count: nextCount });
        setSyncNotice("2nd window/tab switch detected — auto-submitting your test now...");
        handleConfirmSubmit("window_switch_limit");
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden" || document.hidden) {
        clearTimeout(hiddenCheckTimer);
        hiddenCheckTimer = setTimeout(() => {
          if (!unloadingRef.current && (document.hidden || document.visibilityState === "hidden")) {
            recordViolation();
          }
        }, 180);
      } else {
        clearTimeout(hiddenCheckTimer);
        clearTimeout(focusClearTimer);
        focusClearTimer = setTimeout(() => {
          awayActiveRef.current = false;
        }, 150);
      }
    };

    const onWindowBlur = () => {
      clearTimeout(blurCheckTimer);
      blurCheckTimer = setTimeout(() => {
        if (!unloadingRef.current && (document.hidden || !document.hasFocus())) {
          recordViolation();
        }
      }, 260);
    };

    const onWindowFocus = () => {
      clearTimeout(blurCheckTimer);
      clearTimeout(focusClearTimer);
      focusClearTimer = setTimeout(() => {
        awayActiveRef.current = false;
      }, 150);
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("focus", onWindowFocus);
    return () => {
      clearTimeout(hiddenCheckTimer);
      clearTimeout(blurCheckTimer);
      clearTimeout(focusClearTimer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("focus", onWindowFocus);
    };
  }, [view, examAttempt?.id, token, urlPlan, handleConfirmSubmit]);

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

  // ── Question Navigation & Immediate Palette Updates (0ms Synchronous) ────
  const activateQuestionInstant = useCallback((nextQ) => {
    setActiveQId(nextQ.id);
    setActiveSectionKey(nextQ.section_id || nextQ.subject || "General");
    activeStartRef.current = Date.now();

    setPaletteStates((prev) => {
      if (prev[nextQ.id] && prev[nextQ.id] !== "not_visited") return prev;
      const empty = isAnswerEmpty(nextQ.question_type, stateRef.current.answers[nextQ.id]);
      return { ...prev, [nextQ.id]: empty ? "not_answered" : "answered" };
    });
  }, []);

  const moveToQuestion = useCallback(
    (targetQId) => {
      const curQ = stateRef.current.questions.find((q) => q.id === stateRef.current.activeQId);
      const nextQ = stateRef.current.questions.find((q) => q.id === targetQId);
      if (!nextQ) return;

      if (curQ && curQ.id !== nextQ.id) {
        const secs = flushCurrentQuestionSeconds(curQ.id);
        persistQuestion(curQ, undefined, undefined, "visit", 0, secs);
      }

      activateQuestionInstant(nextQ);
    },
    [persistQuestion, flushCurrentQuestionSeconds, activateQuestionInstant]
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

  // Requirement #2: Save & Next (Instant UI transition, non-blocking background save)
  const handleSaveNext = () => {
    if (!currentQuestion) return;
    const val = answers[currentQuestion.id] ?? null;
    const empty = isAnswerEmpty(currentQuestion.question_type, val);
    const nextState = empty ? "not_answered" : "answered";
    const secs = flushCurrentQuestionSeconds(currentQuestion.id);

    setPaletteStates((prev) => ({ ...prev, [currentQuestion.id]: nextState }));
    persistQuestion(currentQuestion, val, nextState, empty ? "visit" : "save_answer", 1, secs);

    const curIdx = questions.findIndex((q) => q.id === currentQuestion.id);
    if (curIdx >= 0 && curIdx < questions.length - 1) {
      activateQuestionInstant(questions[curIdx + 1]);
    }
  };

  // Requirement #3: Mark for Review & Next (Instant UI transition, non-blocking background save)
  const handleMarkReviewNext = () => {
    if (!currentQuestion) return;
    const val = answers[currentQuestion.id] ?? null;
    const empty = isAnswerEmpty(currentQuestion.question_type, val);
    const nextState = empty ? "marked" : "answered_marked";
    const secs = flushCurrentQuestionSeconds(currentQuestion.id);

    setPaletteStates((prev) => ({ ...prev, [currentQuestion.id]: nextState }));
    persistQuestion(currentQuestion, val, nextState, "mark_review", 1, secs);

    const curIdx = questions.findIndex((q) => q.id === currentQuestion.id);
    if (curIdx >= 0 && curIdx < questions.length - 1) {
      activateQuestionInstant(questions[curIdx + 1]);
    }
  };

  // Requirement #4: Clear Response (Instant UI update, non-blocking background save)
  const handleClearResponse = () => {
    if (!currentQuestion) return;
    const nextState = "not_answered";
    const secs = flushCurrentQuestionSeconds(currentQuestion.id);
    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: null }));
    setPaletteStates((prev) => ({ ...prev, [currentQuestion.id]: nextState }));
    persistQuestion(currentQuestion, null, nextState, "clear_answer", 0, secs);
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

  const handleExportAnalysis = async (attemptId) => {
    if (!attemptId || exportingAttemptId) return;
    setExportingAttemptId(attemptId);
    try {
      const data =
        analysisData?.attempt?.id === attemptId && Array.isArray(analysisData?.review)
          ? analysisData
          : await apiCbtAttemptAnalysis(token, attemptId, urlPlan);
      const { exportCbtAnalysisPdf } = await import("../utils/exportCbtAnalysisPdf.js");
      await exportCbtAnalysisPdf(data, {
        studentName: profile?.studentName || user?.name || "",
        studentId: profile?.studentId || "",
      });
    } catch (e) {
      setDashError(e?.message || "Could not export analysis PDF");
    } finally {
      setExportingAttemptId("");
    }
  };

  const handleRequestReattempt = async (testId, reasonText = "") => {
    if (!testId) return;
    setRequestingTestId(testId);
    setDashError("");
    setStartError("");
    try {
      const res = await apiCbtRequestReattempt(token, testId, urlPlan, {
        reason: reasonText || "Requesting permission from Admin for an additional attempt.",
      });
      setTests((prev) =>
        prev.map((t) => (t.id === testId ? { ...t, reattempt_request_status: "pending" } : t))
      );
      setInstData((prev) =>
        prev && prev.test?.id === testId
          ? {
              ...prev,
              attemptPolicy: {
                ...(prev.attemptPolicy || {}),
                latest_request: res.request,
              },
            }
          : prev
      );
      setOverviewAttempt((prev) =>
        prev && prev.test_id === testId
          ? { ...prev, reattempt_request_status: "pending" }
          : prev
      );
      setDashNotice("Re-attempt permission request sent to Admin. Once approved, you can take another attempt.");
    } catch (e) {
      const msg = e?.message || "Could not submit re-attempt request";
      setStartError(msg);
      setDashError(msg);
    } finally {
      setRequestingTestId("");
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
    if (!entry?.id || retryingId === entry.id) return;
    setRetryingId(entry.id);
    try {
      const rawAns = retryInputs[entry.id];
      const res = await apiCbtRetryMistake(token, entry.id, urlPlan, rawAns);
      setRetryFeedback((prev) => ({ ...prev, [entry.id]: res }));
      setVisibleMistakeSolutions((prev) => ({ ...prev, [entry.id]: false }));
      if (res?.entry) {
        setMistakes((prev) => prev.map((m) => (m.id === entry.id ? { ...m, ...res.entry } : m)));
      }
    } catch (e) {
      setDashError(e?.message || "Could not check retry answer");
    } finally {
      setRetryingId("");
    }
  };

  const handleMarkMastered = async (entry) => {
    if (!entry?.id || masteringId === entry.id) return;
    if (entry.review_status === "mastered") return;
    const prevStatus = entry.review_status;
    setMasteringId(entry.id);
    setMistakes((prev) => prev.map((m) => (m.id === entry.id ? { ...m, review_status: "mastered" } : m)));
    try {
      const res = await apiCbtUpdateMistake(token, entry.id, urlPlan, { review_status: "mastered" });
      if (res?.entry) {
        setMistakes((prev) => prev.map((m) => (m.id === entry.id ? { ...m, ...res.entry } : m)));
      }
    } catch (e) {
      setMistakes((prev) => prev.map((m) => (m.id === entry.id ? { ...m, review_status: prevStatus } : m)));
      setDashError(e?.message || "Could not mark problem as mastered");
    } finally {
      setMasteringId("");
    }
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

  if (revokedPlan && view !== "exam") {
    return (
      <PlanExpiredModal
        open={true}
        blocking={true}
        plan={revokedPlan.plan}
        onReactivated={() => {
          setRevokedPlan(null);
          loadDashboard();
        }}
        secondaryLabel="Back to Dashboard"
        onSecondary={() => navigate("/dashboard")}
      />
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

        <div className={`cbt-body ${calculatorOpen ? "cbt-body--with-calc" : ""}`}>
          <div className="cbt-left-pane">
            <SubjectTabs
              sections={groupedSections}
              activeSectionKey={activeSectionObj?.key || ""}
              onSelectSection={handleSelectSection}
              calculatorOpen={calculatorOpen}
              onToggleCalculator={() => setCalculatorOpen((v) => !v)}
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
              saving={false}
              hasAnswer={hasCurrentAns}
              isLastQuestion={isLastQ}
              onMarkReviewNext={handleMarkReviewNext}
              onClearResponse={handleClearResponse}
              onSaveNext={handleSaveNext}
              onRequestSubmit={() => setSubmitModalOpen(true)}
            />
          </div>

          {calculatorOpen && (
            <ExamCalculator onClose={() => setCalculatorOpen(false)} />
          )}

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
                <button type="button" className="cbt-btn cbt-btn--success" onClick={() => handleConfirmSubmit("")} disabled={submitting}>
                  {submitting ? "Evaluating & Submitting..." : "Confirm Final Submit"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Anti-Cheat Window/Tab Switch Warning Modal (1st Warning = Final Alert) */}
        {switchAlertModal.open && (
          <div className="cbt-modal-backdrop" role="alertdialog" aria-modal="true" style={{ zIndex: 1200 }}>
            <div className="cbt-modal" style={{ maxWidth: 470, borderTop: "5px solid #dc2626" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                <div style={{ width: 40, height: 40, borderRadius: 999, background: "#fef2f2", border: "1px solid #fecaca", display: "grid", placeItems: "center", flexShrink: 0 }}>
                  <AlertTriangle size={22} color="#dc2626" />
                </div>
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: "#dc2626", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                    Warning 1 of 1 · Anti-Cheat Alert
                  </div>
                  <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "#0f172a" }}>
                    Window / Tab Switch Detected
                  </h3>
                </div>
              </div>

              <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "#334155", lineHeight: 1.55 }}>
                You switched away from the exam window. Switching tabs, apps, or windows during an active CBT test is strictly prohibited.
              </p>

              <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: "10px 12px", fontSize: 13, color: "#991b1b", fontWeight: 700, marginBottom: 16 }}>
                Final Warning: If you shift away from this exam window one more time, your test will be automatically submitted immediately!
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="cbt-btn cbt-btn--primary"
                  style={{ fontWeight: 800, padding: "9px 18px" }}
                  onClick={() => setSwitchAlertModal({ open: false, count: tabSwitchCount })}
                >
                  I Understand · Return to Test
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Rich Exam Instructions & Topics Covered Modal (During Exam) */}
        {instructionsModalOpen && (
          <div className="cbt-modal-backdrop" role="dialog" aria-modal="true" onClick={() => setInstructionsModalOpen(false)}>
            <div className="cbt-modal cbt-modal--wide" onClick={(e) => e.stopPropagation()} style={{ padding: 0, overflow: "hidden" }}>
              <div className="cbt-an-navy-head" style={{ padding: "13px 18px" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 15.5 }}>
                  <BookOpen size={17} color="#93c5fd" />
                  Exam Instructions &amp; Topics Covered — {examTest.title}
                </span>
                <button
                  type="button"
                  onClick={() => setInstructionsModalOpen(false)}
                  style={{ background: "rgba(255,255,255,0.14)", border: "none", borderRadius: 6, padding: "4px 6px", color: "#fff", cursor: "pointer", display: "inline-flex" }}
                >
                  <X size={17} />
                </button>
              </div>

              <div style={{ padding: 18, maxHeight: "76vh", overflowY: "auto", display: "flex", flexDirection: "column", gap: 14 }}>
                {/* Summary Strip */}
                <div className="cbt-info-grid-4">
                  <div style={{ padding: "10px 12px", border: "1px solid #e2e8f0", borderRadius: 8, background: "#f8fafc" }}>
                    <div style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>DURATION</div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>{examTest.duration_minutes} mins</div>
                  </div>
                  <div style={{ padding: "10px 12px", border: "1px solid #e2e8f0", borderRadius: 8, background: "#f8fafc" }}>
                    <div style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>QUESTIONS</div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>{questions.length} Qs</div>
                  </div>
                  <div style={{ padding: "10px 12px", border: "1px solid #e2e8f0", borderRadius: 8, background: "#f8fafc" }}>
                    <div style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>TOTAL MARKS</div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>{Number(examTest.total_marks || 0)}</div>
                  </div>
                  <div style={{ padding: "10px 12px", border: "1px solid #e2e8f0", borderRadius: 8, background: "#f8fafc" }}>
                    <div style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>EXAM MODE</div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#1d4ed8", marginTop: 4 }}>{String(examTest.exam_mode || "JEE MAIN").toUpperCase().replace("_", " ")}</div>
                  </div>
                </div>

                {/* Topics Covered Grouped by Section / Subject (Interactive Tabs) */}
                <div style={{ border: "1px solid #e2e8f0", borderRadius: 8, overflow: "hidden" }}>
                  <div style={{ padding: "10px 14px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0", fontWeight: 800, fontSize: 13.5, color: "#0f2447" }}>
                    Topics &amp; Chapters Covered
                  </div>
                  <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                    {(() => {
                      const activeKey =
                        modalTopicTab === "__ALL__" || groupedSections.some((g) => g.key === modalTopicTab)
                          ? modalTopicTab
                          : groupedSections[0]?.key || "";
                      const visibleGroups =
                        activeKey === "__ALL__"
                          ? groupedSections
                          : groupedSections.filter((g) => g.key === activeKey);
                      return (
                        <>
                          {groupedSections.length > 0 && (
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", paddingBottom: 8, borderBottom: "1px solid #f1f5f9" }}>
                              {groupedSections.map((grp) => {
                                const isActive = activeKey === grp.key;
                                return (
                                  <button
                                    key={grp.key}
                                    type="button"
                                    onClick={() => setModalTopicTab(grp.key)}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 5,
                                      padding: "5px 11px",
                                      borderRadius: 999,
                                      border: `1px solid ${isActive ? "#1d4ed8" : "#cbd5e1"}`,
                                      background: isActive ? "#1d4ed8" : "#ffffff",
                                      color: isActive ? "#ffffff" : "#334155",
                                      fontSize: 12,
                                      fontWeight: 700,
                                      cursor: "pointer",
                                    }}
                                  >
                                    <span>{grp.label}</span>
                                    <span style={{ fontSize: 11, padding: "1px 5px", borderRadius: 999, background: isActive ? "rgba(255,255,255,0.22)" : "#e2e8f0" }}>
                                      {grp.questions.length}
                                    </span>
                                  </button>
                                );
                              })}
                              {groupedSections.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => setModalTopicTab("__ALL__")}
                                  style={{
                                    padding: "5px 10px",
                                    borderRadius: 999,
                                    border: `1px solid ${activeKey === "__ALL__" ? "#0f2447" : "#cbd5e1"}`,
                                    background: activeKey === "__ALL__" ? "#0f2447" : "#ffffff",
                                    color: activeKey === "__ALL__" ? "#ffffff" : "#475569",
                                    fontSize: 11.5,
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    marginLeft: "auto",
                                  }}
                                >
                                  All
                                </button>
                              )}
                            </div>
                          )}

                          {visibleGroups.map((grp) => {
                            const topicLabels = [
                              ...new Set(
                                grp.questions
                                  .map((q) =>
                                    q.chapter && q.topic && q.chapter !== q.topic
                                      ? `${q.chapter} — ${q.topic}`
                                      : q.chapter || q.topic || ""
                                  )
                                  .filter(Boolean)
                              ),
                            ];
                            const secMarks = grp.questions.reduce((s, q) => s + Number(q.marks_correct ?? 4), 0);
                            return (
                              <div key={grp.key} style={{ borderBottom: visibleGroups.length > 1 ? "1px solid #f1f5f9" : "none", paddingBottom: visibleGroups.length > 1 ? 8 : 2 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                                  <strong style={{ fontSize: 13, color: "#0f2447" }}>{grp.label}</strong>
                                  <span style={{ fontSize: 12, color: "#475569", fontWeight: 700 }}>
                                    {grp.questions.length} Qs · {secMarks} Marks
                                  </span>
                                </div>
                                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                  {(topicLabels.length ? topicLabels : [examTest.chapter || "Full Syllabus"]).map((tp, idx) => (
                                    <span key={idx} style={{ fontSize: 11.5, fontWeight: 600, padding: "3px 9px", borderRadius: 999, background: "#eff6ff", color: "#1d4ed8", border: "1px solid #dbeafe" }}>
                                      {tp}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </>
                      );
                    })()}
                  </div>
                </div>

                {/* General Exam Instructions + Palette Symbols */}
                <div className="cbt-tables-2col">
                  <div style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 12, background: "#ffffff" }}>
                    <div style={{ fontWeight: 800, fontSize: 13.5, color: "#0f2447", marginBottom: 8 }}>General Instructions</div>
                    <div style={{ fontSize: 13, color: "#334155", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
                      {resolveExamInstructions(examTest.instructions, examTest.exam_mode)}
                    </div>
                  </div>

                  <div style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 12, background: "#f8fafc" }}>
                    <div style={{ fontWeight: 800, fontSize: 13.5, color: "#0f2447", marginBottom: 8 }}>Question Palette Symbols</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 12, color: "#334155" }}>
                      <div className="cbt-legend-item"><span className="cbt-chip cbt-chip--answered">1</span><span>Answered</span></div>
                      <div className="cbt-legend-item"><span className="cbt-chip cbt-chip--not_answered">2</span><span>Not Answered</span></div>
                      <div className="cbt-legend-item"><span className="cbt-chip cbt-chip--not_visited">3</span><span>Not Visited</span></div>
                      <div className="cbt-legend-item"><span className="cbt-chip cbt-chip--marked">4</span><span>Marked for Review</span></div>
                      <div className="cbt-legend-item" style={{ gridColumn: "span 2" }}>
                        <span className="cbt-chip cbt-chip--answered_marked">5</span>
                        <span>Answered &amp; Marked for Review (Evaluated)</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button type="button" className="cbt-btn cbt-btn--primary" onClick={() => setInstructionsModalOpen(false)}>
                    Back to Exam
                  </button>
                </div>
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
  // DASHBOARD / PRE-EXAM INSTRUCTIONS / POST-TEST ANALYSIS SHELL (LIGHT UI)
  // ══════════════════════════════════════════════════════════════════════════
  return (
    <div className="cbt-root">
      <input
        ref={photoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handlePhotoFileChange}
        style={{ display: "none" }}
      />

      {/* Top White Bar matching CampusPoint Navbar */}
      <header className="cbt-dash-topbar">
        <div className="cbt-brand">
          <span className="cbt-cp-badge">CP</span>
          <span className="cbt-brand-name cbt-brand-name--site">Campus Point</span>
        </div>

        <div className="cbt-topbar-center-line">
          <span>Precision Mocks</span>
          <span className="cbt-topbar-dot" />
          <span>Deep Analytics</span>
          <span className="cbt-topbar-dot" />
          <span>Built for JEE Rankers</span>
        </div>

        <div className="cbt-topbar-right">
          <button
            type="button"
            className="cbt-mentorship-console-btn cbt-mentorship-console-btn--topbar"
            onClick={() => {
              setMobileMenuOpen(false);
              navigate(`/mentorship-dashboard${urlPlan ? `?plan=${encodeURIComponent(urlPlan)}` : ""}`);
            }}
          >
            <ArrowLeft size={15} />
            <span>Mentorship Console</span>
          </button>

          <button
            type="button"
            className="cbt-hamburger-btn"
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            {mobileMenuOpen ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
      </header>

      <div className="cbt-dash-layout">
        {mobileMenuOpen && (
          <div
            className="cbt-mobile-drawer-backdrop"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        {/* Left Console Sidebar (Desktop sticky + Mobile Hamburger Drawer) */}
        <aside className={`cbt-dash-rail ${mobileMenuOpen ? "cbt-dash-rail--open" : ""}`}>
          <nav style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <button
              type="button"
              className={`cbt-dash-nav-btn ${view === "dashboard" && dashTab === "tests" ? "cbt-dash-nav-btn--active" : ""}`}
              onClick={() => { setView("dashboard"); setDashTab("tests"); setMobileMenuOpen(false); }}
            >
              <ClipboardList size={16} /> Tests
            </button>
            <button
              type="button"
              className={`cbt-dash-nav-btn ${view === "dashboard" && dashTab === "history" ? "cbt-dash-nav-btn--active" : ""}`}
              onClick={() => { setView("dashboard"); setDashTab("history"); setMobileMenuOpen(false); }}
            >
              <BarChart3 size={16} /> Performance
            </button>
            <button
              type="button"
              className={`cbt-dash-nav-btn ${view === "dashboard" && dashTab === "mistakes" ? "cbt-dash-nav-btn--active" : ""}`}
              onClick={() => {
                setView("dashboard");
                setDashTab("mistakes");
                setMobileMenuOpen(false);
                if (!mistakesLoaded) loadMistakes();
              }}
            >
              <BookOpen size={16} /> Mistake Notebook
            </button>
            <button
              type="button"
              className="cbt-dash-nav-btn"
              onClick={() => { setReportModal({ open: true, mode: "portal", question: null }); setMobileMenuOpen(false); }}
            >
              <AlertTriangle size={16} color="#ea580c" /> Report Portal Issue
            </button>
          </nav>

          <div className="cbt-aim-card">
            <div style={{ width: 48, height: 48, borderRadius: 999, background: "#ffffff", border: "1px solid #fed7aa", display: "grid", placeItems: "center", marginBottom: 4 }}>
              <Trophy size={24} color="#ea580c" />
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#0f172a" }}>Aim Higher</div>
            <div style={{ fontSize: 12.5, color: "#64748b", lineHeight: 1.45, marginBottom: 8 }}>
              Consistent mock practice with Campus Point builds rank confidence.
            </div>
            <span style={{ display: "inline-block", padding: "4px 12px", borderRadius: 6, background: "#ff693d", color: "#fff", fontSize: 11, fontWeight: 800, letterSpacing: "0.01em" }}>
              {String(profile?.plan || urlPlan || "").toLowerCase().includes("neet")
                ? (String(profile?.plan || urlPlan).includes("2028") ? "Neet-Mentorship-2028" : "Neet-Mentorship-2027")
                : String(profile?.plan || urlPlan || "").toLowerCase().includes("foundation")
                  ? "Foundation-Mentorship (Class 9th -10th)"
                  : String(profile?.plan || urlPlan || "").includes("2028")
                    ? "Jee-Mentorship-2028"
                    : "Jee-Mentorship-2027"}
            </span>
          </div>

          <button
            type="button"
            className="cbt-mentorship-console-btn cbt-mentorship-console-btn--drawer"
            onClick={() => {
              setMobileMenuOpen(false);
              navigate(`/mentorship-dashboard${urlPlan ? `?plan=${encodeURIComponent(urlPlan)}` : ""}`);
            }}
          >
            <ArrowLeft size={15} />
            <span>Mentorship Console</span>
          </button>
        </aside>

        <main className="cbt-dash-main">
          {(loadingInst || loadingAnalysis || autoResuming) && (
            <div style={{ padding: 48, textAlign: "center", color: "#475569" }}>
              <Loader2 size={24} className="animate-spin" style={{ margin: "0 auto 10px" }} />
              <div style={{ fontSize: 14, fontWeight: 600 }}>
                {autoResuming ? "Resuming your active exam session..." : "Loading..."}
              </div>
            </div>
          )}

          {!loadingInst && !loadingAnalysis && !autoResuming && view === "instructions" && instData && (
            <ExamInstructions
              data={instData}
              starting={startingExam}
              error={startError}
              onBack={() => setView("dashboard")}
              onUploadPhoto={handleUploadPhoto}
              onStart={handleStartExam}
              onRequestReattempt={handleRequestReattempt}
              requestingReattempt={requestingTestId === instData?.test?.id}
            />
          )}

          {!loadingInst && !loadingAnalysis && !autoResuming && view === "overview" && overviewAttempt && (
            <PostSubmitOverview
              attempt={overviewAttempt}
              onBackToTests={() => {
                setView("dashboard");
                setDashTab("tests");
              }}
              onOpenDetailedAnalysis={(attemptId) => {
                setDashTab("history");
                handleOpenAnalysis(attemptId);
              }}
              onRequestReattempt={handleRequestReattempt}
              requestingReattempt={requestingTestId === overviewAttempt?.test_id}
            />
          )}

          {!loadingInst && !loadingAnalysis && !autoResuming && view === "analysis" && analysisData && (
            <ExamAnalysis
              analysis={analysisData}
              onBack={() => setView("dashboard")}
              onAnnotateAnswer={handleAnnotateAnswer}
              onSaveReflection={(attId, body) => apiCbtSaveReflection(token, attId, urlPlan, body)}
              onExportPdf={() => handleExportAnalysis(analysisData?.attempt?.id)}
              exportingPdf={exportingAttemptId === analysisData?.attempt?.id}
            />
          )}

          {!loadingInst && !loadingAnalysis && !autoResuming && view === "dashboard" && (
            <div className="cbt-dash-content-wrap">
              {/* Hero Banner with Real IIT Roorkee Image */}
              <div className="cbt-hero-banner">
                <div style={{ position: "relative", zIndex: 2, maxWidth: 560 }}>
                  <h1 style={{ margin: 0, fontSize: 25, fontWeight: 800, color: "#0f2447", letterSpacing: "-0.02em" }}>
                    Your CBT Examination Dashboard
                  </h1>
                  <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "#475569", lineHeight: 1.5 }}>
                    Attempt mentor-assigned and practice tests to track your performance and boost your JEE rank.
                  </p>
                  {!profile?.hasPhoto && (
                    <button
                      type="button"
                      className="cbt-btn cbt-btn--coral"
                      style={{ marginTop: 10, padding: "6px 12px", fontSize: 12 }}
                      onClick={() => photoInputRef.current?.click()}
                    >
                      <Camera size={13} /> Upload Student Photo for Exam Card
                    </button>
                  )}
                </div>

                <img
                  src="/IITroorkee.png"
                  alt="IIT Roorkee Thomason Building"
                  className="cbt-hero-iitr-img"
                />

                <div className="cbt-hero-tagline">
                  <div style={{ fontSize: 19, fontWeight: 800, color: "#0f2447", fontStyle: "italic", lineHeight: 1.2 }}>
                    Dream IIT.
                    <br />
                    Prepare Better.
                  </div>
                  <div className="cbt-hero-tagline-bar" />
                </div>
              </div>

              {/* 4-Column Student / Mentor / Assigned Date / Active Status Strip */}
              <div className="cbt-student-strip">
                <div className="cbt-strip-cell">
                  <div
                    onClick={() => photoInputRef.current?.click()}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 999,
                      overflow: "hidden",
                      background: "#eff6ff",
                      border: "1px solid #bfdbfe",
                      display: "grid",
                      placeItems: "center",
                      flexShrink: 0,
                      cursor: "pointer",
                      color: "#2563eb",
                      fontWeight: 800,
                    }}
                    title="Click to update student photo"
                  >
                    {profile?.photoSignedUrl ? (
                      <img src={profile.photoSignedUrl} alt="Student" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    ) : (
                      <User size={19} />
                    )}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {profile?.studentName || user?.name || "Student"}
                    </div>
                    <div style={{ fontSize: 12, color: "#64748b", fontWeight: 600, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span>{profile?.studentId || "Enrolled Student"}</span>
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        disabled={uploadingPhoto}
                        style={{ background: "none", border: "none", padding: 0, color: "#2563eb", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}
                      >
                        {uploadingPhoto ? "Uploading..." : profile?.hasPhoto ? "Update Photo" : "Upload Photo"}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="cbt-strip-cell">
                  <UserCheck size={20} color="#2563eb" style={{ flexShrink: 0 }} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11.5, color: "#64748b", fontWeight: 600 }}>Mentor</div>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {profile?.mentorName || "Campus Point Mentor"}
                      {profile?.mentorCollege ? ` (${profile.mentorCollege})` : ""}
                    </div>
                  </div>
                </div>

                <div className="cbt-strip-cell">
                  <Calendar size={19} color="#2563eb" style={{ flexShrink: 0 }} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11.5, color: "#64748b", fontWeight: 600 }}>Updated on</div>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0f172a" }}>
                      {latestAssignedDate}
                    </div>
                  </div>
                </div>

                <div className="cbt-strip-cell">
                  <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                    <Clock size={22} color="#e11d48" />
                    <div>
                      <div style={{ fontSize: 11.5, color: "#64748b", fontWeight: 600 }}>
                        {activeResumeTest ? "Active Exam" : "Tests Attempted"}
                      </div>
                      <div style={{ fontSize: 17, fontWeight: 800, color: "#e11d48" }}>
                        {activeResumeTest ? `${activeResumeTest.duration_minutes} mins` : `${attempts.length} Done`}
                      </div>
                    </div>
                  </div>
                  <button type="button" className="cbt-btn" style={{ padding: "5px 9px", fontSize: 11.5 }} onClick={loadDashboard} disabled={loadingDash}>
                    <RefreshCw size={12} />
                  </button>
                </div>
              </div>

              {dashError && (
                <div className="cbt-square-card" style={{ borderColor: "#fecaca", background: "#fef2f2", color: "#dc2626", fontSize: 13.5, fontWeight: 600 }}>
                  {dashError}
                </div>
              )}

              {dashNotice && (
                <div className="cbt-square-card" style={{ borderColor: "#bbf7d0", background: "#f0fdf4", color: "#15803d", fontSize: 13.5, fontWeight: 600, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <span>{dashNotice}</span>
                  <button type="button" onClick={() => setDashNotice("")} style={{ background: "none", border: "none", cursor: "pointer", color: "#15803d" }}>
                    <X size={15} />
                  </button>
                </div>
              )}

              {loadingDash ? (
                <div className="cbt-square-card" style={{ textAlign: "center", padding: 36, color: "#64748b" }}>
                  Loading your test portal...
                </div>
              ) : dashTab === "tests" ? (
                <div className="cbt-dash-main-grid">
                  {/* Single Unified Available Tests Card (Left) */}
                  <div className="cbt-square-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 800, fontSize: 16, color: "#0f2447" }}>
                        <Star size={18} color="#1d4ed8" fill="#1d4ed8" />
                        <span>Available Tests ({mergedTests.length})</span>
                      </div>

                      <div className="cbt-test-search-wrap">
                        <Search size={14} color="#64748b" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)" }} />
                        <input
                          type="text"
                          value={testSearch}
                          onChange={(e) => setTestSearch(e.target.value)}
                          placeholder="Search tests..."
                          style={{
                            width: "100%",
                            padding: "7px 10px 7px 30px",
                            borderRadius: 999,
                            border: "1px solid #cbd5e1",
                            fontSize: 13,
                            background: "#f8fafc",
                            boxSizing: "border-box",
                          }}
                        />
                      </div>
                    </div>

                    {mergedTests.length === 0 ? (
                      <div style={{ color: "#64748b", fontSize: 13.5, padding: "22px 6px", textAlign: "center", border: "1px dashed #cbd5e1", borderRadius: 8 }}>
                        {testSearch
                          ? `No tests match "${testSearch}".`
                          : "No approved CBT tests are published for your batch yet. Once your mentor or admin uploads a test, it will appear here."}
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                        {mergedTests.map((t, idx) => {
                          const tileBg = idx % 3 === 0 ? "#1d4ed8" : idx % 3 === 1 ? "#0284c7" : "#4338ca";
                          const attemptsUsed = Number(t.attempts_used || 0);
                          const allowedAttempts = Number(t.allowed_attempts || 3);
                          const isAtLimit = attemptsUsed >= allowedAttempts;
                          const isInProgress = t.latest_attempt_status === "in_progress";
                          const reqPending = t.reattempt_request_status === "pending";
                          const reqRejected = t.reattempt_request_status === "rejected" && isAtLimit;

                          return (
                            <div key={t.id} style={{ display: "flex", flexDirection: "column" }}>
                              <div className="cbt-test-row">
                                <div className="cbt-test-icon-tile" style={{ background: tileBg }}>
                                  <Atom size={22} />
                                  <span>{String(t.subject || t.category || "JEE").split(",")[0].trim().slice(0, 11)}</span>
                                </div>

                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: 15.5, fontWeight: 800, color: "#0f2447", lineHeight: 1.3 }}>
                                    {t.title}
                                  </div>
                                  <div style={{ fontSize: 12.5, color: "#475569", marginTop: 2 }}>
                                    {t.chapter || t.subject || "Full Syllabus"} · {t.test_number}
                                  </div>
                                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                                    <span
                                      style={{
                                        fontSize: 11,
                                        fontWeight: 700,
                                        padding: "2px 8px",
                                        borderRadius: 999,
                                        background: isAtLimit ? "#fef3c7" : "#eff6ff",
                                        color: isAtLimit ? "#b45309" : "#1d4ed8",
                                      }}
                                    >
                                      Attempts: {attemptsUsed} / {allowedAttempts}
                                    </span>
                                    {t.latest_attempt_status === "submitted" && (
                                      <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "#dcfce7", color: "#15803d" }}>
                                        Completed ({t.latest_score}/{t.latest_max_marks})
                                      </span>
                                    )}
                                    {reqPending && (
                                      <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "#fef3c7", color: "#b45309" }}>
                                        Extra Attempt: Pending Admin
                                      </span>
                                    )}
                                    {reqRejected && t.reattempt_admin_note && (
                                      <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "#fee2e2", color: "#b91c1c" }}>
                                        Declined: {t.reattempt_admin_note}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="cbt-test-stats-group">
                                  <div className="cbt-test-row-stat" style={{ textAlign: "center" }}>
                                    <div style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 14, fontWeight: 800, color: "#0f172a", whiteSpace: "nowrap" }}>
                                      <FileText size={14} color="#64748b" /> {t.question_count}
                                    </div>
                                    <div style={{ fontSize: 11.5, color: "#64748b" }}>Questions</div>
                                  </div>

                                  <div className="cbt-test-row-stat" style={{ textAlign: "center" }}>
                                    <div style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 14, fontWeight: 800, color: "#0f172a", whiteSpace: "nowrap" }}>
                                      <Trophy size={14} color="#ca8a04" /> {Number(t.total_marks)}
                                    </div>
                                    <div style={{ fontSize: 11.5, color: "#64748b" }}>Marks</div>
                                  </div>

                                  <div className="cbt-test-row-stat" style={{ textAlign: "center" }}>
                                    <div style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 14, fontWeight: 800, color: "#0f172a", whiteSpace: "nowrap" }}>
                                      <Clock size={14} color="#64748b" /> {t.duration_minutes} min
                                    </div>
                                    <div style={{ fontSize: 11.5, color: "#64748b" }}>Duration</div>
                                  </div>
                                </div>

                                <div className="cbt-test-cta-col" style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end" }}>
                                  {isInProgress ? (
                                    <>
                                      <button
                                        type="button"
                                        className="cbt-btn cbt-btn--coral"
                                        style={{ borderRadius: 999, padding: "9px 14px", fontWeight: 700 }}
                                        onClick={() => handleOpenTest(t.id)}
                                      >
                                        Resume Test
                                        <ArrowRight size={14} />
                                      </button>
                                      {isAtLimit && !reqPending && (
                                        <button
                                          type="button"
                                          className="cbt-btn"
                                          style={{ borderRadius: 999, padding: "5px 10px", fontSize: 11.5, fontWeight: 700 }}
                                          disabled={requestingTestId === t.id}
                                          onClick={() => handleRequestReattempt(t.id, "Requesting permission during 3rd attempt for an extra re-attempt.")}
                                        >
                                          {requestingTestId === t.id ? "Sending..." : "Request Extra Attempt"}
                                        </button>
                                      )}
                                    </>
                                  ) : isAtLimit ? (
                                    reqPending ? (
                                      <button
                                        type="button"
                                        className="cbt-btn"
                                        disabled
                                        style={{ borderRadius: 999, padding: "9px 13px", fontWeight: 700, background: "#fef3c7", color: "#b45309", borderColor: "#fde68a", cursor: "default" }}
                                      >
                                        Pending Approval
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        className="cbt-btn cbt-btn--primary"
                                        style={{ borderRadius: 999, padding: "9px 14px", fontWeight: 700 }}
                                        disabled={requestingTestId === t.id}
                                        onClick={() => handleRequestReattempt(t.id, "Reached 3-attempt limit; requesting Admin permission for another attempt.")}
                                      >
                                        {requestingTestId === t.id ? "Requesting..." : "Request Admin Re-attempt"}
                                      </button>
                                    )
                                  ) : (
                                    <button
                                      type="button"
                                      className="cbt-btn cbt-btn--coral"
                                      style={{ borderRadius: 999, padding: "9px 14px", fontWeight: 700 }}
                                      onClick={() => handleOpenTest(t.id)}
                                    >
                                      Start Test
                                      <ArrowRight size={14} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Right Column: General Test Instructions & Motivation Quote (Matching Mockup) */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    <div className="cbt-inst-box">
                      <div className="cbt-inst-head">
                        <Lightbulb size={17} color="#fde047" />
                        <span>Test Instructions</span>
                      </div>
                      <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 11, fontSize: 13, color: "#334155", lineHeight: 1.45 }}>
                        {[
                          "Click Start Test to view detailed test instructions, marking scheme & topic breakdown.",
                          "Enter the specific access code provided by your Mentor or Admin and tick the readiness box.",
                          "Anti-Cheat Rule: Switching windows or tabs triggers a 1st-time warning alert; a 2nd switch auto-submits the test.",
                          "Progress & active question state resume automatically if the page reloads; timer auto-submits at zero.",
                        ].map((line, i) => (
                          <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 9 }}>
                            <CheckCircle2 size={16} color="#2563eb" style={{ flexShrink: 0, marginTop: 2 }} />
                            <span>{line}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="cbt-quote-box">
                      <div style={{ fontSize: 14, fontWeight: 700, fontStyle: "italic", lineHeight: 1.5, color: "#0f2447" }}>
                        “Consistent practice today builds a stronger Rank tomorrow.”
                      </div>
                      <div style={{ fontSize: 12, color: "#64748b", fontWeight: 600, marginTop: 8, textAlign: "right" }}>
                        — Campus Point
                      </div>
                    </div>
                  </div>
                </div>
              ) : dashTab === "history" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  {attempts.some((a) => a.status === "submitted") && (
                    <Suspense
                      fallback={
                        <div className="cbt-square-card" style={{ padding: 24, textAlign: "center", color: "#64748b", fontSize: 13 }}>
                          Loading score &amp; accuracy trend charts...
                        </div>
                      }
                    >
                      <PerformanceTrends attempts={attempts} />
                    </Suspense>
                  )}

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
                            {attempts.map((a) => {
                              const showRank =
                                a.category === "full" &&
                                (a.exam_mode === "jee_main" || a.exam_mode === "jee_advanced") &&
                                a.percentile != null;
                              return (
                                <tr key={a.id}>
                                  <td style={{ fontWeight: 700 }}>
                                    {a.test_title}
                                    {a.attempt_number > 1 ? (
                                      <span style={{ marginLeft: 6, fontSize: 11, color: "#64748b", fontWeight: 600 }}>
                                        (Attempt #{a.attempt_number})
                                      </span>
                                    ) : null}
                                  </td>
                                  <td>{a.score} / {a.max_marks}</td>
                                  <td>{a.accuracy_pct}%</td>
                                  <td>{showRank ? `${a.percentile}%ile` : <span style={{ color: "#64748b", fontSize: 12 }}>Practice</span>}</td>
                                  <td>{a.time_analytics?.totalTime?.formatted || `${Math.floor((a.time_spent_seconds || 0) / 60)}m ${(a.time_spent_seconds || 0) % 60}s`}</td>
                                  <td>
                                    {a.status === "submitted" ? (
                                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                        <button type="button" className="cbt-btn cbt-btn--primary" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => handleOpenAnalysis(a.id)}>
                                          View Analysis
                                        </button>
                                        <button
                                          type="button"
                                          className="cbt-btn"
                                          disabled={exportingAttemptId === a.id}
                                          style={{
                                            padding: "5px 10px",
                                            fontSize: 12,
                                            display: "inline-flex",
                                            alignItems: "center",
                                            gap: 5,
                                            borderColor: "#f97316",
                                            color: "#c2410c",
                                            background: "#fff7ed",
                                            fontWeight: 600,
                                          }}
                                          onClick={() => handleExportAnalysis(a.id)}
                                        >
                                          {exportingAttemptId === a.id ? <Loader2 size={12} className="cbt-spin" /> : <Download size={12} />}
                                          {exportingAttemptId === a.id ? "Exporting..." : "Export Analysis"}
                                        </button>
                                      </div>
                                    ) : (
                                      <button type="button" className="cbt-btn" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => handleOpenTest(a.test_id)}>
                                        Resume
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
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

                          {m.prompt_latex ? (
                            <div style={{ fontSize: 14 }}>
                              <MathText text={m.prompt_latex} />
                            </div>
                          ) : null}

                          {(m.prompt_image_signed_url || (Array.isArray(m.prompt_images) && m.prompt_images.some((i) => i?.signed_url))) && (
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                              {m.prompt_image_signed_url ? (
                                <img src={m.prompt_image_signed_url} alt="Question diagram" style={{ maxHeight: 190, borderRadius: 6, border: "1px solid #e2e8f0" }} />
                              ) : null}
                              {Array.isArray(m.prompt_images) && m.prompt_images.map((img, i) =>
                                img?.signed_url && img.signed_url !== m.prompt_image_signed_url ? (
                                  <img key={i} src={img.signed_url} alt={img.alt || "Diagram"} style={{ maxHeight: 190, borderRadius: 6, border: "1px solid #e2e8f0" }} />
                                ) : null
                              )}
                            </div>
                          )}

                          {Array.isArray(m.options) && m.options.length > 0 && (
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 6 }}>
                              {m.options.map((opt, idx) => {
                                const ok = String(opt?.key || String.fromCharCode(65 + idx)).toUpperCase();
                                return (
                                  <div key={ok} style={{ padding: "6px 9px", borderRadius: 6, border: "1px solid #e2e8f0", background: "#f8fafc", fontSize: 12.5, display: "flex", gap: 6, alignItems: "flex-start" }}>
                                    <strong>({ok})</strong>
                                    <div style={{ flex: 1 }}>
                                      {opt?.text ? <MathText text={opt.text} /> : null}
                                      {opt?.signed_url ? (
                                        <img src={opt.signed_url} alt={`Option ${ok}`} style={{ display: "block", marginTop: opt.text ? 4 : 0, maxHeight: 110, borderRadius: 4, border: "1px solid #cbd5e1" }} />
                                      ) : null}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                            <input
                              type="text"
                              placeholder={m.question_type === "multi" ? "e.g. A,C" : "Retry answer (A/B/C/D or number)"}
                              value={retryInputs[m.id] || ""}
                              onChange={(e) => setRetryInputs((p) => ({ ...p, [m.id]: e.target.value }))}
                              style={{ padding: "7px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, width: 230 }}
                            />
                            <button
                              type="button"
                              className="cbt-btn cbt-btn--primary"
                              disabled={retryingId === m.id}
                              onClick={() => handleRetryMistake(m)}
                            >
                              {retryingId === m.id ? (
                                <>
                                  <Loader2 size={14} className="cbt-spin" /> Checking...
                                </>
                              ) : (
                                "Check Retry"
                              )}
                            </button>
                            <button
                              type="button"
                              className={`cbt-btn ${m.review_status === "mastered" ? "cbt-btn--success" : ""}`}
                              disabled={masteringId === m.id}
                              onClick={() => handleMarkMastered(m)}
                            >
                              {masteringId === m.id ? (
                                <Loader2 size={14} className="cbt-spin" />
                              ) : (
                                <CheckCircle2 size={14} color={m.review_status === "mastered" ? "#ffffff" : "#15803d"} />
                              )}
                              {m.review_status === "mastered" ? "Mastered" : "Mark Mastered"}
                            </button>
                          </div>

                          {fb && (
                            <div
                              style={{
                                fontSize: 13,
                                padding: "10px 12px",
                                borderRadius: 8,
                                background: fb.solvedCorrectly ? "#f0fdf4" : "#fef2f2",
                                border: `1px solid ${fb.solvedCorrectly ? "#bbf7d0" : "#fecaca"}`,
                                color: fb.solvedCorrectly ? "#15803d" : "#b91c1c",
                                fontWeight: 600,
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                                <span>
                                  {fb.solvedCorrectly
                                    ? "Correct! Scheduled next review."
                                    : "Incorrect answer — retry again or view the solution."}
                                </span>
                                {(fb.solution_latex || (Array.isArray(fb.solution_images) && fb.solution_images.some((i) => i?.signed_url)) || (fb.correct_answer !== undefined && fb.correct_answer !== null && fb.correct_answer !== "")) && (
                                  <button
                                    type="button"
                                    className="cbt-btn"
                                    onClick={() => setVisibleMistakeSolutions((prev) => ({ ...prev, [m.id]: !prev[m.id] }))}
                                    style={{
                                      padding: "4px 10px",
                                      fontSize: 12,
                                      fontWeight: 700,
                                      borderRadius: 6,
                                      background: visibleMistakeSolutions[m.id] ? "#f1f5f9" : "#ffffff",
                                      borderColor: visibleMistakeSolutions[m.id] ? "#94a3b8" : (fb.solvedCorrectly ? "#86efac" : "#fca5a5"),
                                      color: visibleMistakeSolutions[m.id] ? "#334155" : (fb.solvedCorrectly ? "#15803d" : "#b91c1c"),
                                    }}
                                  >
                                    {visibleMistakeSolutions[m.id] ? (
                                      <>
                                        <EyeOff size={13} /> Hide Solution
                                      </>
                                    ) : (
                                      <>
                                        <Lightbulb size={13} /> Show Solution
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>

                              {visibleMistakeSolutions[m.id] && (
                                <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${fb.solvedCorrectly ? "#bbf7d0" : "#fecaca"}`, color: "#0f172a", fontWeight: 400 }}>
                                  {fb.correct_answer !== undefined && fb.correct_answer !== null && fb.correct_answer !== "" && (
                                    <div style={{ marginBottom: 6, fontSize: 12.5, fontWeight: 700, color: "#15803d" }}>
                                      Correct Answer: {Array.isArray(fb.correct_answer) ? fb.correct_answer.join(", ") : String(fb.correct_answer)}
                                    </div>
                                  )}
                                  {fb.solution_latex && (
                                    <div>
                                      <MathText text={fb.solution_latex} />
                                    </div>
                                  )}
                                  {Array.isArray(fb.solution_images) && fb.solution_images.map((img, i) =>
                                    img?.signed_url ? (
                                      <img key={i} src={img.signed_url} alt="Solution diagram" style={{ display: "block", marginTop: 6, maxHeight: 190, borderRadius: 6, border: "1px solid #e2e8f0" }} />
                                    ) : null
                                  )}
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
