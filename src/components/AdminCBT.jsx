import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Edit3,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserCheck,
  X,
  ZoomIn,
} from "lucide-react";
import {
  apiCbtAdminApproveMentor,
  apiCbtAdminAssembleTest,
  apiCbtAdminCodes,
  apiCbtAdminCreateChapter,
  apiCbtAdminCreateCode,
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
  apiCbtAdminUpdateCode,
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
  { value: "mentor-jee-2027", label: "JEE 2027 Batch (Till JEE Mains 2027)" },
  { value: "mentor-jee-2028", label: "JEE 2028 Batch (Class 11)" },
  { value: "mentor-neet-2027", label: "NEET 2027 Batch" },
  { value: "mentor-neet-2028", label: "NEET 2028 Batch (Class 11)" },
  { value: "mentor-foundation", label: "Foundation Batch (Class 9–10)" },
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
    require_access_code: true,
    published_to_mentors: true,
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
  const [mentors, setMentors] = useState([]);
  const [codes, setCodes] = useState([]);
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
  const [testStep, setTestStep] = useState("paper"); // details | paper
  const [testDetail, setTestDetail] = useState(null); // { test, sections, questions }
  const [sectionsDraft, setSectionsDraft] = useState([]);
  const [paperItems, setPaperItems] = useState([]); // [{ question_id, question, sectionKey, qno, marks_correct, marks_wrong }]
  const [savingTest, setSavingTest] = useState(false);
  const [autoPickCount, setAutoPickCount] = useState(10);
  const [pickNumbersInput, setPickNumbersInput] = useState("");
  const [pickingNumbers, setPickingNumbers] = useState(false);
  const [zoomImage, setZoomImage] = useState(null);

  // Question Editor Modal / Form
  const [qDraft, setQDraft] = useState(null);
  const [uploadingRole, setUploadingRole] = useState("");
  const [savingQ, setSavingQ] = useState(false);
  const [newChapName, setNewChapName] = useState("");
  const [newTopicName, setNewTopicName] = useState("");

  // Mentor Code Form
  const [codeForm, setCodeForm] = useState({
    test_id: "",
    mentor_id: "",
    student_id: "",
    code: "",
    max_uses: 25,
    expires_in_hours: 72,
    note: "",
  });
  const [copiedCode, setCopiedCode] = useState("");
  const [inlineCodeForm, setInlineCodeForm] = useState({
    mentor_id: "",
    student_id: "",
    code: "",
    max_uses: 25,
    expires_in_hours: 72,
  });
  const [creatingInlineCode, setCreatingInlineCode] = useState(false);
  const [creatingCode, setCreatingCode] = useState(false);
  const [extraMinByReport, setExtraMinByReport] = useState({});
  const [resolveNoteByReport, setResolveNoteByReport] = useState({});
  const [attemptsModal, setAttemptsModal] = useState({ open: false, loading: false, test: null, attempts: [] });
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
    setAttemptsModal({ open: true, loading: true, test: testRow, attempts: [] });
    try {
      const res = await apiCbtAdminTestAttempts(adminToken, testRow.id);
      setAttemptsModal({
        open: true,
        loading: false,
        test: res.test || testRow,
        attempts: res.attempts || [],
      });
    } catch (e) {
      setAttemptsModal({ open: false, loading: false, test: null, attempts: [] });
      notify("err", e?.message || "Could not load student attempts for this test");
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
      const [taxRes, tRes, qRes, mRes, cRes, rRes, rrRes] = await Promise.all([
        apiCbtAdminTaxonomy(adminToken),
        apiCbtAdminTests(adminToken),
        apiCbtAdminQuestions(adminToken, { limit: 500 }),
        apiCbtAdminMentors(adminToken),
        apiCbtAdminCodes(adminToken),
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
      setMentors(mRes.mentors || []);
      setCodes(cRes.codes || []);
      setReports(rRes.reports || []);
      setReattemptRequests(rrRes.requests || []);

      if (!codeForm.test_id && tRes.tests?.[0]?.id) {
        setCodeForm((prev) => ({ ...prev, test_id: tRes.tests[0].id }));
      }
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
      setCodeForm((prev) => ({ ...prev, test_id: res.test.id }));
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
      setCodes((prev) => prev.filter((c) => c.test_id !== t.id));
      setReports((prev) => prev.filter((r) => r.test_id !== t.id));
      if (codeForm.test_id === t.id) {
        setCodeForm((prev) => ({ ...prev, test_id: remainingTests[0]?.id || "" }));
      }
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
        require_access_code: t.require_access_code,
        published_to_mentors: Boolean(t.published_to_mentors),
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

  const handleCreateInlineTestCode = async () => {
    if (!testDetail?.test?.id) return;
    setCreatingInlineCode(true);
    try {
      const res = await apiCbtAdminCreateCode(adminToken, testDetail.test.id, {
        mentor_id: inlineCodeForm.mentor_id || "",
        student_id: inlineCodeForm.student_id || "",
        code: inlineCodeForm.code || undefined,
        max_uses: Number(inlineCodeForm.max_uses || 25),
        expires_in_hours: inlineCodeForm.expires_in_hours ? Number(inlineCodeForm.expires_in_hours) : null,
      });
      setCodes((prev) => [res.code, ...prev]);
      setInlineCodeForm((prev) => ({ ...prev, code: "", student_id: "" }));
      notify(
        "ok",
        `Generated code ${res.code.code} for "${testDetail.test.title}". Share it confidentially with your approved Mentor.`
      );
    } catch (err) {
      notify("err", err?.message || "Could not generate test access code");
    } finally {
      setCreatingInlineCode(false);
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

  // ── Codes & Mentor Approval (0ms Optimistic UI Updates) ──────────────────
  const handleToggleMentorApproval = async (m) => {
    const nextApproved = !m.cbtUploadApproved;
    // Optimistic update so button & status badge respond instantaneously
    setMentors((prev) => prev.map((x) => (x.id === m.id ? { ...x, cbtUploadApproved: nextApproved } : x)));
    try {
      const res = await apiCbtAdminApproveMentor(adminToken, m.id, nextApproved);
      setMentors((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...res.mentor } : x)));
      notify("ok", `${m.name} CBT upload permission ${res.mentor.cbtUploadApproved ? "APPROVED" : "REVOKED"}.`);
    } catch (err) {
      setMentors((prev) => prev.map((x) => (x.id === m.id ? { ...x, cbtUploadApproved: m.cbtUploadApproved } : x)));
      notify("err", err?.message || "Failed to update mentor approval");
    }
  };

  const handleToggleCodeActive = async (c) => {
    const nextActive = !c.is_active;
    setCodes((prev) => prev.map((x) => (x.id === c.id ? { ...x, is_active: nextActive } : x)));
    try {
      const res = await apiCbtAdminUpdateCode(adminToken, c.id, { is_active: nextActive });
      if (res?.code) {
        setCodes((prev) => prev.map((x) => (x.id === c.id ? { ...x, ...res.code } : x)));
      }
      notify("ok", `Code ${c.code} ${nextActive ? "activated" : "revoked"}.`);
    } catch (err) {
      setCodes((prev) => prev.map((x) => (x.id === c.id ? { ...x, is_active: c.is_active } : x)));
      notify("err", err?.message || "Failed to update access code");
    }
  };

  const handleCreateCode = async (e) => {
    e.preventDefault();
    if (!codeForm.test_id) return notify("err", "Select a test first");
    setCreatingCode(true);
    try {
      const res = await apiCbtAdminCreateCode(adminToken, codeForm.test_id, {
        mentor_id: codeForm.mentor_id || "",
        student_id: codeForm.student_id || "",
        code: codeForm.code || undefined,
        max_uses: Number(codeForm.max_uses || 25),
        expires_in_hours: codeForm.expires_in_hours ? Number(codeForm.expires_in_hours) : null,
        note: codeForm.note || undefined,
      });
      setCodes((prev) => [res.code, ...prev]);
      setCodeForm((prev) => ({ ...prev, code: "", student_id: "", note: "" }));
      notify("ok", `Generated code ${res.code.code}. Give this code to the Mentor so they can upload & share it with students.`);
    } catch (err) {
      notify("err", err?.message || "Could not create access code");
    } finally {
      setCreatingCode(false);
    }
  };

  const copyText = (txt) => {
    navigator.clipboard?.writeText(txt).catch(() => {});
    setCopiedCode(txt);
    setTimeout(() => setCopiedCode(""), 2000);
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
            { id: "codes", label: `Mentor Approval & Codes (${codes.length})`, icon: KeyRound },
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

                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                    <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 13, fontWeight: 600 }}>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                        <input
                          type="checkbox"
                          checked={Boolean(newTestForm.published_to_mentors)}
                          onChange={(e) => setNewTestForm({ ...newTestForm, published_to_mentors: e.target.checked })}
                        />
                        Publish to Mentor Dashboard
                      </label>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                        <input
                          type="checkbox"
                          checked={newTestForm.require_access_code}
                          onChange={(e) => setNewTestForm({ ...newTestForm, require_access_code: e.target.checked })}
                        />
                        Require Specific Mentor/Student Access Code to Start
                      </label>
                    </div>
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
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {tests.map((t) => {
                      const attemptedStudents = Number(t.students_attempted_count || 0);
                      const submittedCount = Number(t.submitted_attempts_count || 0);
                      const liveCount = Number(t.in_progress_count || 0);
                      return (
                      <div
                        key={t.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          flexWrap: "wrap",
                          gap: 12,
                          padding: "13px 15px",
                          border: "1px solid #e2e8f0",
                          borderRadius: 9,
                          background: "#fcfcfd",
                        }}
                      >
                        <div style={{ minWidth: 220, flex: 1 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <strong style={{ fontSize: 15, color: "#0f172a" }}>{t.title}</strong>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                padding: "2px 8px",
                                borderRadius: 999,
                                background: t.is_published ? "#dcfce7" : "#fef3c7",
                                color: t.is_published ? "#15803d" : "#92400e",
                              }}
                            >
                              {t.is_published ? "LIVE STUDENTS" : "DRAFT"}
                            </span>
                            {t.published_to_mentors && (
                              <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "#f3e8ff", color: "#7e22ce" }}>
                                MENTOR DASHBOARD ✓
                              </span>
                            )}
                            <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "#eff6ff", color: "#1d4ed8", textTransform: "capitalize" }}>
                              {t.category} · {String(t.exam_mode || "jee_main").toUpperCase()}
                            </span>
                          </div>
                          <div style={{ fontSize: 12.5, color: "#475569", marginTop: 4 }}>
                            Subjects: <strong>{t.subject || "Not set"}</strong> · {t.question_count || 0} Qs · {Number(t.total_marks || 0)} Marks · {t.duration_minutes} mins
                          </div>
                        </div>

                        {/* Live Student Attempt Counter Box */}
                        <button
                          type="button"
                          onClick={() => openTestAttemptsModal(t)}
                          title="Click to see which students attempted this test"
                          style={{
                            minWidth: 132,
                            padding: "8px 14px",
                            borderRadius: 10,
                            border: attemptedStudents > 0 ? "1.5px solid #bfdbfe" : "1px solid #e2e8f0",
                            background: attemptedStudents > 0 ? "#eff6ff" : "#f8fafc",
                            cursor: "pointer",
                            textAlign: "center",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 2,
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10.5, fontWeight: 700, color: attemptedStudents > 0 ? "#1d4ed8" : "#64748b", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                            <UserCheck size={12} /> Students Attempted
                          </div>
                          <div style={{ fontSize: 20, fontWeight: 800, color: "#0f172a", lineHeight: 1.15 }}>
                            {attemptedStudents}
                          </div>
                          <div style={{ fontSize: 10.5, color: "#475569", fontWeight: 600 }}>
                            {submittedCount > 0 || liveCount > 0
                              ? `${submittedCount} submitted${liveCount > 0 ? ` · ${liveCount} live` : ""}`
                              : "Click for details"}
                          </div>
                        </button>

                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <button
                            type="button"
                            style={{ ...BTN, background: "#1d4ed8", color: "#fff", borderColor: "#1d4ed8" }}
                            onClick={() => {
                              setSelectedTestId(t.id);
                              setTestStep("paper");
                            }}
                          >
                            <Layers size={14} /> Open Paper Builder
                          </button>
                          <button
                            type="button"
                            style={BTN}
                            onClick={() => {
                              setSelectedTestId(t.id);
                              setTestStep("details");
                            }}
                          >
                            <Settings size={14} /> Settings
                          </button>
                          <button
                            type="button"
                            style={{ ...BTN, background: "#fef2f2", color: "#dc2626", borderColor: "#fecaca" }}
                            onClick={() => handleDeleteTest(t)}
                            title="Delete Test From Admin, Mentors, Students & Database"
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}

                {/* Modal: Students Who Attempted This Test */}
                {attemptsModal.open && (
                  <div
                    onClick={() => setAttemptsModal({ open: false, loading: false, test: null, attempts: [] })}
                    style={{
                      position: "fixed",
                      inset: 0,
                      background: "rgba(15, 23, 42, 0.55)",
                      zIndex: 1300,
                      display: "grid",
                      placeItems: "center",
                      padding: 16,
                    }}
                  >
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        width: "min(760px, 100%)",
                        maxHeight: "82vh",
                        background: "#ffffff",
                        borderRadius: 14,
                        border: "1px solid #e2e8f0",
                        boxShadow: "0 20px 50px rgba(15, 23, 42, 0.25)",
                        display: "flex",
                        flexDirection: "column",
                        overflow: "hidden",
                      }}
                    >
                      <div style={{ padding: "14px 18px", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f8fafc" }}>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: 15, color: "#0f172a" }}>
                            Student Attempts — {attemptsModal.test?.title || "CBT Test"}
                          </div>
                          <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                            Showing live &amp; submitted attempts ({attemptsModal.attempts.length})
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAttemptsModal({ open: false, loading: false, test: null, attempts: [] })}
                          style={{ ...BTN, padding: "5px 9px" }}
                        >
                          <X size={14} /> Close
                        </button>
                      </div>

                      <div style={{ padding: 16, overflowY: "auto" }}>
                        {attemptsModal.loading ? (
                          <div style={{ textAlign: "center", padding: 28, color: "#64748b", fontSize: 13 }}>
                            <Loader2 size={20} className="animate-spin" style={{ margin: "0 auto 8px" }} /> Loading attempts...
                          </div>
                        ) : attemptsModal.attempts.length === 0 ? (
                          <div style={{ textAlign: "center", padding: 28, color: "#64748b", fontSize: 13 }}>
                            No students have attempted this test yet.
                          </div>
                        ) : (
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                            <thead>
                              <tr style={{ background: "#f8fafc", textAlign: "left" }}>
                                <th style={{ padding: 9, fontWeight: 700, color: "#475569" }}>Student</th>
                                <th style={{ padding: 9, fontWeight: 700, color: "#475569" }}>Student ID</th>
                                <th style={{ padding: 9, fontWeight: 700, color: "#475569" }}>Attempt</th>
                                <th style={{ padding: 9, fontWeight: 700, color: "#475569" }}>Status</th>
                                <th style={{ padding: 9, fontWeight: 700, color: "#475569" }}>Score</th>
                                <th style={{ padding: 9, fontWeight: 700, color: "#475569" }}>Accuracy</th>
                              </tr>
                            </thead>
                            <tbody>
                              {attemptsModal.attempts.map((a) => (
                                <tr key={a.id} style={{ borderTop: "1px solid #f1f5f9" }}>
                                  <td style={{ padding: 9, fontWeight: 600, color: "#0f172a" }}>
                                    {a.student_name || "Student"}
                                    {a.student_email && <div style={{ fontSize: 11, color: "#64748b", fontWeight: 400 }}>{a.student_email}</div>}
                                  </td>
                                  <td style={{ padding: 9, fontFamily: "monospace", fontSize: 12 }}>{a.student_id || "-"}</td>
                                  <td style={{ padding: 9 }}>#{a.attempt_number || 1}</td>
                                  <td style={{ padding: 9 }}>
                                    <span style={{
                                      fontSize: 11,
                                      fontWeight: 700,
                                      padding: "2px 8px",
                                      borderRadius: 999,
                                      background: a.status === "submitted" ? "#dcfce7" : "#fef3c7",
                                      color: a.status === "submitted" ? "#15803d" : "#b45309",
                                      textTransform: "capitalize",
                                    }}>
                                      {a.status === "submitted" ? "Submitted" : "Live"}
                                    </span>
                                  </td>
                                  <td style={{ padding: 9, fontWeight: 700 }}>
                                    {a.status === "submitted" ? `${a.score} / ${a.max_marks}` : "-"}
                                  </td>
                                  <td style={{ padding: 9 }}>
                                    {a.status === "submitted" ? `${a.accuracy_pct}%` : "-"}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    </div>
                  </div>
                )}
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
                        checked={Boolean(testDetail.test.published_to_mentors)}
                        onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, published_to_mentors: e.target.checked } }))}
                      />
                      Publish to Mentor Dashboard
                    </label>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={Boolean(testDetail.test.is_published)}
                        onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, is_published: e.target.checked } }))}
                      />
                      Publish Directly to Student Dashboard
                    </label>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={testDetail.test.require_access_code !== false}
                        onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, require_access_code: e.target.checked } }))}
                      />
                      Require Access Code to Start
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

                  {/* Quick Inline Mentor Approval & Access Code Generator for This Test */}
                  {(() => {
                    const selectedMentor = mentors.find((m) => m.id === inlineCodeForm.mentor_id) || null;
                    const testCodes = codes.filter((c) => c.test_id === testDetail.test.id);
                    return (
                      <div style={{ padding: 14, borderRadius: 9, background: "#f8fafc", border: "1px solid #bfdbfe", display: "flex", flexDirection: "column", gap: 12 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                          <div>
                            <div style={{ fontWeight: 800, fontSize: 14, color: "#0f2447", display: "flex", alignItems: "center", gap: 7 }}>
                              <KeyRound size={15} color="#1d4ed8" /> Mentor Approval &amp; Confidential Test Code Release
                            </div>
                            <div style={{ fontSize: 12, color: "#475569", marginTop: 2 }}>
                              Approve a mentor&apos;s upload permission and generate a test code for that mentor. The mentor picks which students receive the test and shares the code with them to start.
                            </div>
                          </div>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, alignItems: "end" }}>
                          <div>
                            <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Select Mentor</label>
                            <select
                              style={INPUT}
                              value={inlineCodeForm.mentor_id}
                              onChange={(e) => setInlineCodeForm((prev) => ({ ...prev, mentor_id: e.target.value, student_id: "" }))}
                            >
                              <option value="">Any Approved Mentor</option>
                              {mentors.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name} ({m.cbtUploadApproved ? "Approved ✓" : "Pending"})
                                </option>
                              ))}
                            </select>
                          </div>

                          {selectedMentor && (
                            <div>
                              <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569", display: "block", marginBottom: 4 }}>
                                Mentor Upload Permission
                              </label>
                              <button
                                type="button"
                                style={{
                                  ...BTN,
                                  width: "100%",
                                  background: selectedMentor.cbtUploadApproved ? "#dcfce7" : "#15803d",
                                  color: selectedMentor.cbtUploadApproved ? "#15803d" : "#ffffff",
                                  borderColor: selectedMentor.cbtUploadApproved ? "#86efac" : "#15803d",
                                }}
                                onClick={() => handleToggleMentorApproval(selectedMentor)}
                              >
                                <UserCheck size={14} />
                                {selectedMentor.cbtUploadApproved ? "Approved (Click to Revoke)" : "Give Mentor Approval"}
                              </button>
                            </div>
                          )}

                          <div>
                            <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Custom Code (Optional)</label>
                            <input
                              style={INPUT}
                              placeholder="Auto e.g. MN-XXXXXX"
                              value={inlineCodeForm.code}
                              onChange={(e) => setInlineCodeForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                            />
                          </div>

                          <div>
                            <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Max Uses</label>
                            <input
                              type="number"
                              min={1}
                              style={INPUT}
                              value={inlineCodeForm.max_uses}
                              onChange={(e) => setInlineCodeForm((prev) => ({ ...prev, max_uses: Number(e.target.value) }))}
                            />
                          </div>

                          <div>
                            <button
                              type="button"
                              style={{ ...BTN, width: "100%", background: "#1d4ed8", color: "#ffffff", borderColor: "#1d4ed8", padding: "9px 12px" }}
                              disabled={creatingInlineCode}
                              onClick={handleCreateInlineTestCode}
                            >
                              <KeyRound size={14} /> {creatingInlineCode ? "Generating..." : "Generate Test Code"}
                            </button>
                          </div>
                        </div>

                        {testCodes.length > 0 && (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                            {testCodes.map((c) => (
                              <div
                                key={c.id}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 8,
                                  padding: "6px 10px",
                                  borderRadius: 8,
                                  background: "#ffffff",
                                  border: "1px solid #cbd5e1",
                                  fontSize: 12,
                                }}
                              >
                                <strong style={{ fontFamily: "monospace", fontSize: 13, color: "#0f2447" }}>{c.code}</strong>
                                <span style={{ color: "#64748b" }}>
                                  {c.mentor_name || "Any"} · {c.used_count}/{c.max_uses}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => copyText(c.code)}
                                  style={{ border: "none", background: "none", cursor: "pointer", color: "#2563eb", padding: 0, display: "inline-flex", alignItems: "center", gap: 3, fontWeight: 700 }}
                                  title="Copy confidential code"
                                >
                                  {copiedCode === c.code ? <Check size={13} /> : <Copy size={13} />}
                                  <span>{copiedCode === c.code ? "Copied" : "Copy"}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleCodeActive(c)}
                                  style={{ border: "none", background: "none", cursor: "pointer", color: c.is_active ? "#15803d" : "#dc2626", fontWeight: 700, padding: 0 }}
                                >
                                  {c.is_active ? "Active" : "Revoked"}
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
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
          TAB 3: MENTOR APPROVAL & SPECIFIC MENTOR/STUDENT ACCESS CODES
         ══════════════════════════════════════════════════════════════════ */}
      {subTab === "codes" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={CARD}>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10, display: "flex", alignItems: "center", gap: 8 }}>
              <UserCheck size={17} color="#1d4ed8" /> Step 1: Approve Mentors to Upload &amp; Release Tests
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ background: "#f8fafc", textAlign: "left" }}>
                    <th style={{ padding: 9 }}>Mentor</th>
                    <th style={{ padding: 9 }}>Email / College</th>
                    <th style={{ padding: 9 }}>Assigned Students</th>
                    <th style={{ padding: 9 }}>CBT Upload Permission</th>
                    <th style={{ padding: 9 }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {mentors.map((m) => (
                    <tr key={m.id} style={{ borderTop: "1px solid #f1f5f9" }}>
                      <td style={{ padding: 9, fontWeight: 700 }}>{m.name}</td>
                      <td style={{ padding: 9, color: "#475569" }}>{m.email} {m.college ? `(${m.college})` : ""}</td>
                      <td style={{ padding: 9 }}>{m.studentsCount} students</td>
                      <td style={{ padding: 9 }}>
                        <span style={{ padding: "3px 8px", borderRadius: 4, fontSize: 11.5, fontWeight: 700, background: m.cbtUploadApproved ? "#dcfce7" : "#fef3c7", color: m.cbtUploadApproved ? "#15803d" : "#92400e" }}>
                          {m.cbtUploadApproved ? "APPROVED" : "PENDING APPROVAL"}
                        </span>
                      </td>
                      <td style={{ padding: 9 }}>
                        <button
                          type="button"
                          style={{
                            ...BTN,
                            background: m.cbtUploadApproved ? "#fff" : "#15803d",
                            color: m.cbtUploadApproved ? "#dc2626" : "#fff",
                            borderColor: m.cbtUploadApproved ? "#fecaca" : "#15803d",
                          }}
                          onClick={() => handleToggleMentorApproval(m)}
                        >
                          {m.cbtUploadApproved ? "Revoke Permission" : "Approve Mentor"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Step 2: Generate Specific Code for Mentor (Mentor uploads -> shares SAME code with student) */}
          <form onSubmit={handleCreateCode} style={CARD}>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4 }}>
              Step 2: Generate Specific Mentor / Student Test Code
            </div>
            <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "#64748b" }}>
              Give this code to the approved Mentor. The Mentor enters it in their dashboard to upload the test to their students, and gives the same code to students to unlock the exam.
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700 }}>Test *</label>
                <select required style={INPUT} value={codeForm.test_id} onChange={(e) => setCodeForm({ ...codeForm, test_id: e.target.value })}>
                  <option value="">Select test...</option>
                  {tests.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700 }}>Assign to Mentor</label>
                <select style={INPUT} value={codeForm.mentor_id} onChange={(e) => setCodeForm({ ...codeForm, mentor_id: e.target.value, student_id: "" })}>
                  <option value="">Any Approved Mentor</option>
                  {mentors.map((m) => <option key={m.id} value={m.id}>{m.name} {m.cbtUploadApproved ? "✓" : "(Unapproved)"}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700 }}>Custom Code (Optional)</label>
                <input style={INPUT} placeholder="Auto e.g. MN-XXXXXX" value={codeForm.code} onChange={(e) => setCodeForm({ ...codeForm, code: e.target.value.toUpperCase() })} />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700 }}>Max Student Uses</label>
                <input type="number" min={1} style={INPUT} value={codeForm.max_uses} onChange={(e) => setCodeForm({ ...codeForm, max_uses: Number(e.target.value) })} />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700 }}>Expires (Hours)</label>
                <input type="number" min={1} style={INPUT} value={codeForm.expires_in_hours} onChange={(e) => setCodeForm({ ...codeForm, expires_in_hours: e.target.value })} />
              </div>
            </div>
            <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end" }}>
              <button type="submit" style={{ ...BTN, background: "#1d4ed8", color: "#fff", borderColor: "#1d4ed8" }} disabled={creatingCode}>
                {creatingCode ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
                {creatingCode ? "Generating..." : "Generate Test Access Code"}
              </button>
            </div>
          </form>

          {/* Issued Codes Table */}
          <div style={CARD}>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>All Issued Test Access Codes</div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: "#f8fafc", textAlign: "left" }}>
                    <th style={{ padding: 9 }}>Code</th>
                    <th style={{ padding: 9 }}>Test</th>
                    <th style={{ padding: 9 }}>Mentor</th>
                    <th style={{ padding: 9 }}>Mentor Uploaded?</th>
                    <th style={{ padding: 9 }}>Student Uses</th>
                    <th style={{ padding: 9 }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {codes.map((c) => (
                    <tr key={c.id} style={{ borderTop: "1px solid #f1f5f9" }}>
                      <td style={{ padding: 9, fontWeight: 800, fontFamily: "monospace", fontSize: 13.5 }}>
                        {c.code}{" "}
                        <button type="button" onClick={() => copyText(c.code)} style={{ border: "none", background: "none", cursor: "pointer", color: "#2563eb" }} title="Copy code">
                          {copiedCode === c.code ? <Check size={13} /> : <Copy size={13} />}
                        </button>
                      </td>
                      <td style={{ padding: 9 }}>{c.test_title}</td>
                      <td style={{ padding: 9 }}>{c.mentor_name || (c.created_by_role === "mentor" ? c.created_by_name : "Any")}</td>
                      <td style={{ padding: 9 }}>
                        {c.mentor_uploaded_at ? (
                          <span style={{ color: "#15803d", fontWeight: 700 }}>Uploaded ✓</span>
                        ) : (
                          <span style={{ color: "#64748b" }}>Awaiting mentor upload</span>
                        )}
                      </td>
                      <td style={{ padding: 9 }}>{c.used_count} / {c.max_uses} {c.student_id ? `(${c.student_id})` : ""}</td>
                      <td style={{ padding: 9 }}>
                        <button
                          type="button"
                          style={{ ...BTN, padding: "4px 9px", fontSize: 11.5 }}
                          onClick={() => handleToggleCodeActive(c)}
                        >
                          {c.is_active ? "Active (Revoke)" : "Revoked (Activate)"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB 4: LIVE ISSUE REPORTS INBOX (Fix Question + Extra Time)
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
      {zoomImage?.url && (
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
        </div>
      )}
    </div>
  );
}
