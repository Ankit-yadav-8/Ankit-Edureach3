import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
  ZoomIn,
} from "lucide-react";
import {
  apiCbtAdminAssembleTest,
  apiCbtAdminAssignStudents,
  apiCbtAdminCreateChapter,
  apiCbtAdminCreateQuestion,
  apiCbtAdminCreateTest,
  apiCbtAdminCreateTopic,
  apiCbtAdminDeleteQuestion,
  apiCbtAdminDeleteTest,
  apiCbtAdminMentors,
  apiCbtAdminPickByNumbers,
  apiCbtAdminQuestions,
  apiCbtAdminReattemptRequests,
  apiCbtAdminRegradeTest,
  apiCbtAdminReports,
  apiCbtAdminResolveReattemptRequest,
  apiCbtAdminTestAttempts,
  apiCbtAdminResolveReport,
  apiCbtAdminTaxonomy,
  apiCbtAdminTestDetail,
  apiCbtAdminTests,
  apiCbtAdminUpdateQuestion,
  apiCbtAdminUpdateTest,
  apiCbtAdminUploadAsset,
} from "../auth/api.js";
import MathText from "./CBT/MathText.jsx";
import {
  getDefaultExamInstructions,
  isPresetExamInstructions,
  resolveExamInstructions,
} from "./CBT/ExamInstructions.jsx";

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
  background: "#ffffff",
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

const BATCH_PLANS = [
  { value: "mentor-jee-2027", label: "Jee-Mentorship-2027" },
  { value: "mentor-jee-2028", label: "Jee-Mentorship-2028" },
  { value: "mentor-neet-2027", label: "Neet-Mentorship-2027" },
  { value: "mentor-neet-2028", label: "Neet-Mentorship-2028" },
  { value: "mentor-foundation", label: "Foundation-Mentorship (Class 9th -10th)" },
  { value: "all", label: "All Mentorship Batches" },
];

function emptyNewTestForm() {
  return {
    title: "",
    batch_plan: "mentor-jee-2027",
    category: "full",
    exam_mode: "jee_main",
    subjects: ["Physics", "Chemistry", "Mathematics"],
    chapter: "",
    duration_minutes: 180,
    total_marks: 300,
    instructions: getDefaultExamInstructions("jee_main"),
    require_access_code: false,
    published_to_mentors: false,
    is_published: false,
  };
}

async function fileToCompressedDataUrl(file, maxDim = 1280) {
  const raw = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read image"));
    reader.readAsDataURL(file);
  });
  if (file.type === "image/svg+xml") return raw;

  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Invalid image"));
    el.src = raw;
  });
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  const webp = canvas.toDataURL("image/webp", 0.88);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png");
}

function emptyQuestionDraft(subject = "Physics", nextBankQno = "") {
  return {
    id: null,
    bank_qno: nextBankQno ? String(nextBankQno) : "",
    subject,
    chapter: "",
    topic: "",
    difficulty: "moderate",
    question_type: "single",
    prompt_latex: "",
    prompt_image_url: "",
    prompt_image_signed_url: "",
    prompt_images: [],
    options: [
      { key: "A", text: "", image_path: null, signed_url: "" },
      { key: "B", text: "", image_path: null, signed_url: "" },
      { key: "C", text: "", image_path: null, signed_url: "" },
      { key: "D", text: "", image_path: null, signed_url: "" },
    ],
    correct_answer: "A",
    marks_correct: 4,
    marks_wrong: -1,
    partial_marking: false,
    ideal_time_seconds: 90,
    solution_latex: "",
    solution_images: [],
    question_source: "",
    regradeSubmitted: false,
  };
}

function collectPromptImages(q) {
  const out = [];
  const seen = new Set();
  if (q?.prompt_image_signed_url) {
    const key = q.prompt_image_url || q.prompt_image_signed_url;
    seen.add(key);
    out.push({ signed_url: q.prompt_image_signed_url, alt: "Question diagram" });
  }
  if (Array.isArray(q?.prompt_images)) {
    for (const img of q.prompt_images) {
      if (!img?.signed_url) continue;
      const key = img.path || img.signed_url;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(img);
    }
  }
  return out;
}

function hasAnyQuestionMedia(q) {
  if (q?.prompt_image_signed_url) return true;
  if (Array.isArray(q?.prompt_images) && q.prompt_images.some((i) => i?.signed_url || i?.path)) return true;
  if (Array.isArray(q?.options) && q.options.some((o) => o?.signed_url || o?.image_path)) return true;
  return false;
}

const QuestionVisualPreview = React.memo(function QuestionVisualPreview({ q, onZoom, compact = false }) {
  if (!q) return null;
  const promptImgs = collectPromptImages(q);
  const opts = Array.isArray(q.options) ? q.options : [];
  const hasOptionImages = opts.some((o) => o?.signed_url);
  const hasOptionText = opts.some((o) => String(o?.text || "").trim());

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {q.prompt_latex ? (
        <div style={{ fontSize: compact ? 12.5 : 13.5, color: "#0f172a", lineHeight: 1.45 }}>
          <MathText text={compact ? String(q.prompt_latex).slice(0, 220) : q.prompt_latex} />
        </div>
      ) : promptImgs.length === 0 ? (
        <div style={{ fontSize: 12, color: "#94a3b8", fontStyle: "italic" }}>(No prompt text)</div>
      ) : null}

      {promptImgs.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {promptImgs.map((img, i) => (
            <button
              key={i}
              type="button"
              onClick={() => onZoom?.(img.signed_url, `Q#${q.bank_qno || "?"} Diagram`)}
              title="Click to zoom diagram"
              style={{
                padding: 3,
                borderRadius: 6,
                border: "1px solid #cbd5e1",
                background: "#ffffff",
                cursor: "zoom-in",
                display: "inline-flex",
                alignItems: "center",
                position: "relative",
              }}
            >
              <img
                src={img.signed_url}
                alt={img.alt || "Question diagram"}
                loading="lazy"
                style={{
                  maxHeight: compact ? 92 : 140,
                  maxWidth: compact ? 190 : 280,
                  objectFit: "contain",
                  display: "block",
                  borderRadius: 4,
                }}
              />
            </button>
          ))}
        </div>
      )}

      {(hasOptionImages || (!compact && hasOptionText)) && opts.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: hasOptionImages ? "repeat(auto-fit, minmax(120px, 1fr))" : "repeat(auto-fit, minmax(140px, 1fr))",
            gap: 6,
            marginTop: 2,
          }}
        >
          {opts.map((opt, idx) => {
            const k = String(opt?.key || String.fromCharCode(65 + idx)).toUpperCase();
            if (!opt?.signed_url && compact && !opt?.text) return null;
            return (
              <div
                key={k}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "4px 7px",
                  borderRadius: 6,
                  border: "1px solid #e2e8f0",
                  background: "#f8fafc",
                  fontSize: 11.5,
                  minWidth: 0,
                }}
              >
                <strong style={{ color: "#1d4ed8", flexShrink: 0 }}>({k})</strong>
                <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
                  {opt?.text ? (
                    <span style={{ color: "#334155", overflow: "hidden", textOverflow: "ellipsis" }}>
                      <MathText text={compact ? String(opt.text).slice(0, 60) : opt.text} />
                    </span>
                  ) : null}
                  {opt?.signed_url ? (
                    <img
                      src={opt.signed_url}
                      alt={`Option ${k}`}
                      loading="lazy"
                      onClick={() => onZoom?.(opt.signed_url, `Q#${q.bank_qno || "?"} Option (${k})`)}
                      style={{
                        maxHeight: compact ? 52 : 84,
                        maxWidth: "100%",
                        objectFit: "contain",
                        borderRadius: 4,
                        border: "1px solid #cbd5e1",
                        background: "#fff",
                        cursor: "zoom-in",
                        alignSelf: "flex-start",
                      }}
                    />
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});

const BankPickerCard = React.memo(function BankPickerCard({ q, added, onEdit, onToggle, onZoom }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        padding: "10px 12px",
        border: `1px solid ${added ? "#86efac" : "#e2e8f0"}`,
        background: added ? "#f0fdf4" : "#ffffff",
        borderRadius: 8,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span style={{ fontSize: 11.5, fontWeight: 800, padding: "2px 7px", borderRadius: 5, background: "#0f2447", color: "#fff" }}>
            Bank Q#{q.bank_qno || "?"}
          </span>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>
            {q.subject} · {q.chapter || "General"} · <span style={{ textTransform: "uppercase" }}>{q.difficulty}</span> (+{q.marks_correct}/{q.marks_wrong})
          </span>
        </div>
        <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
          <button type="button" style={{ ...BTN, padding: "5px 8px", fontSize: 11.5 }} onClick={() => onEdit(q)} title="Edit Question & Images">
            <Edit3 size={12} />
          </button>
          <button
            type="button"
            style={{
              ...BTN,
              padding: "5px 10px",
              fontSize: 12,
              background: added ? "#15803d" : "#1d4ed8",
              color: "#ffffff",
              borderColor: added ? "#15803d" : "#1d4ed8",
            }}
            onClick={() => onToggle(q)}
          >
            {added ? "Added ✓" : "+ Add"}
          </button>
        </div>
      </div>
      <QuestionVisualPreview q={q} compact onZoom={onZoom} />
    </div>
  );
});

const PaperItemCard = React.memo(function PaperItemCard({
  item,
  idx,
  totalCount,
  sectionNames,
  onJumpQno,
  onChangeSection,
  onMove,
  onRemove,
  onZoom,
}) {
  const [draftQno, setDraftQno] = useState(String(idx + 1));

  useEffect(() => {
    setDraftQno(String(idx + 1));
  }, [idx]);

  const commitQno = () => {
    const parsed = Number(draftQno);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > totalCount || Math.round(parsed) === idx + 1) {
      setDraftQno(String(idx + 1));
      return;
    }
    onJumpQno(idx, Math.round(parsed));
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        padding: "9px 11px",
        border: "1px solid #e2e8f0",
        borderRadius: 8,
        background: "#fcfcfd",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <label style={{ fontSize: 12, fontWeight: 800, color: "#1d4ed8", display: "inline-flex", alignItems: "center", gap: 4 }}>
            Q#
            <input
              type="number"
              min={1}
              max={totalCount}
              value={draftQno}
              onChange={(e) => setDraftQno(e.target.value)}
              onBlur={commitQno}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitQno();
                }
              }}
              style={{ ...INPUT, width: 54, padding: "3px 5px", fontWeight: 800, fontSize: 12, textAlign: "center" }}
              title="Type Question # and press Enter to reorder"
            />
          </label>
          <span style={{ fontSize: 11, fontWeight: 800, padding: "2px 6px", borderRadius: 4, background: "#0f2447", color: "#fff" }}>
            Bank #{item.question?.bank_qno || "?"}
          </span>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>
            {item.question?.subject} · {item.question?.chapter || "General"}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <select
            style={{ ...INPUT, width: 115, padding: "4px 6px", fontSize: 11.5 }}
            value={item.sectionKey}
            onChange={(e) => onChangeSection(idx, e.target.value)}
          >
            {sectionNames.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
          <button type="button" style={{ ...BTN, padding: "4px 6px" }} onClick={() => onMove(idx, -1)} disabled={idx === 0} title="Move Up"><ArrowUp size={12} /></button>
          <button type="button" style={{ ...BTN, padding: "4px 6px" }} onClick={() => onMove(idx, 1)} disabled={idx === totalCount - 1} title="Move Down"><ArrowDown size={12} /></button>
          <button
            type="button"
            style={{ ...BTN, padding: "4px 8px", fontSize: 11.5, color: "#dc2626", borderColor: "#fecaca" }}
            onClick={() => onRemove(item.question || { id: item.question_id })}
          >
            Remove
          </button>
        </div>
      </div>

      <QuestionVisualPreview q={item.question} compact onZoom={onZoom} />
    </div>
  );
});

export default function AdminCBT({ adminToken }) {
  const [subTab, setSubTab] = useState("tests"); // tests | bank | codes | reports
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState({ type: "", text: "" });

  // Core Data
  const [taxonomy, setTaxonomy] = useState({ subjects: [], chapters: [], topics: [] });
  const [tests, setTests] = useState([]);
  const [serverQuestions, setServerQuestions] = useState([]);
  const [allBankCache, setAllBankCache] = useState([]);
  const [bankCacheComplete, setBankCacheComplete] = useState(false);
  const [loadingBank, setLoadingBank] = useState(false);
  const [eligibleStudents, setEligibleStudents] = useState([]);
  const [reports, setReports] = useState([]);
  const [reportFilter, setReportFilter] = useState("open");
  const [reattemptRequests, setReattemptRequests] = useState([]);
  const [reattemptFilter, setReattemptFilter] = useState("all");
  const [grantCountByReq, setGrantCountByReq] = useState({});
  const [adminNoteByReq, setAdminNoteByReq] = useState({});
  const [resolvingReqId, setResolvingReqId] = useState("");

  // Bank Filters
  const [bankFilter, setBankFilter] = useState({ subject: "", chapter: "", topic: "", difficulty: "", q: "", sort: "qno_asc" });
  const [nextBankQno, setNextBankQno] = useState(1);

  // Test Creation & Active Test Detail (Starts clean with NO auto-selected old test!)
  const [newTestForm, setNewTestForm] = useState(emptyNewTestForm);
  const [showNewTestForm, setShowNewTestForm] = useState(false);
  const [selectedTestId, setSelectedTestId] = useState("");
  const [testStep, setTestStep] = useState("paper"); // details | paper | assign
  const [testDetail, setTestDetail] = useState(null); // { test, sections, questions }
  const [sectionsDraft, setSectionsDraft] = useState([]);
  const [paperItems, setPaperItems] = useState([]); // [{ question_id, question, sectionKey, qno, marks_correct, marks_wrong }]
  const [savingTest, setSavingTest] = useState(false);
  const [autoPickCount, setAutoPickCount] = useState(10);
  const [pickNumbersInput, setPickNumbersInput] = useState("");
  const [pickingNumbers, setPickingNumbers] = useState(false);
  const [zoomImage, setZoomImage] = useState(null);

  // Direct Student Assignment State
  const [assignedStudentIds, setAssignedStudentIds] = useState([]);
  const [assignStudentSearch, setAssignStudentSearch] = useState("");
  const [assignNote, setAssignNote] = useState("");
  const [assigningStudents, setAssigningStudents] = useState(false);

  // Question Editor Modal / Form
  const [qDraft, setQDraft] = useState(null);
  const [uploadingRole, setUploadingRole] = useState("");
  const [savingQ, setSavingQ] = useState(false);
  const [newChapName, setNewChapName] = useState("");
  const [newTopicName, setNewTopicName] = useState("");

  const [extraMinByReport, setExtraMinByReport] = useState({});
  const [resolveNoteByReport, setResolveNoteByReport] = useState({});
  const [attemptsModal, setAttemptsModal] = useState({
    open: false,
    loading: false,
    test: null,
    attempts: [],
    summary: null,
    regrading: false,
  });
  const [attemptSearch, setAttemptSearch] = useState("");
  const [attemptStatusFilter, setAttemptStatusFilter] = useState("all"); // all | submitted | live
  const [attemptSort, setAttemptSort] = useState("latest"); // latest | score_desc | score_asc | acc_desc
  const [refreshingTests, setRefreshingTests] = useState(false);

  const refreshTestCounts = useCallback(async () => {
    setRefreshingTests(true);
    try {
      const res = await apiCbtAdminTests(adminToken);
      setTests(res.tests || []);
    } catch {
      // Soft fail cleanly
    } finally {
      setRefreshingTests(false);
    }
  }, [adminToken]);

  const openTestAttemptsModal = async (testRow) => {
    setAttemptSearch("");
    setAttemptStatusFilter("all");
    setAttemptSort("latest");
    setAttemptsModal({ open: true, loading: true, test: testRow, attempts: [], summary: null, regrading: false });
    try {
      const res = await apiCbtAdminTestAttempts(adminToken, testRow.id);
      setAttemptsModal({
        open: true,
        loading: false,
        test: res.test || testRow,
        attempts: res.attempts || [],
        summary: res.summary || null,
        regrading: false,
      });
    } catch (e) {
      setAttemptsModal({ open: false, loading: false, test: null, attempts: [], summary: null, regrading: false });
      notify("err", e?.message || "Could not load student attempts for this test");
    }
  };

  const handleRegradeInsideModal = async () => {
    if (!attemptsModal.test?.id) return;
    setAttemptsModal((prev) => ({ ...prev, regrading: true }));
    try {
      await apiCbtAdminRegradeTest(adminToken, attemptsModal.test.id);
      const [res] = await Promise.all([
        apiCbtAdminTestAttempts(adminToken, attemptsModal.test.id),
        refreshTestCounts(),
      ]);
      setAttemptsModal({
        open: true,
        loading: false,
        test: res.test || attemptsModal.test,
        attempts: res.attempts || [],
        summary: res.summary || null,
        regrading: false,
      });
      notify("ok", "Scores and analytics re-evaluated cleanly.");
    } catch (e) {
      setAttemptsModal((prev) => ({ ...prev, regrading: false }));
      notify("err", e?.message || "Failed to re-evaluate scores");
    }
  };

  const notify = (type, text) => {
    setBanner({ type, text });
    if (type === "ok") setTimeout(() => setBanner({ type: "", text: "" }), 4500);
  };

  const subjectList = useMemo(() => {
    if (taxonomy.subjects?.length) return taxonomy.subjects.map((s) => s.name);
    return ["Physics", "Chemistry", "Mathematics"];
  }, [taxonomy.subjects]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [taxRes, tRes, qRes, mRes, rRes, rrRes] = await Promise.all([
        apiCbtAdminTaxonomy(adminToken),
        apiCbtAdminTests(adminToken),
        apiCbtAdminQuestions(adminToken, { limit: 500 }),
        apiCbtAdminMentors(adminToken),
        apiCbtAdminReports(adminToken, reportFilter),
        apiCbtAdminReattemptRequests(adminToken, "all"),
      ]);
      setTaxonomy(taxRes);
      setTests(tRes.tests || []);
      const loadedQs = qRes.questions || [];
      setServerQuestions(loadedQs);
      if ((qRes.total || 0) <= loadedQs.length) {
        setAllBankCache(loadedQs);
        setBankCacheComplete(true);
      } else {
        setBankCacheComplete(false);
      }
      if (qRes.next_bank_qno) setNextBankQno(qRes.next_bank_qno);
      setEligibleStudents(mRes.students || []);
      setReports(rRes.reports || []);
      setReattemptRequests(rrRes.requests || []);
    } catch (e) {
      notify("err", e?.message || "Failed to load CBT Admin data");
    } finally {
      setLoading(false);
    }
  }, [adminToken, reportFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Refresh complete bank cache on Question Create / Edit / Delete
  const refreshBankFromServer = useCallback(async () => {
    if (!adminToken) return;
    setLoadingBank(true);
    try {
      const res = await apiCbtAdminQuestions(adminToken, { limit: 500 });
      const loadedQs = res.questions || [];
      setServerQuestions(loadedQs);
      if ((res.total || 0) <= loadedQs.length) {
        setAllBankCache(loadedQs);
        setBankCacheComplete(true);
      } else {
        setBankCacheComplete(false);
      }
      if (res.next_bank_qno) setNextBankQno(res.next_bank_qno);
    } catch {
      // Keep current list on transient error
    } finally {
      setLoadingBank(false);
    }
  }, [adminToken]);

  // Server-side Question Bank lookup only needed when bank > 500 questions
  const fetchFilteredBank = useCallback(async () => {
    if (!adminToken || bankCacheComplete) return;
    setLoadingBank(true);
    try {
      const res = await apiCbtAdminQuestions(adminToken, {
        subject: bankFilter.subject || undefined,
        chapter: bankFilter.chapter || undefined,
        topic: bankFilter.topic || undefined,
        difficulty: bankFilter.difficulty || undefined,
        q: bankFilter.q.trim() || undefined,
        sort: bankFilter.sort || "qno_asc",
        limit: 500,
      });
      setServerQuestions(res.questions || []);
      if (res.next_bank_qno) setNextBankQno(res.next_bank_qno);
    } catch {
      // Soft fallback keeps currently visible items
    } finally {
      setLoadingBank(false);
    }
  }, [adminToken, bankFilter, bankCacheComplete]);

  useEffect(() => {
    if (loading || bankCacheComplete) return undefined;
    const t = setTimeout(fetchFilteredBank, 200);
    return () => clearTimeout(t);
  }, [fetchFilteredBank, loading, bankCacheComplete]);

  // 0ms Instant In-Memory Question Bank Filtering & Sorting when allBankCache covers entire DB
  const questions = useMemo(() => {
    if (!bankCacheComplete) return serverQuestions;
    const rawSearch = String(bankFilter.q || "").trim();
    const numOnlyMatch = rawSearch.match(/^(?:q#?|#)?(\d+)$/i);
    const searchLower = rawSearch.toLowerCase();

    const filtered = allBankCache.filter((item) => {
      if (bankFilter.subject && item.subject !== bankFilter.subject) return false;
      if (bankFilter.chapter && item.chapter !== bankFilter.chapter) return false;
      if (bankFilter.topic && item.topic !== bankFilter.topic) return false;
      if (bankFilter.difficulty && item.difficulty !== bankFilter.difficulty) return false;
      if (rawSearch) {
        if (numOnlyMatch) {
          const targetNum = Number(numOnlyMatch[1]);
          const hay = `${item.prompt_latex || ""} ${item.topic || ""} ${item.chapter || ""} ${item.question_source || ""}`.toLowerCase();
          if (item.bank_qno !== targetNum && !hay.includes(searchLower)) return false;
        } else {
          const hay = `${item.prompt_latex || ""} ${item.topic || ""} ${item.chapter || ""} ${item.question_source || ""}`.toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
      }
      return true;
    });

    const sortMode = bankFilter.sort || "qno_asc";
    return [...filtered].sort((a, b) => {
      if (sortMode === "newest") {
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
      }
      if (sortMode === "qno_desc") {
        return (Number(b.bank_qno) || 0) - (Number(a.bank_qno) || 0);
      }
      return (Number(a.bank_qno) || 999999) - (Number(b.bank_qno) || 999999);
    });
  }, [bankCacheComplete, allBankCache, serverQuestions, bankFilter]);

  const loadTestDetail = useCallback(
    async (tid) => {
      if (!tid) {
        setTestDetail(null);
        setSectionsDraft([]);
        setPaperItems([]);
        setAssignedStudentIds([]);
        return;
      }
      try {
        const d = await apiCbtAdminTestDetail(adminToken, tid);
        setTestDetail({
          ...d,
          test: d.test
            ? {
                ...d.test,
                instructions: resolveExamInstructions(d.test.instructions, d.test.exam_mode),
              }
            : d.test,
        });
        setAssignedStudentIds(Array.isArray(d.assigned_student_ids) ? d.assigned_student_ids : []);
        if (d.sections?.length) {
          setSectionsDraft(
            d.sections.map((s) => ({
              id: s.id,
              tempKey: s.name,
              name: s.name,
              sort_order: s.sort_order,
              marks_correct: s.marks_correct,
              marks_wrong: s.marks_wrong,
              partial_marking: Boolean(s.partial_marking),
            }))
          );
        } else {
          const parsedSubs = String(d.test?.subject || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          const fallback = parsedSubs.length ? parsedSubs : ["Physics"];
          setSectionsDraft(
            fallback.map((name, idx) => ({
              tempKey: name,
              name,
              sort_order: idx + 1,
              marks_correct: 4,
              marks_wrong: -1,
              partial_marking: d.test?.exam_mode === "jee_advanced",
            }))
          );
        }
        const secIdToName = new Map((d.sections || []).map((s) => [s.id, s.name]));
        setPaperItems(
          (d.questions || []).map((q, idx) => ({
            question_id: q.id,
            question: q,
            sectionKey: (q.section_id && secIdToName.get(q.section_id)) || q.subject || "Physics",
            qno: q.qno || idx + 1,
            marks_correct: q.marks_correct,
            marks_wrong: q.marks_wrong,
            partial_marking: Boolean(q.partial_marking),
          }))
        );
      } catch (e) {
        notify("err", e?.message || "Failed to load selected test");
      }
    },
    [adminToken]
  );

  useEffect(() => {
    loadTestDetail(selectedTestId);
  }, [selectedTestId, loadTestDetail]);

  const reloadQuestions = useCallback(async () => {
    await refreshBankFromServer();
  }, [refreshBankFromServer]);

  const paperQuestionIds = useMemo(() => new Set(paperItems.map((p) => p.question_id)), [paperItems]);

  const paperTotalMarks = useMemo(
    () => paperItems.reduce((acc, p) => acc + Number(p.marks_correct ?? p.question?.marks_correct ?? 4), 0),
    [paperItems]
  );

  const paperSubjectCounts = useMemo(() => {
    const map = {};
    for (const p of paperItems) {
      const k = p.sectionKey || p.question?.subject || "General";
      map[k] = (map[k] || 0) + 1;
    }
    return map;
  }, [paperItems]);

  // ── Toggle Subject Selection in New Test Form ────────────────────────────
  const toggleNewFormSubject = (subName) => {
    setNewTestForm((prev) => {
      const exists = prev.subjects.includes(subName);
      const next = exists ? prev.subjects.filter((s) => s !== subName) : [...prev.subjects, subName];
      return { ...prev, subjects: next };
    });
  };

  // ── Toggle Subject Section in Active Test Settings ───────────────────────
  const toggleActiveTestSubject = (subName) => {
    setSectionsDraft((prev) => {
      const exists = prev.some((s) => s.name.toLowerCase() === subName.toLowerCase());
      let next;
      if (exists) {
        if (prev.length <= 1) return prev;
        next = prev.filter((s) => s.name.toLowerCase() !== subName.toLowerCase());
      } else {
        next = [
          ...prev,
          {
            tempKey: subName,
            name: subName,
            sort_order: prev.length + 1,
            marks_correct: 4,
            marks_wrong: -1,
            partial_marking: testDetail?.test?.exam_mode === "jee_advanced",
          },
        ];
      }
      setTestDetail((td) =>
        td?.test ? { ...td, test: { ...td.test, subject: next.map((s) => s.name).join(", ") } } : td
      );
      return next;
    });
  };

  // ── Create Blank New Test ────────────────────────────────────────────────
  const handleCreateTest = async (e) => {
    e.preventDefault();
    if (!newTestForm.title.trim()) {
      return notify("err", "Please enter a Test Title.");
    }
    if (!newTestForm.subjects.length) {
      return notify("err", "Select at least one Subject (Physics / Chemistry / Mathematics).");
    }
    setSavingTest(true);
    try {
      const payload = {
        ...newTestForm,
        subject: newTestForm.subjects.join(", "),
        subjects: newTestForm.subjects,
      };
      const res = await apiCbtAdminCreateTest(adminToken, payload);
      notify("ok", `Blank test "${res.test.title}" created! Now pick your questions below.`);
      setShowNewTestForm(false);
      setNewTestForm(emptyNewTestForm());
      setTests((prev) => [res.test, ...prev]);
      setSelectedTestId(res.test.id);
      setTestStep("paper");
      // Default Question Bank filter to the first selected subject so relevant questions show immediately
      if (payload.subjects[0]) {
        setBankFilter({ subject: payload.subjects[0], chapter: "", topic: "", difficulty: "", q: "" });
      }
    } catch (err) {
      notify("err", err?.message || "Could not create test");
    } finally {
      setSavingTest(false);
    }
  };

  const handleDeleteTest = async (t) => {
    if (
      !window.confirm(
        `Delete "${t.title}" permanently?\n\nThis will immediately remove the test, all its access codes, mentor assignments, student attempts, reports, and mistake entries from Admin, Mentors, Students, and Database.`
      )
    ) {
      return;
    }
    try {
      await apiCbtAdminDeleteTest(adminToken, t.id);
      const remainingTests = tests.filter((x) => x.id !== t.id);
      setTests(remainingTests);
      setReports((prev) => prev.filter((r) => r.test_id !== t.id));
      if (selectedTestId === t.id) {
        setSelectedTestId("");
        setTestDetail(null);
      }
      notify("ok", `Deleted "${t.title}" from Admin, Mentors, Students & Database.`);
    } catch (err) {
      notify("err", err?.message || "Failed to delete test");
    }
  };

  const handleSaveInitialWindow = async () => {
    if (!testDetail?.test) return;
    setSavingTest(true);
    try {
      const t = testDetail.test;
      const subjectLabel = sectionsDraft.length
        ? sectionsDraft.map((s) => s.name).join(", ")
        : t.subject;
      const res = await apiCbtAdminUpdateTest(adminToken, t.id, {
        title: t.title,
        batch_plan: t.batch_plan,
        category: t.category,
        exam_mode: t.exam_mode,
        subject: subjectLabel,
        chapter: t.chapter,
        duration_minutes: t.duration_minutes,
        total_marks: t.total_marks,
        instructions: t.instructions,
        require_access_code: false,
        published_to_mentors: false,
        is_published: Boolean(t.is_published),
        approval_status: t.approval_status || "approved",
      });
      setTestDetail((prev) => ({ ...prev, test: res.test }));
      setTests((prev) => prev.map((x) => (x.id === res.test.id ? { ...x, ...res.test } : x)));
      notify("ok", "Test settings saved & synced.");
    } catch (err) {
      notify("err", err?.message || "Failed to save test settings");
    } finally {
      setSavingTest(false);
    }
  };

  const handleAssignAndUploadToStudents = async () => {
    if (!testDetail?.test?.id) return;
    setAssigningStudents(true);
    try {
      const testId = testDetail.test.id;
      const res = await apiCbtAdminAssignStudents(adminToken, testId, {
        student_ids: assignedStudentIds,
        note: assignNote.trim() || undefined,
        sync: true,
      });
      const finalIds = Array.isArray(res.assigned_student_ids) ? res.assigned_student_ids : assignedStudentIds;
      setAssignedStudentIds(finalIds);
      setTests((prev) =>
        prev.map((x) =>
          x.id === testId
            ? {
                ...x,
                is_published: finalIds.length > 0 ? true : x.is_published,
                assigned_students_count: finalIds.length,
              }
            : x
        )
      );
      setTestDetail((prev) =>
        prev?.test
          ? {
              ...prev,
              test: {
                ...prev.test,
                is_published: finalIds.length > 0 ? true : prev.test.is_published,
                assigned_students_count: finalIds.length,
              },
            }
          : prev
      );
      const skippedNotes = [];
      if (res.skippedRevoked?.length) skippedNotes.push(`Skipped revoked: ${res.skippedRevoked.join(", ")}`);
      if (res.skippedBatchMismatch?.length) skippedNotes.push(`Skipped other batch: ${res.skippedBatchMismatch.join(", ")}`);
      notify(
        "ok",
        `Uploaded "${testDetail.test.title}" to ${finalIds.length} student dashboard(s) & synced question paper to their assigned mentor(s).${skippedNotes.length ? ` (${skippedNotes.join(" · ")})` : ""}`
      );
    } catch (err) {
      notify("err", err?.message || "Failed to upload test to selected students");
    } finally {
      setAssigningStudents(false);
    }
  };

  const handleZoomImage = useCallback((url, alt) => {
    setZoomImage({ url, alt });
  }, []);

  const sectionNames = useMemo(() => sectionsDraft.map((s) => s.name), [sectionsDraft]);

  // Toggle single question in/out of active test paper (0ms instant state)
  const toggleQuestionInPaper = useCallback(
    (q) => {
      setPaperItems((prev) => {
        const exists = prev.some((p) => p.question_id === q.id);
        if (exists) {
          return prev.filter((p) => p.question_id !== q.id).map((p, i) => ({ ...p, qno: i + 1 }));
        }
        const matchingSec =
          sectionsDraft.find((s) => s.name.toLowerCase() === String(q.subject || "").toLowerCase())?.name ||
          sectionsDraft[0]?.name ||
          q.subject ||
          "Physics";
        return [
          ...prev,
          {
            question_id: q.id,
            question: q,
            sectionKey: matchingSec,
            qno: prev.length + 1,
            marks_correct: q.marks_correct,
            marks_wrong: q.marks_wrong,
            partial_marking: Boolean(q.partial_marking),
          },
        ];
      });
    },
    [sectionsDraft]
  );

  // Optional Admin quick helper: add up to N currently visible matching questions not yet in paper
  const handleAutoPickMatching = () => {
    const n = Math.max(1, Math.min(100, Number(autoPickCount) || 10));
    const candidates = questions.filter((q) => !paperQuestionIds.has(q.id)).slice(0, n);
    if (!candidates.length) {
      return notify("err", "No unselected matching questions left in the current filter.");
    }
    setPaperItems((prev) => {
      const next = [...prev];
      for (const q of candidates) {
        const matchingSec =
          sectionsDraft.find((s) => s.name.toLowerCase() === String(q.subject || "").toLowerCase())?.name ||
          sectionsDraft[0]?.name ||
          q.subject ||
          "Physics";
        next.push({
          question_id: q.id,
          question: q,
          sectionKey: matchingSec,
          qno: next.length + 1,
          marks_correct: q.marks_correct,
          marks_wrong: q.marks_wrong,
          partial_marking: Boolean(q.partial_marking),
        });
      }
      return next;
    });
    notify("ok", `Added ${candidates.length} question(s) from the current filter.`);
  };

  const movePaperItem = useCallback((idx, dir) => {
    setPaperItems((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy.map((p, i) => ({ ...p, qno: i + 1 }));
    });
  }, []);

  const jumpPaperItemToQno = useCallback((currentIdx, targetQno) => {
    setPaperItems((prev) => {
      const targetIdx = Math.max(0, Math.min(prev.length - 1, Number(targetQno) - 1));
      if (targetIdx === currentIdx) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(currentIdx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy.map((p, i) => ({ ...p, qno: i + 1 }));
    });
  }, []);

  const handleChangePaperSection = useCallback((idx, nextSec) => {
    setPaperItems((prev) => prev.map((p, i) => (i === idx ? { ...p, sectionKey: nextSec } : p)));
  }, []);

  const handleSavePaper = async () => {
    if (!testDetail?.test?.id) return;
    setSavingTest(true);
    try {
      const testId = testDetail.test.id;
      const res = await apiCbtAdminAssembleTest(adminToken, testId, {
        sections: sectionsDraft.map((s, i) => ({
          tempKey: s.tempKey || s.name,
          name: s.name,
          sort_order: i + 1,
          marks_correct: Number(s.marks_correct ?? 4),
          marks_wrong: Number(s.marks_wrong ?? -1),
          partial_marking: Boolean(s.partial_marking),
        })),
        items: paperItems.map((p, i) => ({
          question_id: p.question_id,
          sectionKey: p.sectionKey,
          qno: i + 1,
          marks_correct: p.marks_correct != null ? Number(p.marks_correct) : null,
          marks_wrong: p.marks_wrong != null ? Number(p.marks_wrong) : null,
          partial_marking: Boolean(p.partial_marking),
        })),
        recomputeTotalMarks: true,
      });
      setTestDetail((prev) =>
        prev ? { ...prev, test: { ...prev.test, total_marks: res.totalMarks, question_count: res.questionCount } } : prev
      );
      setTests((prev) =>
        prev.map((x) => (x.id === testId ? { ...x, total_marks: res.totalMarks, question_count: res.questionCount } : x))
      );
      notify("ok", `Test paper saved (${res.questionCount} questions, ${res.totalMarks} marks).`);
    } catch (err) {
      notify("err", err?.message || "Failed to assemble paper");
    } finally {
      setSavingTest(false);
    }
  };

  // ── Question Bank Editor & Supabase Diagram Uploads ──────────────────────
  const openEditQuestion = useCallback((q) => {
    const opts = [0, 1, 2, 3].map((i) => {
      const key = String.fromCharCode(65 + i);
      const found = (q.options || []).find((o) => String(o.key || "").toUpperCase() === key);
      return found
        ? { key, text: found.text || "", image_path: found.image_path || null, signed_url: found.signed_url || "" }
        : { key, text: "", image_path: null, signed_url: "" };
    });
    const mergedPromptImgs = collectPromptImages(q).map((img, i) => ({
      path: img.path || q.prompt_image_url || "",
      signed_url: img.signed_url || "",
      alt: img.alt || "Diagram",
      sort_order: i + 1,
    }));
    const mergedSolImgs = [
      ...(q.solution_image_signed_url
        ? [{ path: q.solution_image_url || "", signed_url: q.solution_image_signed_url, alt: "Solution diagram" }]
        : []),
      ...(Array.isArray(q.solution_images) ? q.solution_images : []),
    ].filter((img, idx, arr) => {
      const k = img.path || img.signed_url;
      return k && arr.findIndex((x) => (x.path || x.signed_url) === k) === idx;
    });

    setQDraft({
      id: q.id,
      bank_qno: q.bank_qno != null ? String(q.bank_qno) : "",
      subject: q.subject || "Physics",
      chapter: q.chapter || "",
      topic: q.topic || "",
      difficulty: q.difficulty || "moderate",
      question_type: q.question_type || "single",
      prompt_latex: q.prompt_latex || "",
      prompt_image_url: q.prompt_image_url || "",
      prompt_images: mergedPromptImgs,
      options: opts,
      correct_answer: q.correct_answer ?? "A",
      marks_correct: q.marks_correct ?? 4,
      marks_wrong: q.marks_wrong ?? -1,
      partial_marking: Boolean(q.partial_marking),
      ideal_time_seconds: q.ideal_time_seconds ?? 90,
      solution_latex: q.solution_latex || "",
      solution_images: mergedSolImgs,
      question_source: q.question_source || "",
      regradeSubmitted: false,
    });
    setSubTab("bank");
  }, []);

  const handleUploadDiagram = async (filesOrFile, role, optionKey = "") => {
    const files = filesOrFile instanceof FileList ? Array.from(filesOrFile) : filesOrFile ? [filesOrFile] : [];
    if (!files.length || !qDraft) return;
    setUploadingRole(`${role}:${optionKey}`);
    try {
      for (const file of files) {
        const dataUrl = await fileToCompressedDataUrl(file);
        const up = await apiCbtAdminUploadAsset(adminToken, {
          dataUrl,
          subject: qDraft.subject,
          questionId: qDraft.id || "bank",
          role,
          optionKey,
        });

        setQDraft((prev) => {
          if (!prev) return prev;
          if (role === "prompt") {
            return {
              ...prev,
              prompt_images: [
                ...prev.prompt_images,
                { path: up.storagePath, signed_url: up.signedUrl, alt: "Diagram", sort_order: prev.prompt_images.length + 1 },
              ],
            };
          }
          if (role === "solution") {
            return {
              ...prev,
              solution_images: [
                ...prev.solution_images,
                { path: up.storagePath, signed_url: up.signedUrl, alt: "Solution diagram", sort_order: prev.solution_images.length + 1 },
              ],
            };
          }
          return {
            ...prev,
            options: prev.options.map((o) =>
              o.key === optionKey ? { ...o, image_path: up.storagePath, signed_url: up.signedUrl } : o
            ),
          };
        });
      }
    } catch (err) {
      notify("err", err?.message || "Diagram upload failed");
    } finally {
      setUploadingRole("");
    }
  };

  const handlePasteImage = (e, role, optionKey = "") => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => String(it.type || "").startsWith("image/"));
    if (!imgItem) return;
    const file = imgItem.getAsFile();
    if (!file) return;
    e.preventDefault();
    handleUploadDiagram(file, role, optionKey);
  };

  const handlePickByNumbers = async (e) => {
    e?.preventDefault?.();
    if (!pickNumbersInput.trim()) return;
    setPickingNumbers(true);
    try {
      const res = await apiCbtAdminPickByNumbers(adminToken, { numbers: pickNumbersInput });
      const fetched = res.questions || [];
      if (!fetched.length) {
        return notify(
          "err",
          res.missingNumbers?.length
            ? `No active questions found for #${res.missingNumbers.join(", #")}.`
            : "No matching questions found."
        );
      }

      // Ensure matching Subject sections exist in sectionsDraft automatically
      const neededSubs = [...new Set(fetched.map((q) => String(q.subject || "").trim()).filter(Boolean))];
      setSectionsDraft((prev) => {
        const next = [...prev];
        for (const sub of neededSubs) {
          if (!next.some((s) => s.name.toLowerCase() === sub.toLowerCase())) {
            next.push({
              tempKey: sub,
              name: sub,
              sort_order: next.length + 1,
              marks_correct: 4,
              marks_wrong: -1,
              partial_marking: testDetail?.test?.exam_mode === "jee_advanced",
            });
          }
        }
        return next;
      });

      const existingSet = new Set(paperItems.map((p) => p.question_id));
      const newToAdd = fetched.filter((q) => !existingSet.has(q.id));
      const alreadyCount = fetched.length - newToAdd.length;

      if (newToAdd.length > 0) {
        setPaperItems((prev) => {
          const next = [...prev];
          for (const q of newToAdd) {
            const matchingSec =
              sectionsDraft.find((s) => s.name.toLowerCase() === String(q.subject || "").toLowerCase())?.name ||
              q.subject ||
              sectionsDraft[0]?.name ||
              "Physics";
            next.push({
              question_id: q.id,
              question: q,
              sectionKey: matchingSec,
              qno: next.length + 1,
              marks_correct: q.marks_correct,
              marks_wrong: q.marks_wrong,
              partial_marking: Boolean(q.partial_marking),
            });
          }
          return next;
        });
      }

      const addedLabels = newToAdd.map((q) => `#${q.bank_qno}`).join(", ");
      const notes = [];
      if (newToAdd.length) notes.push(`Added ${newToAdd.length} question(s): ${addedLabels} (images & options rendered)`);
      if (alreadyCount) notes.push(`${alreadyCount} already in paper`);
      if (res.missingNumbers?.length) notes.push(`Not found: #${res.missingNumbers.join(", #")}`);
      notify(newToAdd.length ? "ok" : "err", notes.join(" · "));
      if (newToAdd.length) setPickNumbersInput("");
    } catch (err) {
      notify("err", err?.message || "Failed to pick questions by number");
    } finally {
      setPickingNumbers(false);
    }
  };

  const handleSaveQuestion = async (e) => {
    e.preventDefault();
    if (!qDraft) return;
    setSavingQ(true);
    try {
      const payload = {
        bank_qno: qDraft.bank_qno !== undefined && String(qDraft.bank_qno).trim() !== "" ? Number(qDraft.bank_qno) : null,
        subject: qDraft.subject,
        chapter: qDraft.chapter,
        topic: qDraft.topic,
        difficulty: qDraft.difficulty,
        question_type: qDraft.question_type,
        prompt_latex: qDraft.prompt_latex,
        prompt_image_url: "",
        prompt_images: qDraft.prompt_images.map((img, i) => ({
          path: img.path,
          alt: img.alt || "Diagram",
          caption: img.caption || "",
          sort_order: i + 1,
        })),
        options:
          qDraft.question_type === "numerical"
            ? []
            : qDraft.options.map((o) => ({ key: o.key, text: o.text, image_path: o.image_path || null })),
        correct_answer:
          qDraft.question_type === "multi"
            ? Array.isArray(qDraft.correct_answer)
              ? qDraft.correct_answer
              : String(qDraft.correct_answer || "")
                  .split(",")
                  .map((s) => s.trim().toUpperCase())
                  .filter(Boolean)
            : qDraft.correct_answer,
        marks_correct: Number(qDraft.marks_correct ?? 4),
        marks_wrong: Number(qDraft.marks_wrong ?? -1),
        partial_marking: Boolean(qDraft.partial_marking),
        ideal_time_seconds: Math.max(15, Number(qDraft.ideal_time_seconds || 90)),
        solution_latex: qDraft.solution_latex,
        solution_image_url: "",
        solution_images: qDraft.solution_images.map((img, i) => ({
          path: img.path,
          alt: img.alt || "Solution diagram",
          sort_order: i + 1,
        })),
        question_source: qDraft.question_source,
        regradeSubmitted: Boolean(qDraft.regradeSubmitted),
      };

      if (qDraft.id) {
        const res = await apiCbtAdminUpdateQuestion(adminToken, qDraft.id, payload);
        notify(
          "ok",
          `Question #${res.question?.bank_qno || qDraft.bank_qno || ""} updated & synced live.${res.regradedCount ? ` Regraded ${res.regradedCount} submitted attempts.` : ""}`
        );
      } else {
        const res = await apiCbtAdminCreateQuestion(adminToken, payload);
        notify("ok", `Saved as Question #${res.question?.bank_qno || ""} in Question Bank with diagrams!`);
      }
      setQDraft(null);
      await reloadQuestions();
      if (selectedTestId) await loadTestDetail(selectedTestId);
    } catch (err) {
      notify("err", err?.message || "Failed to save question");
    } finally {
      setSavingQ(false);
    }
  };

  // ── Taxonomy Quick Add ───────────────────────────────────────────────────
  const handleAddChapter = async () => {
    const subObj = taxonomy.subjects.find((s) => s.name === (qDraft?.subject || bankFilter.subject || "Physics"));
    if (!subObj || !newChapName.trim()) return;
    await apiCbtAdminCreateChapter(adminToken, { subject_id: subObj.id, name: newChapName.trim() });
    setNewChapName("");
    const taxRes = await apiCbtAdminTaxonomy(adminToken);
    setTaxonomy(taxRes);
    notify("ok", "Chapter added.");
  };

  const handleAddTopic = async () => {
    const chObj = taxonomy.chapters.find((c) => c.name === (qDraft?.chapter || bankFilter.chapter));
    if (!chObj || !newTopicName.trim()) return;
    await apiCbtAdminCreateTopic(adminToken, { chapter_id: chObj.id, name: newTopicName.trim() });
    setNewTopicName("");
    const taxRes = await apiCbtAdminTaxonomy(adminToken);
    setTaxonomy(taxRes);
    notify("ok", "Topic added.");
  };

  // ── Issue Reports ────────────────────────────────────────────────────────
  const handleResolveReport = async (rep, status) => {
    try {
      const extraMins = Number(extraMinByReport[rep.id] || 0);
      const res = await apiCbtAdminResolveReport(adminToken, rep.id, {
        status,
        resolved_note: resolveNoteByReport[rep.id] || "Fixed live by Admin.",
        live_fix_applied: status === "resolved",
        grant_extra_minutes: extraMins,
      });
      notify(
        "ok",
        `Report marked ${status}.${res.extraSecondsGranted ? ` Granted +${extraMins} min to active student timer.` : ""}`
      );
      const rRes = await apiCbtAdminReports(adminToken, reportFilter);
      setReports(rRes.reports || []);
    } catch (err) {
      notify("err", err?.message || "Failed to update report");
    }
  };

  // ── Student Re-attempt Requests (3-Attempt Limit Override) ────────────────
  const handleResolveReattempt = async (reqRow, status) => {
    setResolvingReqId(reqRow.id);
    const granted = Number(grantCountByReq[reqRow.id] || 1);
    const note = String(adminNoteByReq[reqRow.id] || "").trim();
    try {
      await apiCbtAdminResolveReattemptRequest(adminToken, reqRow.id, {
        status,
        granted_attempts: status === "approved" ? granted : 0,
        admin_note: note,
      });
      const rrRes = await apiCbtAdminReattemptRequests(adminToken, "all");
      setReattemptRequests(rrRes.requests || []);
      notify(
        "ok",
        status === "approved"
          ? `Allowed +${granted} extra attempt${granted > 1 ? "s" : ""} for ${reqRow.student_name || reqRow.student_id || "student"}.`
          : `Rejected re-attempt request for ${reqRow.student_name || reqRow.student_id || "student"}.`
      );
    } catch (err) {
      notify("err", err?.message || "Failed to update re-attempt request");
    } finally {
      setResolvingReqId("");
    }
  };

  const availableChapters = useMemo(() => {
    const targetSub = qDraft?.subject || bankFilter.subject;
    const subId = taxonomy.subjects.find((s) => s.name === targetSub)?.id;
    return taxonomy.chapters.filter((c) => !subId || c.subject_id === subId);
  }, [taxonomy, qDraft?.subject, bankFilter.subject]);

  const availableTopics = useMemo(() => {
    const targetCh = qDraft?.chapter || bankFilter.chapter;
    const chId = taxonomy.chapters.find((c) => c.name === targetCh)?.id;
    return taxonomy.topics.filter((t) => !chId || t.chapter_id === chId);
  }, [taxonomy, qDraft?.chapter, bankFilter.chapter]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Top Sub-Navigation */}
      <div style={{ ...CARD, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {[
            { id: "tests", label: `Tests & Paper Builder (${tests.length})`, icon: ClipboardList },
            { id: "bank", label: `Question Bank (${questions.length})`, icon: BookOpen },
            { id: "reports", label: `Live Issue Reports (${reports.filter((r) => r.status === "open").length} Open)`, icon: AlertTriangle },
            {
              id: "reattempts",
              label: `Re-attempt Requests (${reattemptRequests.filter((r) => r.status === "pending").length} Pending)`,
              icon: ShieldCheck,
            },
          ].map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                style={{
                  ...BTN,
                  background: active ? "#1d4ed8" : "#f8fafc",
                  color: active ? "#ffffff" : "#334155",
                  borderColor: active ? "#1d4ed8" : "#cbd5e1",
                }}
              >
                <Icon size={14} /> {t.label}
              </button>
            );
          })}
        </div>

        <button type="button" style={BTN} onClick={loadAll} disabled={loading}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {banner.text && (
        <div
          style={{
            ...CARD,
            padding: "11px 15px",
            background: banner.type === "err" ? "#fef2f2" : "#f0fdf4",
            borderColor: banner.type === "err" ? "#fecaca" : "#bbf7d0",
            color: banner.type === "err" ? "#b91c1c" : "#15803d",
            fontWeight: 700,
            fontSize: 13,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner({ type: "", text: "" })} style={{ background: "none", border: "none", cursor: "pointer" }}>
            <X size={15} />
          </button>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB 1: CLEAN TESTS LIST -> BLANK CREATE -> 2-STEP PAPER BUILDER
         ══════════════════════════════════════════════════════════════════ */}
      {subTab === "tests" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* VIEW A: NO TEST OPEN -> Show clean list of tests + Create New Blank Test */}
          {!selectedTestId && (
            <>
              <div style={{ ...CARD, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 16, color: "#0f172a" }}>
                    Manage CBT Tests ({tests.length})
                  </div>
                  <div style={{ fontSize: 12.5, color: "#64748b", marginTop: 2 }}>
                    Create a fresh blank test or select an existing test below to pick subject-wise questions.
                  </div>
                </div>
                <button
                  type="button"
                  style={{ ...BTN, background: "#ff693d", color: "#fff", borderColor: "#ff693d", padding: "9px 16px", fontWeight: 700 }}
                  onClick={() => {
                    setNewTestForm(emptyNewTestForm());
                    setShowNewTestForm((v) => !v);
                  }}
                >
                  {showNewTestForm ? <X size={15} /> : <Plus size={15} />}
                  {showNewTestForm ? "Close Form" : "Create New Blank Test"}
                </button>
              </div>

              {/* Clean Blank Test Creation Form */}
              {showNewTestForm && (
                <form
                  onSubmit={handleCreateTest}
                  style={{ ...CARD, borderColor: "#93c5fd", background: "#f8fafc", display: "flex", flexDirection: "column", gap: 14 }}
                >
                  <div style={{ fontWeight: 800, fontSize: 15.5, color: "#0f172a" }}>
                    Create New Test (Starts Blank — Zero Auto-Filled Questions)
                  </div>

                  {/* Subject Picker Chips */}
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, display: "block", marginBottom: 6 }}>
                      Select Subjects Included in This Test *
                    </label>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {subjectList.map((subName) => {
                        const active = newTestForm.subjects.includes(subName);
                        return (
                          <button
                            key={subName}
                            type="button"
                            onClick={() => toggleNewFormSubject(subName)}
                            style={{
                              ...BTN,
                              borderRadius: 999,
                              padding: "7px 14px",
                              background: active ? "#1d4ed8" : "#ffffff",
                              color: active ? "#ffffff" : "#334155",
                              borderColor: active ? "#1d4ed8" : "#cbd5e1",
                            }}
                          >
                            {active ? <Check size={14} /> : <Plus size={14} />}
                            {subName}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 700 }}>Test Title *</label>
                      <input
                        required
                        style={INPUT}
                        value={newTestForm.title}
                        onChange={(e) => setNewTestForm({ ...newTestForm, title: e.target.value })}
                        placeholder="Enter test title, e.g. Physics Test - 01"
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 700 }}>Batch Plan</label>
                      <select
                        style={INPUT}
                        value={newTestForm.batch_plan}
                        onChange={(e) => setNewTestForm({ ...newTestForm, batch_plan: e.target.value })}
                      >
                        {BATCH_PLANS.map((b) => (
                          <option key={b.value} value={b.value}>{b.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 700 }}>Test Type</label>
                      <select
                        style={INPUT}
                        value={newTestForm.category}
                        onChange={(e) => {
                          const cat = e.target.value;
                          setNewTestForm((prev) => {
                            const nextMode = cat === "chapter" ? "chapter" : prev.exam_mode === "chapter" ? "jee_main" : prev.exam_mode;
                            return {
                              ...prev,
                              category: cat,
                              exam_mode: nextMode,
                              subjects: cat === "chapter" && prev.subjects.length > 1 ? [prev.subjects[0]] : prev.subjects,
                              duration_minutes: cat === "chapter" ? 60 : 180,
                              total_marks: cat === "chapter" ? 100 : 300,
                              instructions: isPresetExamInstructions(prev.instructions)
                                ? getDefaultExamInstructions(nextMode)
                                : prev.instructions,
                            };
                          });
                        }}
                      >
                        <option value="full">Full Syllabus Test (Rank Shown)</option>
                        <option value="chapter">Chapter Test (No Rank)</option>
                        <option value="weekly">Weekly Test (No Rank)</option>
                        <option value="daily">Daily Practice (No Rank)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 700 }}>Exam Pattern</label>
                      <select
                        style={INPUT}
                        value={newTestForm.exam_mode}
                        onChange={(e) => {
                          const mode = e.target.value;
                          setNewTestForm((prev) => ({
                            ...prev,
                            exam_mode: mode,
                            instructions: isPresetExamInstructions(prev.instructions)
                              ? getDefaultExamInstructions(mode)
                              : prev.instructions,
                          }));
                        }}
                      >
                        <option value="jee_main">JEE Main</option>
                        <option value="jee_advanced">JEE Advanced (Partial Marking)</option>
                        <option value="chapter">Chapter-wise</option>
                        <option value="custom">Custom Marking</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 700 }}>Duration (Minutes)</label>
                      <input
                        type="number"
                        min={1}
                        max={600}
                        style={INPUT}
                        value={newTestForm.duration_minutes}
                        onChange={(e) => setNewTestForm({ ...newTestForm, duration_minutes: Number(e.target.value) })}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 700 }}>Target Total Marks</label>
                      <input
                        type="number"
                        min={1}
                        style={INPUT}
                        value={newTestForm.total_marks}
                        onChange={(e) => setNewTestForm({ ...newTestForm, total_marks: Number(e.target.value) })}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 700 }}>Topics Covered (Optional)</label>
                      <input
                        style={INPUT}
                        value={newTestForm.chapter}
                        onChange={(e) => setNewTestForm({ ...newTestForm, chapter: e.target.value })}
                        placeholder="e.g. Kinematics, Electrostatics or Full Syllabus"
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700 }}>Pre-Exam Instructions</label>
                    <textarea
                      rows={5}
                      style={INPUT}
                      value={newTestForm.instructions}
                      onChange={(e) => setNewTestForm({ ...newTestForm, instructions: e.target.value })}
                    />
                  </div>

                  <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap", gap: 10 }}>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button type="button" style={BTN} onClick={() => setShowNewTestForm(false)}>Cancel</button>
                      <button
                        type="submit"
                        style={{ ...BTN, background: "#1d4ed8", color: "#fff", borderColor: "#1d4ed8" }}
                        disabled={savingTest}
                      >
                        {savingTest ? "Creating..." : "Create Blank Test & Pick Questions →"}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Previous Tests Clean Cards List */}
              <div style={CARD}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <div style={{ fontWeight: 800, fontSize: 15, color: "#0f172a" }}>
                      Previous Tests ({tests.length})
                    </div>
                    <span style={{ fontSize: 11.5, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe" }}>
                      Total Students Attempted: {tests.reduce((acc, row) => acc + Number(row.students_attempted_count || 0), 0)}
                    </span>
                    <button
                      type="button"
                      onClick={refreshTestCounts}
                      disabled={refreshingTests}
                      style={{ ...BTN, padding: "4px 9px", fontSize: 11.5 }}
                      title="Refresh live student attempt counts"
                    >
                      <RefreshCw size={12} className={refreshingTests ? "animate-spin" : ""} /> Refresh Counts
                    </button>
                  </div>
                  <div style={{ fontSize: 12, color: "#64748b" }}>
                    Deleting a test removes it from Admin, Mentor Dashboard, Student Dashboard &amp; Database.
                  </div>
                </div>
                {tests.length === 0 ? (
                  <div style={{ textAlign: "center", padding: 30, color: "#64748b", fontSize: 13.5 }}>
                    No CBT tests created yet. Click <strong>"+ Create New Blank Test"</strong> above to start.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {tests.map((t) => {
                      const attemptedStudents = Number(t.students_attempted_count || 0);
                      const submittedCount = Number(t.submitted_attempts_count || 0);
                      const liveCount = Number(t.in_progress_count || 0);
                      const avgScore = t.live_avg_score != null ? Number(t.live_avg_score) : (t.avg_score != null ? Number(t.avg_score) : null);
                      const topScore = t.live_top_score != null ? Number(t.live_top_score) : (t.top_score != null ? Number(t.top_score) : null);
                      const assignedCount = Number(t.assigned_students_count || 0);
                      return (
                      <div
                        key={t.id}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 12,
                          padding: "16px 18px",
                          border: "1px solid #e2e8f0",
                          borderRadius: 12,
                          background: "#ffffff",
                          boxShadow: "0 2px 6px rgba(15, 23, 42, 0.03)",
                        }}
                      >
                        {/* Row 1: Title + Badges + View Attempts Trigger */}
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0, flex: 1 }}>
                            <strong style={{ fontSize: 16, color: "#0f2447", letterSpacing: "-0.01em" }}>{t.title}</strong>
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 800,
                                padding: "3px 9px",
                                borderRadius: 999,
                                background: t.is_published ? "#dcfce7" : "#fef3c7",
                                color: t.is_published ? "#15803d" : "#92400e",
                                border: `1px solid ${t.is_published ? "#86efac" : "#fde68a"}`,
                                whiteSpace: "nowrap",
                              }}
                            >
                              {t.is_published ? "● LIVE STUDENTS" : "DRAFT"}
                            </span>
                            <span style={{ fontSize: 10.5, fontWeight: 800, padding: "3px 9px", borderRadius: 999, background: "#fff7ed", color: "#c2410c", border: "1px solid #fed7aa", whiteSpace: "nowrap" }}>
                              Assigned: {assignedCount} Student{assignedCount === 1 ? "" : "s"}
                            </span>
                            <span style={{ fontSize: 10.5, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe", whiteSpace: "nowrap", textTransform: "uppercase" }}>
                              {t.category} · {String(t.exam_mode || "jee_main").replace("_", " ")}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => openTestAttemptsModal(t)}
                            title="Click to inspect student names, scores, accuracy & attempt analytics"
                            style={{
                              padding: "7px 14px",
                              borderRadius: 10,
                              border: attemptedStudents > 0 ? "1.5px solid #93c5fd" : "1px solid #e2e8f0",
                              background: attemptedStudents > 0 ? "linear-gradient(180deg, #eff6ff 0%, #ffffff 100%)" : "#f8fafc",
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 10,
                              whiteSpace: "nowrap",
                              transition: "all 0.15s ease",
                            }}
                          >
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 800, color: attemptedStudents > 0 ? "#1d4ed8" : "#64748b" }}>
                              <UserCheck size={14} /> View Attempts &amp; Scores
                            </span>
                            <span style={{ fontSize: 12, fontWeight: 800, color: "#0f2447", background: "#ffffff", border: "1px solid #cbd5e1", padding: "2px 8px", borderRadius: 999 }}>
                              {attemptedStudents} student{attemptedStudents === 1 ? "" : "s"}
                              {submittedCount > 0 || liveCount > 0 ? ` · ${submittedCount} sub${liveCount > 0 ? `, ${liveCount} live` : ""}` : ""}
                            </span>
                          </button>
                        </div>

                        {/* Row 2: Structured Metadata Chips + Action Buttons */}
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, paddingTop: 11, borderTop: "1px dashed #e2e8f0" }}>
                          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 7, fontSize: 12, color: "#475569" }}>
                            <span style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 7, padding: "4px 9px" }}>
                              Subjects: <strong style={{ color: "#0f172a" }}>{t.subject || "Not set"}</strong>
                            </span>
                            <span style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 7, padding: "4px 9px", whiteSpace: "nowrap" }}>
                              <strong style={{ color: "#0f172a" }}>{t.question_count || 0}</strong> Qs
                            </span>
                            <span style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 7, padding: "4px 9px", whiteSpace: "nowrap" }}>
                              <strong style={{ color: "#0f172a" }}>{Number(t.total_marks || 0)}</strong> Marks
                            </span>
                            <span style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 7, padding: "4px 9px", whiteSpace: "nowrap" }}>
                              <strong style={{ color: "#0f172a" }}>{t.duration_minutes}</strong> mins
                            </span>
                            {submittedCount > 0 && topScore != null && (
                              <span style={{ fontWeight: 700, color: "#0f2447", background: "#eff6ff", border: "1px solid #bfdbfe", padding: "4px 9px", borderRadius: 7, whiteSpace: "nowrap" }}>
                                Avg: {avgScore ?? 0} · Top: {topScore}/{Number(t.total_marks || 0)}
                              </span>
                            )}
                          </div>

                          <div style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
                            <button
                              type="button"
                              style={{ ...BTN, background: "#ff693d", color: "#fff", borderColor: "#ff693d", boxShadow: "0 2px 6px rgba(255,105,61,0.22)" }}
                              onClick={() => {
                                setSelectedTestId(t.id);
                                setTestStep("assign");
                              }}
                            >
                              <Send size={13} /> Upload to Students
                            </button>
                            <button
                              type="button"
                              style={{ ...BTN, background: "#1d4ed8", color: "#fff", borderColor: "#1d4ed8" }}
                              onClick={() => {
                                setSelectedTestId(t.id);
                                setTestStep("paper");
                              }}
                            >
                              <Layers size={13} /> Paper Builder
                            </button>
                            <button
                              type="button"
                              style={BTN}
                              onClick={() => {
                                setSelectedTestId(t.id);
                                setTestStep("details");
                              }}
                            >
                              <Settings size={13} /> Settings
                            </button>
                            <button
                              type="button"
                              style={{ ...BTN, background: "#fef2f2", color: "#dc2626", borderColor: "#fecaca" }}
                              onClick={() => handleDeleteTest(t)}
                              title="Delete Test From Admin, Mentors, Students & Database"
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          </div>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}

                {/* Modal: Detailed Student Attempts, Scores, Subjects & Accuracy */}
                {attemptsModal.open && typeof document !== "undefined" && (() => {
                  const rawAttempts = attemptsModal.attempts || [];
                  const q = attemptSearch.trim().toLowerCase();
                  const filteredAttempts = rawAttempts
                    .filter((a) => {
                      if (attemptStatusFilter === "submitted" && a.status !== "submitted") return false;
                      if (attemptStatusFilter === "live" && a.status === "submitted") return false;
                      if (!q) return true;
                      return `${a.student_name || ""} ${a.student_id || ""} ${a.student_email || ""} ${a.batch_label || ""} ${(a.mentor_names || []).join(" ")}`
                        .toLowerCase()
                        .includes(q);
                    })
                    .sort((a, b) => {
                      if (attemptSort === "score_desc") return Number(b.score || 0) - Number(a.score || 0);
                      if (attemptSort === "score_asc") return Number(a.score || 0) - Number(b.score || 0);
                      if (attemptSort === "acc_desc") return Number(b.accuracy_pct || 0) - Number(a.accuracy_pct || 0);
                      return new Date(b.submitted_at || b.started_at || 0).getTime() - new Date(a.submitted_at || a.started_at || 0).getTime();
                    });

                  const sum = attemptsModal.summary || {};
                  const submittedCount = sum.submittedCount ?? rawAttempts.filter((a) => a.status === "submitted").length;
                  const liveCount = sum.liveCount ?? rawAttempts.filter((a) => a.status !== "submitted").length;
                  const maxTestMarks = Number(attemptsModal.test?.total_marks || 300);
                  const fmtDuration = (secs) => {
                    const s = Math.max(0, Math.round(Number(secs || 0)));
                    const m = Math.floor(s / 60);
                    const rem = s % 60;
                    return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
                  };
                  const showFullJeeRank =
                    attemptsModal.test?.category === "full" &&
                    (attemptsModal.test?.exam_mode === "jee_main" || attemptsModal.test?.exam_mode === "jee_advanced");

                  return createPortal(
                  <div
                    onClick={() => setAttemptsModal({ open: false, loading: false, test: null, attempts: [], summary: null, regrading: false })}
                    style={{
                      position: "fixed",
                      inset: 0,
                      width: "100vw",
                      height: "100vh",
                      background: "rgba(15, 23, 42, 0.58)",
                      backdropFilter: "blur(2px)",
                      zIndex: 9998,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "20px 16px",
                      boxSizing: "border-box",
                    }}
                  >
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        width: "min(1060px, 100%)",
                        maxHeight: "calc(100vh - 40px)",
                        background: "#ffffff",
                        borderRadius: 16,
                        border: "1px solid #e2e8f0",
                        boxShadow: "0 24px 60px rgba(15, 23, 42, 0.28)",
                        display: "flex",
                        flexDirection: "column",
                        overflow: "hidden",
                      }}
                    >
                      {/* Header */}
                      <div style={{ flexShrink: 0, padding: "15px 20px", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, background: "#f8fafc" }}>
                        <div>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <strong style={{ fontSize: 16, color: "#0f2447" }}>
                              Student Attempts &amp; Scoreboard — {attemptsModal.test?.title || "CBT Test"}
                            </strong>
                            <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "#eff6ff", color: "#1d4ed8", textTransform: "uppercase" }}>
                              {String(attemptsModal.test?.exam_mode || "jee_main").replace("_", " ")} · Max {maxTestMarks} Marks
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: "#64748b", marginTop: 3 }}>
                            Showing live &amp; submitted student details, subject scores, accuracy, and timing ({rawAttempts.length} attempt{rawAttempts.length === 1 ? "" : "s"})
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                          <button
                            type="button"
                            onClick={handleRegradeInsideModal}
                            disabled={attemptsModal.regrading || attemptsModal.loading || submittedCount === 0}
                            style={{ ...BTN, padding: "6px 11px", fontSize: 12, background: "#eff6ff", color: "#1d4ed8", borderColor: "#bfdbfe" }}
                            title="Re-evaluate all submitted scores and percentiles from answer sheets"
                          >
                            <RefreshCw size={13} className={attemptsModal.regrading ? "animate-spin" : ""} />
                            {attemptsModal.regrading ? "Regrading..." : "Sync Scores"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setAttemptsModal({ open: false, loading: false, test: null, attempts: [], summary: null, regrading: false })}
                            style={{ ...BTN, padding: "6px 10px" }}
                          >
                            <X size={14} /> Close
                          </button>
                        </div>
                      </div>

                      <div style={{ flex: "1 1 auto", minHeight: 0, padding: "16px 20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 14 }}>
                        {attemptsModal.loading ? (
                          <div style={{ textAlign: "center", padding: 36, color: "#64748b", fontSize: 13 }}>
                            <Loader2 size={22} className="animate-spin" style={{ margin: "0 auto 8px" }} /> Loading student scores &amp; details...
                          </div>
                        ) : rawAttempts.length === 0 ? (
                          <div style={{ textAlign: "center", padding: 36, color: "#64748b", fontSize: 13, border: "1px dashed #cbd5e1", borderRadius: 10 }}>
                            No students have attempted this test yet.
                          </div>
                        ) : (
                          <>
                            {/* Summary KPI Strip */}
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
                              <div style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #e2e8f0", background: "#f8fafc" }}>
                                <div style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Unique Students</div>
                                <div style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>{sum.uniqueStudents ?? rawAttempts.length}</div>
                                <div style={{ fontSize: 11, color: "#64748b" }}>{rawAttempts.length} total attempt{rawAttempts.length === 1 ? "" : "s"}</div>
                              </div>
                              <div style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #bbf7d0", background: "#f0fdf4" }}>
                                <div style={{ fontSize: 10.5, fontWeight: 700, color: "#15803d", textTransform: "uppercase" }}>Submitted / Live</div>
                                <div style={{ fontSize: 18, fontWeight: 800, color: "#166534", marginTop: 2 }}>{submittedCount} <span style={{ fontSize: 12, fontWeight: 600 }}>/ {liveCount} live</span></div>
                                <div style={{ fontSize: 11, color: "#15803d" }}>Evaluated reports</div>
                              </div>
                              <div style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #bfdbfe", background: "#eff6ff" }}>
                                <div style={{ fontSize: 10.5, fontWeight: 700, color: "#1d4ed8", textTransform: "uppercase" }}>Average Score</div>
                                <div style={{ fontSize: 18, fontWeight: 800, color: "#0f2447", marginTop: 2 }}>
                                  {sum.avgScore != null ? `${sum.avgScore.toFixed(1)}` : "-"} <span style={{ fontSize: 12, fontWeight: 600, color: "#64748b" }}>/ {maxTestMarks}</span>
                                </div>
                                <div style={{ fontSize: 11, color: "#1d4ed8" }}>Across submitted</div>
                              </div>
                              <div style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #fed7aa", background: "#fff7ed" }}>
                                <div style={{ fontSize: 10.5, fontWeight: 700, color: "#c2410c", textTransform: "uppercase" }}>Highest Score</div>
                                <div style={{ fontSize: 18, fontWeight: 800, color: "#9a3412", marginTop: 2 }}>
                                  {sum.topScore != null ? `${sum.topScore.toFixed(1)}` : "-"} <span style={{ fontSize: 12, fontWeight: 600, color: "#c2410c" }}>/ {maxTestMarks}</span>
                                </div>
                                <div style={{ fontSize: 11, color: "#c2410c" }}>Top performer</div>
                              </div>
                              <div style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #e2e8f0", background: "#f8fafc" }}>
                                <div style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Avg Accuracy</div>
                                <div style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>
                                  {sum.avgAccuracy != null ? `${sum.avgAccuracy.toFixed(1)}%` : "-"}
                                </div>
                                <div style={{ fontSize: 11, color: "#64748b" }}>Attempted Qs</div>
                              </div>
                            </div>

                            {/* Search, Filter & Sort Controls */}
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                              <input
                                style={{ ...INPUT, flex: 1, minWidth: 220 }}
                                placeholder="Search by student name, CP ID, email, batch, or mentor..."
                                value={attemptSearch}
                                onChange={(e) => setAttemptSearch(e.target.value)}
                              />
                              <select
                                style={{ ...INPUT, width: "auto", minWidth: 145 }}
                                value={attemptStatusFilter}
                                onChange={(e) => setAttemptStatusFilter(e.target.value)}
                              >
                                <option value="all">All Status ({rawAttempts.length})</option>
                                <option value="submitted">Submitted ({submittedCount})</option>
                                <option value="live">Live In-Progress ({liveCount})</option>
                              </select>
                              <select
                                style={{ ...INPUT, width: "auto", minWidth: 165 }}
                                value={attemptSort}
                                onChange={(e) => setAttemptSort(e.target.value)}
                              >
                                <option value="latest">Sort: Latest First</option>
                                <option value="score_desc">Sort: Highest Score</option>
                                <option value="score_asc">Sort: Lowest Score</option>
                                <option value="acc_desc">Sort: Highest Accuracy</option>
                              </select>
                            </div>

                            {/* Rich Attempts Table */}
                            <div style={{ overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: 10 }}>
                              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                                <thead>
                                  <tr style={{ background: "#f8fafc", textAlign: "left", borderBottom: "1px solid #e2e8f0" }}>
                                    <th style={{ padding: "10px 12px", fontWeight: 700, color: "#475569" }}>Student</th>
                                    <th style={{ padding: "10px 12px", fontWeight: 700, color: "#475569" }}>CP ID &amp; Batch</th>
                                    <th style={{ padding: "10px 12px", fontWeight: 700, color: "#475569" }}>Status &amp; Time</th>
                                    <th style={{ padding: "10px 12px", fontWeight: 700, color: "#475569" }}>Score &amp; Subjects</th>
                                    <th style={{ padding: "10px 12px", fontWeight: 700, color: "#475569" }}>C / W / S</th>
                                    <th style={{ padding: "10px 12px", fontWeight: 700, color: "#475569" }}>Accuracy &amp; Rank</th>
                                    <th style={{ padding: "10px 12px", fontWeight: 700, color: "#475569" }}>Duration</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {filteredAttempts.map((a) => {
                                    const subRows = Array.isArray(a.subject_breakdown) ? a.subject_breakdown : [];
                                    const isSub = a.status === "submitted";
                                    const stamp = a.submitted_at || a.started_at;
                                    const scoreVal = Number(a.score ?? 0);
                                    const maxVal = Number(a.max_marks || maxTestMarks);
                                    const accVal = Number(a.accuracy_pct ?? 0);
                                    return (
                                      <tr key={a.id} style={{ borderTop: "1px solid #f1f5f9", background: "#ffffff" }}>
                                        <td style={{ padding: "10px 12px", verticalAlign: "top" }}>
                                          <div style={{ fontWeight: 700, color: "#0f172a", fontSize: 13 }}>{a.student_name || "Student"}</div>
                                          {a.student_email && <div style={{ fontSize: 11, color: "#64748b", marginTop: 1 }}>{a.student_email}</div>}
                                          {a.mentor_names?.length > 0 && (
                                            <div style={{ fontSize: 10.5, color: "#c2410c", fontWeight: 600, marginTop: 2 }}>
                                              Mentor: {a.mentor_names.join(", ")}
                                            </div>
                                          )}
                                        </td>

                                        <td style={{ padding: "10px 12px", verticalAlign: "top" }}>
                                          <div style={{ fontFamily: "monospace", fontSize: 11.5, fontWeight: 700, color: "#0f2447", background: "#f1f5f9", display: "inline-block", padding: "2px 6px", borderRadius: 5 }}>
                                            {a.student_id || "-"}
                                          </div>
                                          {a.batch_label && (
                                            <div style={{ fontSize: 11, color: "#475569", marginTop: 3 }}>{a.batch_label}</div>
                                          )}
                                        </td>

                                        <td style={{ padding: "10px 12px", verticalAlign: "top" }}>
                                          <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                                            <span style={{ fontSize: 11, fontWeight: 700, color: "#475569" }}>#{a.attempt_number || 1}</span>
                                            <span style={{
                                              fontSize: 10.5,
                                              fontWeight: 700,
                                              padding: "2px 8px",
                                              borderRadius: 999,
                                              background: isSub ? "#dcfce7" : "#fef3c7",
                                              color: isSub ? "#15803d" : "#b45309",
                                            }}>
                                              {isSub ? "Submitted" : "Live"}
                                            </span>
                                          </div>
                                          {stamp && (
                                            <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 3, whiteSpace: "nowrap" }}>
                                              {new Date(stamp).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                                            </div>
                                          )}
                                        </td>

                                        <td style={{ padding: "10px 12px", verticalAlign: "top" }}>
                                          {isSub ? (
                                            <>
                                              <div style={{ fontWeight: 800, fontSize: 13.5, color: "#0f2447", whiteSpace: "nowrap" }}>
                                                {scoreVal.toFixed(2)} <span style={{ fontSize: 11.5, fontWeight: 600, color: "#64748b" }}>/ {maxVal.toFixed(0)}</span>
                                              </div>
                                              {subRows.length > 0 && (
                                                <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                                                  {subRows.map((sr) => (
                                                    <span key={sr.subject} style={{ fontSize: 10, fontWeight: 700, color: "#334155", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 4, padding: "1px 5px", whiteSpace: "nowrap" }}>
                                                      {String(sr.subject || "").slice(0, 4)}: {Number(sr.marks_obtained ?? sr.score ?? 0)}
                                                    </span>
                                                  ))}
                                                </div>
                                              )}
                                            </>
                                          ) : (
                                            <span style={{ color: "#94a3b8" }}>In Progress</span>
                                          )}
                                        </td>

                                        <td style={{ padding: "10px 12px", verticalAlign: "top", whiteSpace: "nowrap" }}>
                                          {isSub ? (
                                            <div style={{ display: "flex", gap: 5, fontSize: 11.5, fontWeight: 700 }}>
                                              <span style={{ color: "#15803d", background: "#f0fdf4", padding: "2px 6px", borderRadius: 5 }}>✓ {a.correct_count}</span>
                                              <span style={{ color: "#dc2626", background: "#fef2f2", padding: "2px 6px", borderRadius: 5 }}>✗ {a.wrong_count}</span>
                                              <span style={{ color: "#64748b", background: "#f1f5f9", padding: "2px 6px", borderRadius: 5 }}>— {a.skipped_count}</span>
                                            </div>
                                          ) : "-"}
                                        </td>

                                        <td style={{ padding: "10px 12px", verticalAlign: "top" }}>
                                          {isSub ? (
                                            <div>
                                              <div style={{ fontWeight: 700, color: accVal >= 75 ? "#15803d" : accVal >= 45 ? "#1d4ed8" : "#dc2626" }}>
                                                {accVal.toFixed(1)}%
                                              </div>
                                              {showFullJeeRank && a.percentile != null && (
                                                <div style={{ fontSize: 10.5, fontWeight: 700, color: "#475569", marginTop: 2, whiteSpace: "nowrap" }}>
                                                  {Number(a.percentile).toFixed(2)}%ile
                                                  {a.predicted_rank?.estimatedAir ? ` · ~${Number(a.predicted_rank.estimatedAir).toLocaleString("en-IN")}` : ""}
                                                </div>
                                              )}
                                            </div>
                                          ) : "-"}
                                        </td>

                                        <td style={{ padding: "10px 12px", verticalAlign: "top", fontWeight: 600, color: "#475569", whiteSpace: "nowrap" }}>
                                          {fmtDuration(a.time_spent_seconds)}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>,
                  document.body
                  );
                })()}
              </div>
            </>
          )}

          {/* VIEW B: INSIDE A SELECTED TEST (Clean 2-Step Tabs) */}
          {selectedTestId && testDetail?.test && (
            <>
              {/* Active Test Bar */}
              <div style={{ ...CARD, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    style={BTN}
                    onClick={() => {
                      setSelectedTestId("");
                      setTestDetail(null);
                    }}
                  >
                    <ArrowLeft size={14} /> All Tests
                  </button>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 16, color: "#0f172a" }}>
                      {testDetail.test.title}
                    </div>
                    <div style={{ fontSize: 12, color: "#475569" }}>
                      {paperItems.length} Qs selected · {paperTotalMarks} Marks · {testDetail.test.duration_minutes} mins · Subjects: <strong>{sectionsDraft.map((s) => s.name).join(", ") || testDetail.test.subject}</strong>
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => setTestStep("details")}
                    style={{
                      ...BTN,
                      background: testStep === "details" ? "#0f2447" : "#f8fafc",
                      color: testStep === "details" ? "#ffffff" : "#334155",
                      borderColor: testStep === "details" ? "#0f2447" : "#cbd5e1",
                    }}
                  >
                    <SlidersHorizontal size={14} /> 1. Settings &amp; Subjects
                  </button>
                  <button
                    type="button"
                    onClick={() => setTestStep("paper")}
                    style={{
                      ...BTN,
                      background: testStep === "paper" ? "#0f2447" : "#f8fafc",
                      color: testStep === "paper" ? "#ffffff" : "#334155",
                      borderColor: testStep === "paper" ? "#0f2447" : "#cbd5e1",
                    }}
                  >
                    <Layers size={14} /> 2. Pick &amp; Order Questions ({paperItems.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTestStep("assign")}
                    style={{
                      ...BTN,
                      background: testStep === "assign" ? "#ff693d" : "#fff7ed",
                      color: testStep === "assign" ? "#ffffff" : "#c2410c",
                      borderColor: testStep === "assign" ? "#ff693d" : "#fed7aa",
                    }}
                  >
                    <Users size={14} /> 3. Select Students &amp; Upload ({assignedStudentIds.length})
                  </button>
                  <button
                    type="button"
                    style={{ ...BTN, background: "#fef2f2", color: "#dc2626", borderColor: "#fecaca" }}
                    onClick={() => handleDeleteTest(testDetail.test)}
                  >
                    <Trash2 size={14} /> Delete Test
                  </button>
                </div>
              </div>

              {/* STEP 1: TEST SETTINGS, SUBJECTS & MARKING */}
              {testStep === "details" && (
                <div style={{ ...CARD, display: "flex", flexDirection: "column", gap: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <div style={{ fontWeight: 800, fontSize: 15 }}>Initial Window &amp; Subject Sections</div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        style={BTN}
                        onClick={() =>
                          apiCbtAdminRegradeTest(adminToken, testDetail.test.id).then((r) =>
                            notify("ok", `Regraded ${r.regradedCount} submitted attempts.`)
                          )
                        }
                      >
                        Re-evaluate Submitted Attempts
                      </button>
                      <button
                        type="button"
                        style={{ ...BTN, background: "#15803d", color: "#fff", borderColor: "#15803d" }}
                        onClick={handleSaveInitialWindow}
                        disabled={savingTest}
                      >
                        Save Test Settings
                      </button>
                    </div>
                  </div>

                  {/* Selectable Subject Chips */}
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, display: "block", marginBottom: 6 }}>
                      Subjects in This Test (Click to Add/Remove Section)
                    </label>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {subjectList.map((subName) => {
                        const active = sectionsDraft.some((s) => s.name.toLowerCase() === subName.toLowerCase());
                        return (
                          <button
                            key={subName}
                            type="button"
                            onClick={() => toggleActiveTestSubject(subName)}
                            style={{
                              ...BTN,
                              borderRadius: 999,
                              padding: "6px 14px",
                              background: active ? "#1d4ed8" : "#ffffff",
                              color: active ? "#ffffff" : "#334155",
                              borderColor: active ? "#1d4ed8" : "#cbd5e1",
                            }}
                          >
                            {active ? <Check size={14} /> : <Plus size={14} />}
                            {subName}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
                    <div>
                      <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Test Title</label>
                      <input
                        style={INPUT}
                        value={testDetail.test.title}
                        onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, title: e.target.value } }))}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Batch Plan</label>
                      <select
                        style={INPUT}
                        value={testDetail.test.batch_plan}
                        onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, batch_plan: e.target.value } }))}
                      >
                        {BATCH_PLANS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Category</label>
                      <select
                        style={INPUT}
                        value={testDetail.test.category}
                        onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, category: e.target.value } }))}
                      >
                        <option value="full">Full Syllabus (Rank Shown)</option>
                        <option value="chapter">Chapter Test (No Rank)</option>
                        <option value="weekly">Weekly Test (No Rank)</option>
                        <option value="daily">Daily Practice (No Rank)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Exam Mode</label>
                      <select
                        style={INPUT}
                        value={testDetail.test.exam_mode}
                        onChange={(e) => {
                          const mode = e.target.value;
                          setTestDetail((p) => ({
                            ...p,
                            test: {
                              ...p.test,
                              exam_mode: mode,
                              instructions: isPresetExamInstructions(p.test.instructions)
                                ? getDefaultExamInstructions(mode)
                                : p.test.instructions,
                            },
                          }));
                        }}
                      >
                        <option value="jee_main">JEE Main</option>
                        <option value="jee_advanced">JEE Advanced</option>
                        <option value="chapter">Chapter-wise</option>
                        <option value="custom">Custom Marking</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Duration (Minutes)</label>
                      <input
                        type="number"
                        style={INPUT}
                        value={testDetail.test.duration_minutes}
                        onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, duration_minutes: Number(e.target.value) } }))}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Total Marks</label>
                      <input
                        type="number"
                        style={INPUT}
                        value={testDetail.test.total_marks}
                        onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, total_marks: Number(e.target.value) } }))}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Topics Label</label>
                      <input
                        style={INPUT}
                        value={testDetail.test.chapter || ""}
                        onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, chapter: e.target.value } }))}
                      />
                    </div>
                  </div>

                  {/* Section Marking Cards */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                    {sectionsDraft.map((sec, idx) => (
                      <div key={sec.tempKey || idx} style={{ padding: 10, border: "1px solid #e2e8f0", borderRadius: 8, background: "#f8fafc", fontSize: 12 }}>
                        <input
                          style={{ ...INPUT, fontWeight: 700, marginBottom: 6 }}
                          value={sec.name}
                          onChange={(e) =>
                            setSectionsDraft((prev) =>
                              prev.map((s, i) => (i === idx ? { ...s, name: e.target.value, tempKey: e.target.value } : s))
                            )
                          }
                        />
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <span>+</span>
                          <input
                            type="number"
                            style={{ ...INPUT, width: 58, padding: "4px 6px" }}
                            value={sec.marks_correct}
                            onChange={(e) =>
                              setSectionsDraft((prev) =>
                                prev.map((s, i) => (i === idx ? { ...s, marks_correct: Number(e.target.value) } : s))
                              )
                            }
                          />
                          <span>/</span>
                          <input
                            type="number"
                            style={{ ...INPUT, width: 58, padding: "4px 6px" }}
                            value={sec.marks_wrong}
                            onChange={(e) =>
                              setSectionsDraft((prev) =>
                                prev.map((s, i) => (i === idx ? { ...s, marks_wrong: Number(e.target.value) } : s))
                              )
                            }
                          />
                          <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <input
                              type="checkbox"
                              checked={sec.partial_marking}
                              onChange={(e) =>
                                setSectionsDraft((prev) =>
                                  prev.map((s, i) => (i === idx ? { ...s, partial_marking: e.target.checked } : s))
                                )
                              }
                            />
                            Partial
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                      <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Pre-Exam Instructions</label>
                      <button
                        type="button"
                        onClick={() =>
                          setTestDetail((p) => ({
                            ...p,
                            test: { ...p.test, instructions: getDefaultExamInstructions(p.test.exam_mode) },
                          }))
                        }
                        style={{ background: "none", border: "none", padding: 0, fontSize: 11.5, fontWeight: 700, color: "#1d4ed8", cursor: "pointer" }}
                      >
                        Reset to {testDetail.test.exam_mode === "jee_advanced" ? "JEE Advanced" : "JEE Main"} Default
                      </button>
                    </div>
                    <textarea
                      rows={6}
                      style={INPUT}
                      value={testDetail.test.instructions || ""}
                      onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, instructions: e.target.value } }))}
                    />
                  </div>

                  <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: 13, fontWeight: 600, padding: "10px 12px", borderRadius: 8, background: "#f8fafc", border: "1px solid #e2e8f0", alignItems: "center" }}>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={Boolean(testDetail.test.is_published)}
                        onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, is_published: e.target.checked } }))}
                      />
                      Publish to Assigned Students
                    </label>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 6, marginLeft: "auto" }}>
                      <span style={{ fontSize: 12, color: "#475569" }}>Test Approval:</span>
                      <select
                        style={{ ...INPUT, width: "auto", padding: "5px 10px", fontSize: 12, fontWeight: 700 }}
                        value={testDetail.test.approval_status || "approved"}
                        onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, approval_status: e.target.value } }))}
                      >
                        <option value="approved">Approved</option>
                        <option value="pending_approval">Pending Approval</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 2: SIDE-BY-SIDE QUESTION PICKER & ASSEMBLED PAPER */}
              {testStep === "paper" && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16, alignItems: "start" }}>
                  {/* Left: Question Bank Picker (Filter by Subject -> Chapter -> Topic) */}
                  <div style={{ ...CARD, display: "flex", flexDirection: "column", gap: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                      <div style={{ fontWeight: 800, fontSize: 14.5 }}>
                        1. Pick Questions From Bank ({questions.length})
                      </div>
                      <button
                        type="button"
                        style={{ ...BTN, padding: "5px 10px", fontSize: 12, background: "#0f172a", color: "#fff", borderColor: "#0f172a" }}
                        onClick={() => {
                          setQDraft(emptyQuestionDraft(bankFilter.subject || "Physics", nextBankQno));
                          setSubTab("bank");
                        }}
                      >
                        <Plus size={13} /> Upload New Question
                      </button>
                    </div>

                    {/* Direct Pick by Question Numbers */}
                    <form
                      onSubmit={handlePickByNumbers}
                      style={{
                        display: "flex",
                        gap: 8,
                        flexWrap: "wrap",
                        alignItems: "center",
                        padding: "9px 10px",
                        borderRadius: 8,
                        background: "#eff6ff",
                        border: "1px solid #bfdbfe",
                      }}
                    >
                      <span style={{ fontSize: 12, fontWeight: 800, color: "#1e3a8a", whiteSpace: "nowrap" }}>
                        Pick by Question #:
                      </span>
                      <input
                        style={{ ...INPUT, flex: 1, minWidth: 150, padding: "6px 9px", fontSize: 12.5, background: "#fff" }}
                        placeholder="e.g. 1, 4, 7-12, 18"
                        value={pickNumbersInput}
                        onChange={(e) => setPickNumbersInput(e.target.value)}
                      />
                      <button
                        type="submit"
                        disabled={pickingNumbers || !pickNumbersInput.trim()}
                        style={{
                          ...BTN,
                          padding: "6px 12px",
                          fontSize: 12,
                          background: "#1d4ed8",
                          color: "#ffffff",
                          borderColor: "#1d4ed8",
                        }}
                      >
                        {pickingNumbers ? "Picking..." : "Add Q#(s)"}
                      </button>
                    </form>

                    {/* Subject Quick Tabs */}
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {["", ...subjectList].map((sub) => {
                        const active = bankFilter.subject === sub;
                        return (
                          <button
                            key={sub || "ALL"}
                            type="button"
                            onClick={() => setBankFilter({ ...bankFilter, subject: sub, chapter: "", topic: "" })}
                            style={{
                              ...BTN,
                              padding: "5px 11px",
                              borderRadius: 999,
                              fontSize: 12,
                              background: active ? "#1d4ed8" : "#f8fafc",
                              color: active ? "#ffffff" : "#334155",
                              borderColor: active ? "#1d4ed8" : "#cbd5e1",
                            }}
                          >
                            {sub || "All Subjects"}
                          </button>
                        );
                      })}
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <select
                        style={INPUT}
                        value={bankFilter.chapter}
                        onChange={(e) => setBankFilter({ ...bankFilter, chapter: e.target.value, topic: "" })}
                      >
                        <option value="">All Chapters</option>
                        {availableChapters.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                      </select>
                      <select
                        style={INPUT}
                        value={bankFilter.topic}
                        onChange={(e) => setBankFilter({ ...bankFilter, topic: e.target.value })}
                      >
                        <option value="">All Topics</option>
                        {availableTopics.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
                      </select>
                    </div>

                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      <input
                        style={{ ...INPUT, flex: 1, minWidth: 150 }}
                        placeholder="Search #QNo (e.g. 12), prompt, chapter..."
                        value={bankFilter.q}
                        onChange={(e) => setBankFilter({ ...bankFilter, q: e.target.value })}
                      />
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={autoPickCount}
                          onChange={(e) => setAutoPickCount(Number(e.target.value))}
                          style={{ ...INPUT, width: 54, padding: "6px 6px", textAlign: "center" }}
                          title="How many matching questions to add"
                        />
                        <button
                          type="button"
                          style={{ ...BTN, padding: "6px 10px", fontSize: 12, background: "#eff6ff", color: "#1d4ed8", borderColor: "#bfdbfe" }}
                          onClick={handleAutoPickMatching}
                        >
                          Add Next {autoPickCount}
                        </button>
                      </div>
                    </div>

                    {/* Clickable Question Number Quick Palette */}
                    {questions.length > 0 && (
                      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", maxHeight: 84, overflowY: "auto", padding: "6px 8px", borderRadius: 7, background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                        {questions.map((q) => {
                          const added = paperQuestionIds.has(q.id);
                          const hasImg = hasAnyQuestionMedia(q);
                          return (
                            <button
                              key={`chip-${q.id}`}
                              type="button"
                              onClick={() => toggleQuestionInPaper(q)}
                              title={`Q#${q.bank_qno || "?"} · ${q.subject} · ${q.chapter || "General"} (Click to ${added ? "remove" : "add"})`}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 3,
                                padding: "3px 8px",
                                borderRadius: 999,
                                fontSize: 11.5,
                                fontWeight: 700,
                                cursor: "pointer",
                                border: `1px solid ${added ? "#15803d" : "#cbd5e1"}`,
                                background: added ? "#15803d" : "#ffffff",
                                color: added ? "#ffffff" : "#0f172a",
                              }}
                            >
                              #{q.bank_qno || "?"}
                              {hasImg ? <ImageIcon size={10} /> : null}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 500, overflowY: "auto" }}>
                      {loadingBank ? (
                        <div style={{ padding: 24, textAlign: "center", color: "#64748b", fontSize: 13 }}>
                          Loading matching questions...
                        </div>
                      ) : questions.length === 0 ? (
                        <div style={{ padding: 24, textAlign: "center", color: "#64748b", fontSize: 13, border: "1px dashed #cbd5e1", borderRadius: 8 }}>
                          No questions found for this subject/chapter filter.
                        </div>
                      ) : (
                        questions.map((q) => (
                          <BankPickerCard
                            key={q.id}
                            q={q}
                            added={paperQuestionIds.has(q.id)}
                            onEdit={openEditQuestion}
                            onToggle={toggleQuestionInPaper}
                            onZoom={handleZoomImage}
                          />
                        ))
                      )}
                    </div>
                  </div>

                  {/* Right: Selected Paper & Question Number Ordering */}
                  <div style={{ ...CARD, display: "flex", flexDirection: "column", gap: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 14.5 }}>
                          2. Selected Paper ({paperItems.length} Qs · {paperTotalMarks} Marks)
                        </div>
                        <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                          {Object.entries(paperSubjectCounts).map(([s, c]) => `${s}: ${c}`).join(" · ") || "Pick questions from the left"}
                        </div>
                      </div>
                      <button
                        type="button"
                        style={{ ...BTN, background: "#15803d", color: "#fff", borderColor: "#15803d", fontWeight: 700 }}
                        onClick={handleSavePaper}
                        disabled={savingTest}
                      >
                        {savingTest ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                        Save Test Paper
                      </button>
                    </div>

                    {paperItems.length === 0 ? (
                      <div style={{ padding: 28, border: "1px dashed #cbd5e1", borderRadius: 8, textAlign: "center", color: "#64748b", fontSize: 13 }}>
                        Your paper is blank. Pick questions from the left panel using <strong>+ Add</strong> or <strong>Add Next {autoPickCount}</strong>.
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 500, overflowY: "auto" }}>
                        {paperItems.map((item, idx) => (
                          <PaperItemCard
                            key={item.question_id}
                            item={item}
                            idx={idx}
                            totalCount={paperItems.length}
                            sectionNames={sectionNames}
                            onJumpQno={jumpPaperItemToQno}
                            onChangeSection={handleChangePaperSection}
                            onMove={movePaperItem}
                            onRemove={toggleQuestionInPaper}
                            onZoom={handleZoomImage}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 3: DIRECT ADMIN STUDENT SELECTION & TEST UPLOAD (NO CODES) */}
              {testStep === "assign" && (() => {
                const testBatchRaw = String(testDetail.test.batch_plan || "").toLowerCase();
                const testCanon = testBatchRaw.replace(/-(6m|intl|call)$/, "");
                const isBatchMatch = (stPlan) => {
                  if (!testCanon || testCanon === "all") return true;
                  return String(stPlan || "").toLowerCase().replace(/-(6m|intl|call)$/, "") === testCanon;
                };
                const q = assignStudentSearch.trim().toLowerCase();
                const filteredStudents = eligibleStudents.filter((st) => {
                  if (!q) return true;
                  return `${st.name} ${st.studentId} ${st.email} ${st.batchLabel || st.plan || ""} ${(st.mentorNames || []).join(" ")}`
                    .toLowerCase()
                    .includes(q);
                });
                const matchingActiveIds = eligibleStudents
                  .filter((st) => st.accessStatus !== "revoked" && isBatchMatch(st.plan))
                  .map((st) => st.studentId);
                const allActiveIds = eligibleStudents
                  .filter((st) => st.accessStatus !== "revoked")
                  .map((st) => st.studentId);

                return (
                  <div style={{ ...CARD, display: "flex", flexDirection: "column", gap: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 15.5, color: "#0f172a", display: "flex", alignItems: "center", gap: 8 }}>
                          <Send size={16} color="#ff693d" /> Upload &amp; Assign Test Directly to Students
                        </div>
                        <div style={{ fontSize: 12.5, color: "#64748b", marginTop: 3 }}>
                          Select the students who should attend <strong>{testDetail.test.title}</strong>. No access code is required; once uploaded, assigned students see it immediately and their assigned mentors receive the Question Paper PDF automatically.
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {matchingActiveIds.length > 0 && (
                          <button
                            type="button"
                            style={{ ...BTN, padding: "5px 10px", fontSize: 12, background: "#eff6ff", color: "#1d4ed8", borderColor: "#bfdbfe" }}
                            onClick={() => setAssignedStudentIds(matchingActiveIds)}
                          >
                            Select Test Batch ({matchingActiveIds.length})
                          </button>
                        )}
                        <button
                          type="button"
                          style={{ ...BTN, padding: "5px 10px", fontSize: 12 }}
                          onClick={() => setAssignedStudentIds(allActiveIds)}
                        >
                          Select All Active ({allActiveIds.length})
                        </button>
                        <button
                          type="button"
                          style={{ ...BTN, padding: "5px 10px", fontSize: 12 }}
                          onClick={() => setAssignedStudentIds([])}
                        >
                          Clear ({assignedStudentIds.length})
                        </button>
                      </div>
                    </div>

                    {paperItems.length === 0 && (
                      <div style={{ padding: "10px 14px", borderRadius: 8, background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", fontSize: 12.5, fontWeight: 600 }}>
                        This test has 0 questions yet. Switch to <strong>2. Pick &amp; Order Questions</strong> and save the paper before uploading to students.
                      </div>
                    )}

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                      <input
                        style={INPUT}
                        placeholder="Search student by name, CP ID, email, batch, or mentor..."
                        value={assignStudentSearch}
                        onChange={(e) => setAssignStudentSearch(e.target.value)}
                      />
                      <input
                        style={INPUT}
                        placeholder="Optional note/instructions for students..."
                        value={assignNote}
                        onChange={(e) => setAssignNote(e.target.value)}
                      />
                    </div>

                    {filteredStudents.length === 0 ? (
                      <div style={{ padding: 24, textAlign: "center", color: "#64748b", fontSize: 13, border: "1px dashed #cbd5e1", borderRadius: 8 }}>
                        No enrolled students match your filter.
                      </div>
                    ) : (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 8, maxHeight: 420, overflowY: "auto", padding: 2 }}>
                        {filteredStudents.map((st) => {
                          const isRevoked = st.accessStatus === "revoked";
                          const batchOk = isBatchMatch(st.plan);
                          const checked = assignedStudentIds.includes(st.studentId);
                          const disabled = isRevoked || !batchOk;
                          return (
                            <label
                              key={st.studentId}
                              title={
                                isRevoked
                                  ? "Revoked student cannot be assigned"
                                  : !batchOk
                                    ? `Different batch (${st.batchLabel || st.plan}) from test batch (${testDetail.test.batch_plan})`
                                    : `Assign ${st.name}`
                              }
                              style={{
                                display: "flex",
                                alignItems: "flex-start",
                                gap: 9,
                                padding: "10px 12px",
                                borderRadius: 9,
                                border: `1.5px solid ${isRevoked ? "#fecaca" : checked ? "#ff693d" : "#e2e8f0"}`,
                                background: isRevoked ? "#fffafa" : checked ? "#fff7ed" : "#ffffff",
                                opacity: disabled && !checked ? 0.65 : 1,
                                cursor: disabled ? "not-allowed" : "pointer",
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={disabled}
                                style={{ marginTop: 2 }}
                                onChange={() => {
                                  if (disabled) return;
                                  setAssignedStudentIds((prev) =>
                                    prev.includes(st.studentId)
                                      ? prev.filter((x) => x !== st.studentId)
                                      : [...prev, st.studentId]
                                  );
                                }}
                              />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                  <strong style={{ fontSize: 13, color: "#0f172a" }}>{st.name}</strong>
                                  <span style={{ fontSize: 11, fontFamily: "monospace", color: "#475569", background: "#f1f5f9", padding: "1px 6px", borderRadius: 5 }}>
                                    {st.studentId}
                                  </span>
                                  {isRevoked ? (
                                    <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 10, fontWeight: 800, color: "#b91c1c", background: "#fee2e2", padding: "1px 6px", borderRadius: 999 }}>
                                      <ShieldOff size={10} /> Revoked
                                    </span>
                                  ) : (
                                    <span style={{ fontSize: 10, fontWeight: 800, color: "#15803d", background: "#dcfce7", padding: "1px 6px", borderRadius: 999 }}>
                                      Active
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 3 }}>
                                  {st.batchLabel || st.plan}
                                  {st.mentorNames?.length ? ` · Mentor: ${st.mentorNames.join(", ")}` : " · Unassigned mentor"}
                                </div>
                                {!batchOk && !isRevoked && (
                                  <div style={{ fontSize: 10.5, color: "#b45309", fontWeight: 600, marginTop: 2 }}>
                                    Different batch from test ({testDetail.test.batch_plan})
                                  </div>
                                )}
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, paddingTop: 10, borderTop: "1px solid #e2e8f0" }}>
                      <span style={{ fontSize: 12.5, color: "#475569", fontWeight: 600 }}>
                        {assignedStudentIds.length} student{assignedStudentIds.length === 1 ? "" : "s"} selected
                      </span>
                      <button
                        type="button"
                        disabled={assigningStudents || (assignedStudentIds.length > 0 && paperItems.length === 0)}
                        onClick={handleAssignAndUploadToStudents}
                        style={{
                          ...BTN,
                          background: "#ff693d",
                          color: "#ffffff",
                          borderColor: "#ff693d",
                          padding: "10px 18px",
                          fontWeight: 700,
                          opacity: assigningStudents || (assignedStudentIds.length > 0 && paperItems.length === 0) ? 0.6 : 1,
                        }}
                      >
                        {assigningStudents ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                        {assigningStudents ? "Uploading Test..." : "Upload Test to Selected Students"}
                      </button>
                    </div>
                  </div>
                );
              })()}
            </>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB 2: QUESTION BANK CRUD + KATEX PREVIEW + DIAGRAM UPLOADER
         ══════════════════════════════════════════════════════════════════ */}
      {subTab === "bank" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ ...CARD, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div style={{ fontWeight: 800, fontSize: 16 }}>Chapter-Wise Question Bank ({questions.length})</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input style={{ ...INPUT, width: 150 }} placeholder="New Chapter..." value={newChapName} onChange={(e) => setNewChapName(e.target.value)} />
              <button type="button" style={BTN} onClick={handleAddChapter}>+ Chapter</button>
              <input style={{ ...INPUT, width: 150 }} placeholder="New Topic..." value={newTopicName} onChange={(e) => setNewTopicName(e.target.value)} />
              <button type="button" style={BTN} onClick={handleAddTopic}>+ Topic</button>
              <button
                type="button"
                style={{ ...BTN, background: "#1d4ed8", color: "#fff", borderColor: "#1d4ed8" }}
                onClick={() => setQDraft(emptyQuestionDraft(bankFilter.subject || "Physics", nextBankQno))}
              >
                <Plus size={14} /> Add Question
              </button>
            </div>
          </div>

          {qDraft && (
            <form onSubmit={handleSaveQuestion} style={{ ...CARD, borderColor: "#93c5fd", background: "#f8fafc", display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ fontWeight: 800, fontSize: 15 }}>
                  {qDraft.id ? `Edit Question #${qDraft.bank_qno || "?"} (Live Syncs Active Tests)` : `Create New Bank Question (Next #${nextBankQno})`}
                </div>
                <button type="button" onClick={() => setQDraft(null)} style={{ background: "none", border: "none", cursor: "pointer" }}><X size={18} /></button>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 700 }}>Question Number (#)</label>
                  <input
                    type="number"
                    min={1}
                    style={INPUT}
                    value={qDraft.bank_qno ?? ""}
                    onChange={(e) => setQDraft({ ...qDraft, bank_qno: e.target.value })}
                    placeholder={`Auto (#${nextBankQno})`}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 700 }}>Subject</label>
                  <select style={INPUT} value={qDraft.subject} onChange={(e) => setQDraft({ ...qDraft, subject: e.target.value })}>
                    {taxonomy.subjects.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 700 }}>Chapter</label>
                  <input list="cbt-chap-list" style={INPUT} value={qDraft.chapter} onChange={(e) => setQDraft({ ...qDraft, chapter: e.target.value })} placeholder="e.g. Electrostatics" />
                  <datalist id="cbt-chap-list">{availableChapters.map((c) => <option key={c.id} value={c.name} />)}</datalist>
                </div>
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 700 }}>Topic</label>
                  <input list="cbt-topic-list" style={INPUT} value={qDraft.topic} onChange={(e) => setQDraft({ ...qDraft, topic: e.target.value })} placeholder="e.g. Gauss Law" />
                  <datalist id="cbt-topic-list">{availableTopics.map((t) => <option key={t.id} value={t.name} />)}</datalist>
                </div>
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 700 }}>Difficulty</label>
                  <select style={INPUT} value={qDraft.difficulty} onChange={(e) => setQDraft({ ...qDraft, difficulty: e.target.value })}>
                    <option value="easy">Easy</option>
                    <option value="moderate">Moderate</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 700 }}>Question Type</label>
                  <select
                    style={INPUT}
                    value={qDraft.question_type}
                    onChange={(e) => {
                      const nextT = e.target.value;
                      setQDraft({
                        ...qDraft,
                        question_type: nextT,
                        correct_answer: nextT === "multi" ? ["A"] : nextT === "numerical" ? "0" : "A",
                      });
                    }}
                  >
                    <option value="single">Single Correct</option>
                    <option value="multi">Multiple Correct</option>
                    <option value="numerical">Numerical</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 700 }}>Marks (+ / -) / Ideal Sec</label>
                  <div style={{ display: "flex", gap: 4 }}>
                    <input type="number" style={INPUT} value={qDraft.marks_correct} onChange={(e) => setQDraft({ ...qDraft, marks_correct: Number(e.target.value) })} />
                    <input type="number" style={INPUT} value={qDraft.marks_wrong} onChange={(e) => setQDraft({ ...qDraft, marks_wrong: Number(e.target.value) })} />
                    <input type="number" style={INPUT} value={qDraft.ideal_time_seconds} onChange={(e) => setQDraft({ ...qDraft, ideal_time_seconds: Number(e.target.value) })} title="Ideal Time (sec)" />
                  </div>
                </div>
              </div>

              {/* Prompt + Full Visual Live Preview (Prompt + Question Images + Options Images) */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 12 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>
                    Question Prompt (Supports LaTeX $...$ · Ctrl+V pastes screenshot)
                  </label>
                  <textarea
                    rows={4}
                    style={INPUT}
                    value={qDraft.prompt_latex}
                    onChange={(e) => setQDraft({ ...qDraft, prompt_latex: e.target.value })}
                    onPaste={(e) => handlePasteImage(e, "prompt")}
                    placeholder="Type text/LaTeX or leave blank for pure image question. You can paste a screenshot directly here with Ctrl+V!"
                  />
                  <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <label style={{ ...BTN, cursor: "pointer" }}>
                      <Upload size={13} /> {uploadingRole === "prompt:" ? "Uploading..." : "Upload Question Image(s)"}
                      <input type="file" accept="image/*" multiple style={{ display: "none" }} onChange={(e) => { handleUploadDiagram(e.target.files, "prompt"); e.target.value = ""; }} />
                    </label>
                    {qDraft.prompt_images.map((img, i) => (
                      <div key={i} style={{ display: "inline-flex", alignItems: "center", gap: 4, border: "1px solid #cbd5e1", padding: 3, borderRadius: 6, background: "#fff" }}>
                        {img.signed_url && (
                          <img
                            src={img.signed_url}
                            alt="Prompt"
                            onClick={() => setZoomImage({ url: img.signed_url, alt: "Question Diagram" })}
                            style={{ height: 48, width: 64, objectFit: "contain", cursor: "zoom-in", borderRadius: 4 }}
                          />
                        )}
                        <button type="button" onClick={() => setQDraft((p) => ({ ...p, prompt_images: p.prompt_images.filter((_, j) => j !== i) }))} style={{ border: "none", background: "none", cursor: "pointer", color: "#dc2626" }} title="Remove image"><X size={14} /></button>
                      </div>
                    ))}
                  </div>
                </div>
                <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 7, padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", marginBottom: 6 }}>
                    LIVE STUDENT PREVIEW (Q#{qDraft.bank_qno || nextBankQno})
                  </div>
                  <QuestionVisualPreview
                    q={qDraft}
                    onZoom={(url, alt) => setZoomImage({ url, alt })}
                  />
                </div>
              </div>

              {/* Options or Numerical Answer */}
              {qDraft.question_type === "numerical" ? (
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Correct Numerical Answer</label>
                  <input style={{ ...INPUT, maxWidth: 260 }} value={String(qDraft.correct_answer ?? "")} onChange={(e) => setQDraft({ ...qDraft, correct_answer: e.target.value })} placeholder="e.g. 42 or 3.14" />
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10 }}>
                  {qDraft.options.map((opt) => (
                    <div
                      key={opt.key}
                      onPaste={(e) => handlePasteImage(e, "option", opt.key)}
                      style={{ background: "#fff", padding: 10, borderRadius: 7, border: "1px solid #e2e8f0", display: "flex", flexDirection: "column", gap: 7 }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <strong style={{ fontSize: 12.5 }}>Option ({opt.key})</strong>
                        <label style={{ fontSize: 12, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <input
                            type={qDraft.question_type === "multi" ? "checkbox" : "radio"}
                            name="cbt-correct-opt"
                            checked={
                              qDraft.question_type === "multi"
                                ? Array.isArray(qDraft.correct_answer) && qDraft.correct_answer.includes(opt.key)
                                : String(qDraft.correct_answer).toUpperCase() === opt.key
                            }
                            onChange={() => {
                              if (qDraft.question_type === "multi") {
                                const cur = Array.isArray(qDraft.correct_answer) ? qDraft.correct_answer : [];
                                const next = cur.includes(opt.key) ? cur.filter((x) => x !== opt.key) : [...cur, opt.key].sort();
                                setQDraft({ ...qDraft, correct_answer: next });
                              } else {
                                setQDraft({ ...qDraft, correct_answer: opt.key });
                              }
                            }}
                          />
                          Correct
                        </label>
                      </div>
                      <input
                        style={INPUT}
                        value={opt.text}
                        onChange={(e) =>
                          setQDraft((p) => ({
                            ...p,
                            options: p.options.map((o) => (o.key === opt.key ? { ...o, text: e.target.value } : o)),
                          }))
                        }
                        placeholder={`Option ${opt.key} text / LaTeX (or Ctrl+V image)`}
                      />
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                        <label style={{ ...BTN, padding: "4px 8px", fontSize: 11.5 }}>
                          <Upload size={12} /> {uploadingRole === `option:${opt.key}` ? "Uploading..." : opt.image_path ? "Replace Option Image" : "Upload Option Image"}
                          <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { handleUploadDiagram(e.target.files?.[0], "option", opt.key); e.target.value = ""; }} />
                        </label>
                        {(opt.signed_url || opt.image_path) && (
                          <div style={{ display: "inline-flex", alignItems: "center", gap: 5, border: "1px solid #cbd5e1", borderRadius: 6, padding: 3, background: "#f8fafc" }}>
                            {opt.signed_url ? (
                              <img
                                src={opt.signed_url}
                                alt={`Option ${opt.key}`}
                                onClick={() => setZoomImage({ url: opt.signed_url, alt: `Option (${opt.key})` })}
                                style={{ height: 42, maxWidth: 110, objectFit: "contain", cursor: "zoom-in", borderRadius: 4 }}
                              />
                            ) : (
                              <span style={{ fontSize: 11, color: "#475569", padding: "0 4px" }}>Image attached</span>
                            )}
                            <button
                              type="button"
                              title="Remove option image"
                              onClick={() =>
                                setQDraft((p) => ({
                                  ...p,
                                  options: p.options.map((o) => (o.key === opt.key ? { ...o, image_path: null, signed_url: "" } : o)),
                                }))
                              }
                              style={{ border: "none", background: "none", cursor: "pointer", color: "#dc2626" }}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <label style={{ fontSize: 12, fontWeight: 700 }}>Detailed Solution (LaTeX + optional diagram · Ctrl+V pastes screenshot)</label>
                <textarea
                  rows={2}
                  style={INPUT}
                  value={qDraft.solution_latex}
                  onChange={(e) => setQDraft({ ...qDraft, solution_latex: e.target.value })}
                  onPaste={(e) => handlePasteImage(e, "solution")}
                />
                <div style={{ marginTop: 6, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <label style={{ ...BTN, padding: "5px 10px", fontSize: 12 }}>
                    <Upload size={12} /> {uploadingRole === "solution:" ? "Uploading..." : "Upload Solution Image(s)"}
                    <input type="file" accept="image/*" multiple style={{ display: "none" }} onChange={(e) => { handleUploadDiagram(e.target.files, "solution"); e.target.value = ""; }} />
                  </label>
                  {qDraft.solution_images.map((img, i) => (
                    <div key={i} style={{ display: "inline-flex", alignItems: "center", gap: 4, border: "1px solid #cbd5e1", padding: 3, borderRadius: 6, background: "#fff" }}>
                      {img.signed_url && (
                        <img
                          src={img.signed_url}
                          alt="Solution"
                          onClick={() => setZoomImage({ url: img.signed_url, alt: "Solution Diagram" })}
                          style={{ height: 42, width: 58, objectFit: "contain", cursor: "zoom-in", borderRadius: 4 }}
                        />
                      )}
                      <button type="button" onClick={() => setQDraft((p) => ({ ...p, solution_images: p.solution_images.filter((_, j) => j !== i) }))} style={{ border: "none", background: "none", cursor: "pointer", color: "#dc2626" }} title="Remove solution image"><X size={13} /></button>
                    </div>
                  ))}
                  {qDraft.id && (
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600 }}>
                      <input type="checkbox" checked={qDraft.regradeSubmitted} onChange={(e) => setQDraft({ ...qDraft, regradeSubmitted: e.target.checked })} />
                      Re-evaluate already-submitted tests containing this question
                    </label>
                  )}
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" style={BTN} onClick={() => setQDraft(null)}>Cancel</button>
                <button type="submit" style={{ ...BTN, background: "#15803d", color: "#fff", borderColor: "#15803d" }} disabled={savingQ}>
                  {savingQ ? "Saving..." : qDraft.id ? "Save Live Fix" : "Save to Question Bank"}
                </button>
              </div>
            </form>
          )}

          {/* Bank List */}
          <div style={CARD}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8, marginBottom: 12 }}>
              <select style={INPUT} value={bankFilter.subject} onChange={(e) => setBankFilter({ ...bankFilter, subject: e.target.value, chapter: "", topic: "" })}>
                <option value="">All Subjects</option>
                {taxonomy.subjects.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
              </select>
              <select style={INPUT} value={bankFilter.chapter} onChange={(e) => setBankFilter({ ...bankFilter, chapter: e.target.value, topic: "" })}>
                <option value="">All Chapters</option>
                {availableChapters.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
              </select>
              <select style={INPUT} value={bankFilter.difficulty} onChange={(e) => setBankFilter({ ...bankFilter, difficulty: e.target.value })}>
                <option value="">All Difficulty</option>
                <option value="easy">Easy</option>
                <option value="moderate">Moderate</option>
                <option value="hard">Hard</option>
              </select>
              <select style={INPUT} value={bankFilter.sort || "qno_asc"} onChange={(e) => setBankFilter({ ...bankFilter, sort: e.target.value })}>
                <option value="qno_asc">Sort: Q# 1 → N</option>
                <option value="qno_desc">Sort: Q# N → 1</option>
                <option value="newest">Sort: Newest First</option>
              </select>
              <input style={INPUT} placeholder="Search Q# (e.g. 12) or text..." value={bankFilter.q} onChange={(e) => setBankFilter({ ...bankFilter, q: e.target.value })} />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {loadingBank ? (
                <div style={{ padding: 24, textAlign: "center", color: "#64748b", fontSize: 13 }}>Loading questions...</div>
              ) : (
                questions.map((q) => (
                  <div key={q.id} style={{ padding: 13, border: "1px solid #e2e8f0", borderRadius: 8, display: "flex", flexDirection: "column", gap: 8, background: "#fcfcfd" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 12, fontWeight: 800, padding: "3px 9px", borderRadius: 6, background: "#0f2447", color: "#ffffff" }}>
                          Q#{q.bank_qno || "?"}
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#1d4ed8" }}>
                          {q.subject} → {q.chapter || "General"} → {q.topic || "General"} · Ans: {Array.isArray(q.correct_answer) ? q.correct_answer.join(",") : String(q.correct_answer ?? "")} · Rev #{q.revision || 1}
                        </span>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button type="button" style={BTN} onClick={() => openEditQuestion(q)}><Edit3 size={13} /> Edit</button>
                        <button
                          type="button"
                          style={{ ...BTN, color: "#dc2626", borderColor: "#fecaca" }}
                          onClick={() => apiCbtAdminDeleteQuestion(adminToken, q.id).then(reloadQuestions)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    <QuestionVisualPreview
                      q={q}
                      onZoom={(url, alt) => setZoomImage({ url, alt })}
                    />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB 3: LIVE ISSUE REPORTS INBOX (Fix Question + Extra Time)
         ══════════════════════════════════════════════════════════════════ */}
      {subTab === "reports" && (
        <div style={CARD}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 10 }}>
            <div style={{ fontWeight: 800, fontSize: 15 }}>Student Issue Reports (Instant Email Alerted)</div>
            <select style={{ ...INPUT, width: 170 }} value={reportFilter} onChange={(e) => setReportFilter(e.target.value)}>
              <option value="open">Open Issues</option>
              <option value="reviewing">Reviewing</option>
              <option value="resolved">Resolved</option>
              <option value="all">All Reports</option>
            </select>
          </div>

          {reports.length === 0 ? (
            <div style={{ color: "#64748b", fontSize: 13 }}>No reports matching filter "{reportFilter}".</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {reports.map((rep) => (
                <div key={rep.id} style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 14, background: "#f8fafc", display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                    <div style={{ fontWeight: 800, fontSize: 13.5, color: "#0f172a" }}>
                      [{rep.report_category}] {rep.test_title || "CBT Portal"} {rep.qno ? `· Q#${rep.qno}` : ""}
                    </div>
                    <span style={{ fontSize: 11.5, fontWeight: 700, padding: "2px 8px", borderRadius: 4, background: rep.status === "resolved" ? "#dcfce7" : "#fee2e2", color: rep.status === "resolved" ? "#15803d" : "#b91c1c", textTransform: "uppercase" }}>
                      {rep.status} {rep.admin_email_sent ? "· Emailed ✓" : ""}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: "#475569" }}>
                    Student: <strong>{rep.student_name || rep.reported_by_email}</strong> ({rep.student_id || "ID"}) · {new Date(rep.created_at).toLocaleString("en-IN")}
                  </div>
                  <div style={{ background: "#fff", padding: 10, borderRadius: 6, border: "1px solid #e2e8f0", fontSize: 13 }}>
                    {rep.details}
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    {rep.question_id && (
                      <button
                        type="button"
                        style={{ ...BTN, background: "#1d4ed8", color: "#fff", borderColor: "#1d4ed8" }}
                        onClick={() => {
                          const found = questions.find((q) => q.id === rep.question_id);
                          if (found) openEditQuestion(found);
                          else notify("err", "Load Question Bank filter to locate this question.");
                        }}
                      >
                        <Edit3 size={13} /> Fix Question Immediately
                      </button>
                    )}

                    {rep.attempt_id && (
                      <select
                        style={{ ...INPUT, width: 165 }}
                        value={extraMinByReport[rep.id] || 0}
                        onChange={(e) => setExtraMinByReport({ ...extraMinByReport, [rep.id]: Number(e.target.value) })}
                      >
                        <option value={0}>Extra Timer: 0 min</option>
                        <option value={5}>Grant +5 Minutes</option>
                        <option value={10}>Grant +10 Minutes</option>
                        <option value={15}>Grant +15 Minutes</option>
                      </select>
                    )}

                    <input
                      style={{ ...INPUT, flex: 1, minWidth: 180 }}
                      placeholder="Resolution note..."
                      value={resolveNoteByReport[rep.id] || ""}
                      onChange={(e) => setResolveNoteByReport({ ...resolveNoteByReport, [rep.id]: e.target.value })}
                    />

                    <button
                      type="button"
                      style={{ ...BTN, background: "#15803d", color: "#fff", borderColor: "#15803d" }}
                      onClick={() => handleResolveReport(rep, "resolved")}
                    >
                      <CheckCircle2 size={13} /> Resolve Live
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB 5: STUDENT RE-ATTEMPT PERMISSIONS (After 3-Attempt Limit)
         ══════════════════════════════════════════════════════════════════ */}
      {subTab === "reattempts" && (
        <div style={CARD}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: 15.5, color: "#0f172a" }}>
                Student Extra Re-attempt Requests (3-Attempt Policy)
              </div>
              <div style={{ fontSize: 12.5, color: "#64748b", marginTop: 2 }}>
                Every student gets 3 standard attempts per test. Approve requests here to unlock extra attempts immediately.
              </div>
            </div>
            <select style={{ ...INPUT, width: 175 }} value={reattemptFilter} onChange={(e) => setReattemptFilter(e.target.value)}>
              <option value="all">All Requests ({reattemptRequests.length})</option>
              <option value="pending">Pending ({reattemptRequests.filter((r) => r.status === "pending").length})</option>
              <option value="approved">Approved ({reattemptRequests.filter((r) => r.status === "approved").length})</option>
              <option value="rejected">Rejected ({reattemptRequests.filter((r) => r.status === "rejected").length})</option>
            </select>
          </div>

          {(() => {
            const visibleReqs =
              reattemptFilter === "all"
                ? reattemptRequests
                : reattemptRequests.filter((r) => r.status === reattemptFilter);

            if (visibleReqs.length === 0) {
              return (
                <div style={{ color: "#64748b", fontSize: 13.5, padding: "18px 8px", border: "1px dashed #cbd5e1", borderRadius: 8, textAlign: "center" }}>
                  No {reattemptFilter === "all" ? "" : reattemptFilter} re-attempt requests yet.
                </div>
              );
            }

            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {visibleReqs.map((rr) => {
                  const badgeBg =
                    rr.status === "approved" ? "#dcfce7" : rr.status === "rejected" ? "#fee2e2" : "#fef3c7";
                  const badgeColor =
                    rr.status === "approved" ? "#15803d" : rr.status === "rejected" ? "#b91c1c" : "#b45309";
                  const busy = resolvingReqId === rr.id;

                  return (
                    <div
                      key={rr.id}
                      style={{
                        border: "1px solid #e2e8f0",
                        borderRadius: 9,
                        padding: 14,
                        background: rr.status === "pending" ? "#fffbeb" : "#f8fafc",
                        display: "flex",
                        flexDirection: "column",
                        gap: 9,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                        <div style={{ fontWeight: 800, fontSize: 14, color: "#0f172a" }}>
                          {rr.student_name || "Student"} ({rr.student_id || rr.user_id}) ·{" "}
                          <span style={{ color: "#1d4ed8" }}>{rr.test_title}</span>
                        </div>
                        <span
                          style={{
                            fontSize: 11.5,
                            fontWeight: 800,
                            padding: "3px 9px",
                            borderRadius: 999,
                            background: badgeBg,
                            color: badgeColor,
                            textTransform: "uppercase",
                          }}
                        >
                          {rr.status}
                          {rr.status === "approved" ? ` (+${rr.granted_attempts} Attempt${rr.granted_attempts > 1 ? "s" : ""})` : ""}
                        </span>
                      </div>

                      <div style={{ fontSize: 12.5, color: "#475569", display: "flex", gap: 16, flexWrap: "wrap" }}>
                        <span>Email: <strong>{rr.student_email || "—"}</strong></span>
                        <span>
                          Attempts Used: <strong>{rr.current_attempts_used ?? rr.attempts_used}</strong> /{" "}
                          <strong>{rr.current_allowed_attempts ?? 3}</strong> allowed
                        </span>
                        <span>Requested: {new Date(rr.created_at).toLocaleString("en-IN")}</span>
                      </div>

                      {rr.reason && (
                        <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 6, padding: "8px 11px", fontSize: 13, color: "#1e293b" }}>
                          <strong>Student Reason:</strong> {rr.reason}
                        </div>
                      )}

                      {rr.status === "pending" ? (
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                          <select
                            style={{ ...INPUT, width: 175 }}
                            value={grantCountByReq[rr.id] || 1}
                            onChange={(e) => setGrantCountByReq({ ...grantCountByReq, [rr.id]: Number(e.target.value) })}
                          >
                            <option value={1}>Grant +1 Attempt</option>
                            <option value={2}>Grant +2 Attempts</option>
                            <option value={3}>Grant +3 Attempts</option>
                          </select>

                          <input
                            style={{ ...INPUT, flex: 1, minWidth: 190 }}
                            placeholder="Optional admin note for student..."
                            value={adminNoteByReq[rr.id] || ""}
                            onChange={(e) => setAdminNoteByReq({ ...adminNoteByReq, [rr.id]: e.target.value })}
                          />

                          <button
                            type="button"
                            style={{ ...BTN, background: "#15803d", color: "#fff", borderColor: "#15803d" }}
                            disabled={busy}
                            onClick={() => handleResolveReattempt(rr, "approved")}
                          >
                            <CheckCircle2 size={14} /> {busy ? "Updating..." : "Allow Re-attempt"}
                          </button>

                          <button
                            type="button"
                            style={{ ...BTN, background: "#fef2f2", color: "#b91c1c", borderColor: "#fecaca" }}
                            disabled={busy}
                            onClick={() => handleResolveReattempt(rr, "rejected")}
                          >
                            <X size={14} /> Reject
                          </button>
                        </div>
                      ) : (
                        rr.admin_note && (
                          <div style={{ fontSize: 12.5, color: "#475569" }}>
                            <strong>Admin Note:</strong> {rr.admin_note}
                          </div>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* Diagram Zoom Lightbox */}
      {zoomImage?.url && typeof document !== "undefined" && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomImage(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(15, 23, 42, 0.82)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#ffffff",
              borderRadius: 12,
              maxWidth: "92vw",
              maxHeight: "90vh",
              padding: 14,
              display: "flex",
              flexDirection: "column",
              gap: 10,
              boxShadow: "0 20px 50px rgba(0,0,0,0.35)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <strong style={{ fontSize: 13.5, color: "#0f2447", display: "inline-flex", alignItems: "center", gap: 6 }}>
                <ZoomIn size={15} /> {zoomImage.alt || "Question Image"}
              </strong>
              <button type="button" onClick={() => setZoomImage(null)} style={{ ...BTN, padding: "4px 8px" }}>
                <X size={15} /> Close
              </button>
            </div>
            <img
              src={zoomImage.url}
              alt={zoomImage.alt || "Preview"}
              style={{ maxWidth: "85vw", maxHeight: "78vh", objectFit: "contain", borderRadius: 6 }}
            />
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
