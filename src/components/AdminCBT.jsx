import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Edit3,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  X,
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
  apiCbtAdminMentors,
  apiCbtAdminQuestions,
  apiCbtAdminRegradeTest,
  apiCbtAdminReports,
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
  { value: "mentor-jee-2027", label: "JEE 2027 Mentorship" },
  { value: "mentor-jee-2027-jan", label: "JEE Main Jan 2027 Support" },
  { value: "mentor-jee-2026", label: "JEE 2026 Mentorship" },
  { value: "mentor-neet", label: "NEET Mentorship" },
  { value: "all", label: "All Mentorship Batches" },
];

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

function emptyQuestionDraft(subject = "Physics") {
  return {
    id: null,
    subject,
    chapter: "",
    topic: "",
    difficulty: "moderate",
    question_type: "single",
    prompt_latex: "",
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

export default function AdminCBT({ adminToken }) {
  const [subTab, setSubTab] = useState("tests"); // tests | bank | codes | reports
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState({ type: "", text: "" });

  // Core Data
  const [taxonomy, setTaxonomy] = useState({ subjects: [], chapters: [], topics: [] });
  const [tests, setTests] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [mentors, setMentors] = useState([]);
  const [codes, setCodes] = useState([]);
  const [reports, setReports] = useState([]);
  const [reportFilter, setReportFilter] = useState("open");

  // Bank Filters
  const [bankFilter, setBankFilter] = useState({ subject: "", chapter: "", topic: "", difficulty: "", q: "" });

  // Test Creation & Active Test Detail
  const [newTestForm, setNewTestForm] = useState({
    title: "",
    batch_plan: "mentor-jee-2027",
    category: "full",
    exam_mode: "jee_main",
    subject: "Physics, Chemistry, Mathematics",
    chapter: "Full Syllabus",
    duration_minutes: 180,
    total_marks: 300,
    instructions:
      "1. The clock will be set at the server. Countdown timer displays remaining time.\n2. Answered & Marked for Review responses will be evaluated.\n3. Use Report Issue inside any question if you spot a typo or diagram error.",
    require_access_code: true,
    is_published: false,
  });
  const [showNewTestForm, setShowNewTestForm] = useState(false);
  const [selectedTestId, setSelectedTestId] = useState("");
  const [testDetail, setTestDetail] = useState(null); // { test, sections, questions }
  const [sectionsDraft, setSectionsDraft] = useState([
    { tempKey: "Physics", name: "Physics", sort_order: 1, marks_correct: 4, marks_wrong: -1, partial_marking: false },
    { tempKey: "Chemistry", name: "Chemistry", sort_order: 2, marks_correct: 4, marks_wrong: -1, partial_marking: false },
    { tempKey: "Mathematics", name: "Mathematics", sort_order: 3, marks_correct: 4, marks_wrong: -1, partial_marking: false },
  ]);
  const [paperItems, setPaperItems] = useState([]); // [{ question_id, question, sectionKey, qno, marks_correct, marks_wrong }]
  const [savingTest, setSavingTest] = useState(false);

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
  const [extraMinByReport, setExtraMinByReport] = useState({});
  const [resolveNoteByReport, setResolveNoteByReport] = useState({});

  const notify = (type, text) => {
    setBanner({ type, text });
    if (type === "ok") setTimeout(() => setBanner({ type: "", text: "" }), 4500);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [taxRes, tRes, qRes, mRes, cRes, rRes] = await Promise.all([
        apiCbtAdminTaxonomy(adminToken),
        apiCbtAdminTests(adminToken),
        apiCbtAdminQuestions(adminToken, { limit: 100 }),
        apiCbtAdminMentors(adminToken),
        apiCbtAdminCodes(adminToken),
        apiCbtAdminReports(adminToken, reportFilter),
      ]);
      setTaxonomy(taxRes);
      setTests(tRes.tests || []);
      setQuestions(qRes.questions || []);
      setMentors(mRes.mentors || []);
      setCodes(cRes.codes || []);
      setReports(rRes.reports || []);

      if (!selectedTestId && tRes.tests?.[0]?.id) {
        setSelectedTestId(tRes.tests[0].id);
      }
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

  const loadTestDetail = useCallback(
    async (tid) => {
      if (!tid) {
        setTestDetail(null);
        return;
      }
      try {
        const d = await apiCbtAdminTestDetail(adminToken, tid);
        setTestDetail(d);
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
          setSectionsDraft([
            { tempKey: "Physics", name: "Physics", sort_order: 1, marks_correct: 4, marks_wrong: -1, partial_marking: false },
            { tempKey: "Chemistry", name: "Chemistry", sort_order: 2, marks_correct: 4, marks_wrong: -1, partial_marking: false },
            { tempKey: "Mathematics", name: "Mathematics", sort_order: 3, marks_correct: 4, marks_wrong: -1, partial_marking: false },
          ]);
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
    if (selectedTestId) loadTestDetail(selectedTestId);
  }, [selectedTestId, loadTestDetail]);

  const reloadQuestions = async () => {
    const res = await apiCbtAdminQuestions(adminToken, { ...bankFilter, limit: 100 });
    setQuestions(res.questions || []);
  };

  // Filtered Chapter-Wise Question Bank
  const filteredBankQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (bankFilter.subject && q.subject !== bankFilter.subject) return false;
      if (bankFilter.chapter && q.chapter !== bankFilter.chapter) return false;
      if (bankFilter.topic && q.topic !== bankFilter.topic) return false;
      if (bankFilter.difficulty && q.difficulty !== bankFilter.difficulty) return false;
      if (bankFilter.q.trim()) {
        const needle = bankFilter.q.trim().toLowerCase();
        const hay = `${q.prompt_latex} ${q.topic} ${q.chapter} ${q.question_source}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [questions, bankFilter]);

  const paperQuestionIds = useMemo(() => new Set(paperItems.map((p) => p.question_id)), [paperItems]);

  const paperTotalMarks = useMemo(
    () => paperItems.reduce((acc, p) => acc + Number(p.marks_correct ?? p.question?.marks_correct ?? 4), 0),
    [paperItems]
  );

  // ── Create Test (Initial Window) ─────────────────────────────────────────
  const handleCreateTest = async (e) => {
    e.preventDefault();
    setSavingTest(true);
    try {
      const res = await apiCbtAdminCreateTest(adminToken, newTestForm);
      notify("ok", `Created test "${res.test.title}". Now pick questions from the Question Bank below.`);
      setShowNewTestForm(false);
      setTests((prev) => [res.test, ...prev]);
      setSelectedTestId(res.test.id);
      setCodeForm((prev) => ({ ...prev, test_id: res.test.id }));
    } catch (err) {
      notify("err", err?.message || "Could not create test");
    } finally {
      setSavingTest(false);
    }
  };

  const handleSaveInitialWindow = async () => {
    if (!testDetail?.test) return;
    setSavingTest(true);
    try {
      const t = testDetail.test;
      const res = await apiCbtAdminUpdateTest(adminToken, t.id, {
        title: t.title,
        batch_plan: t.batch_plan,
        category: t.category,
        exam_mode: t.exam_mode,
        subject: t.subject,
        chapter: t.chapter,
        duration_minutes: t.duration_minutes,
        total_marks: t.total_marks,
        instructions: t.instructions,
        require_access_code: t.require_access_code,
        is_published: t.is_published,
      });
      setTestDetail((prev) => ({ ...prev, test: res.test }));
      setTests((prev) => prev.map((x) => (x.id === res.test.id ? { ...x, ...res.test } : x)));
      notify("ok", "Initial window settings saved & synced.");
    } catch (err) {
      notify("err", err?.message || "Failed to save test settings");
    } finally {
      setSavingTest(false);
    }
  };

  // Toggle question in/out of active test paper
  const toggleQuestionInPaper = (q) => {
    if (paperQuestionIds.has(q.id)) {
      setPaperItems((prev) =>
        prev.filter((p) => p.question_id !== q.id).map((p, i) => ({ ...p, qno: i + 1 }))
      );
    } else {
      setPaperItems((prev) => [
        ...prev,
        {
          question_id: q.id,
          question: q,
          sectionKey: q.subject || sectionsDraft[0]?.name || "Physics",
          qno: prev.length + 1,
          marks_correct: q.marks_correct,
          marks_wrong: q.marks_wrong,
          partial_marking: Boolean(q.partial_marking),
        },
      ]);
    }
  };

  const movePaperItem = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= paperItems.length) return;
    const copy = [...paperItems];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setPaperItems(copy.map((p, i) => ({ ...p, qno: i + 1 })));
  };

  const handleSavePaper = async () => {
    if (!testDetail?.test?.id) return;
    setSavingTest(true);
    try {
      const res = await apiCbtAdminAssembleTest(adminToken, testDetail.test.id, {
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
      await loadTestDetail(testDetail.test.id);
      await loadAll();
      notify("ok", `Test paper saved (${res.questionCount} questions, ${res.totalMarks} marks).`);
    } catch (err) {
      notify("err", err?.message || "Failed to assemble paper");
    } finally {
      setSavingTest(false);
    }
  };

  // ── Question Bank Editor & Supabase Diagram Uploads ──────────────────────
  const openEditQuestion = (q) => {
    const opts = [0, 1, 2, 3].map((i) => {
      const key = String.fromCharCode(65 + i);
      const found = (q.options || []).find((o) => String(o.key || "").toUpperCase() === key);
      return found
        ? { key, text: found.text || "", image_path: found.image_path || null, signed_url: found.signed_url || "" }
        : { key, text: "", image_path: null, signed_url: "" };
    });
    setQDraft({
      id: q.id,
      subject: q.subject || "Physics",
      chapter: q.chapter || "",
      topic: q.topic || "",
      difficulty: q.difficulty || "moderate",
      question_type: q.question_type || "single",
      prompt_latex: q.prompt_latex || "",
      prompt_images: Array.isArray(q.prompt_images) ? q.prompt_images : [],
      options: opts,
      correct_answer: q.correct_answer ?? "A",
      marks_correct: q.marks_correct ?? 4,
      marks_wrong: q.marks_wrong ?? -1,
      partial_marking: Boolean(q.partial_marking),
      ideal_time_seconds: q.ideal_time_seconds ?? 90,
      solution_latex: q.solution_latex || "",
      solution_images: Array.isArray(q.solution_images) ? q.solution_images : [],
      question_source: q.question_source || "",
      regradeSubmitted: false,
    });
    setSubTab("bank");
  };

  const handleUploadDiagram = async (file, role, optionKey = "") => {
    if (!file || !qDraft) return;
    setUploadingRole(`${role}:${optionKey}`);
    try {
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
    } catch (err) {
      notify("err", err?.message || "Diagram upload failed");
    } finally {
      setUploadingRole("");
    }
  };

  const handleSaveQuestion = async (e) => {
    e.preventDefault();
    if (!qDraft) return;
    setSavingQ(true);
    try {
      const payload = {
        subject: qDraft.subject,
        chapter: qDraft.chapter,
        topic: qDraft.topic,
        difficulty: qDraft.difficulty,
        question_type: qDraft.question_type,
        prompt_latex: qDraft.prompt_latex,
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
          `Question updated & synced live to active student tests.${res.regradedCount ? ` Regraded ${res.regradedCount} submitted attempts.` : ""}`
        );
      } else {
        await apiCbtAdminCreateQuestion(adminToken, payload);
        notify("ok", "Question added to Chapter-wise Question Bank.");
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

  // ── Codes & Mentor Approval ──────────────────────────────────────────────
  const handleToggleMentorApproval = async (m) => {
    try {
      const res = await apiCbtAdminApproveMentor(adminToken, m.id, !m.cbtUploadApproved);
      setMentors((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...res.mentor } : x)));
      notify("ok", `${m.name} CBT upload permission ${res.mentor.cbtUploadApproved ? "APPROVED" : "REVOKED"}.`);
    } catch (err) {
      notify("err", err?.message || "Failed to update mentor approval");
    }
  };

  const handleCreateCode = async (e) => {
    e.preventDefault();
    if (!codeForm.test_id) return notify("err", "Select a test first");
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
          TAB 1: INITIAL WINDOW + TEST PAPER BUILDER (Pick From Bank)
         ══════════════════════════════════════════════════════════════════ */}
      {subTab === "tests" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ ...CARD, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", flex: 1 }}>
              <label style={{ fontSize: 12.5, fontWeight: 700, color: "#475569" }}>Active Test:</label>
              <select
                value={selectedTestId}
                onChange={(e) => setSelectedTestId(e.target.value)}
                style={{ ...INPUT, maxWidth: 380, fontWeight: 700 }}
              >
                <option value="">-- Select a Test --</option>
                {tests.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.duration_minutes}m · {t.question_count} Qs · {t.total_marks}m){t.is_published ? " [LIVE]" : " [DRAFT]"}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              style={{ ...BTN, background: "#ff693d", color: "#fff", borderColor: "#ff693d" }}
              onClick={() => setShowNewTestForm((v) => !v)}
            >
              <Plus size={15} /> Create New Test &amp; Initial Window
            </button>
          </div>

          {showNewTestForm && (
            <form onSubmit={handleCreateTest} style={{ ...CARD, borderColor: "#93c5fd", background: "#f8fafc", display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>New Test — Initial Window Configuration</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Test Title *</label>
                  <input required style={INPUT} value={newTestForm.title} onChange={(e) => setNewTestForm({ ...newTestForm, title: e.target.value })} placeholder="e.g. JEE Main Full Test - 01" />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Batch Plan</label>
                  <select style={INPUT} value={newTestForm.batch_plan} onChange={(e) => setNewTestForm({ ...newTestForm, batch_plan: e.target.value })}>
                    {BATCH_PLANS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Category</label>
                  <select style={INPUT} value={newTestForm.category} onChange={(e) => setNewTestForm({ ...newTestForm, category: e.target.value })}>
                    <option value="full">Full Test</option>
                    <option value="weekly">Weekly Test</option>
                    <option value="daily">Daily Practice</option>
                    <option value="chapter">Chapter Test</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Exam Mode</label>
                  <select style={INPUT} value={newTestForm.exam_mode} onChange={(e) => setNewTestForm({ ...newTestForm, exam_mode: e.target.value })}>
                    <option value="jee_main">JEE Main</option>
                    <option value="jee_advanced">JEE Advanced</option>
                    <option value="chapter">Chapter-wise</option>
                    <option value="custom">Custom Marking</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Total Timing (Minutes)</label>
                  <input type="number" min={1} max={600} style={INPUT} value={newTestForm.duration_minutes} onChange={(e) => setNewTestForm({ ...newTestForm, duration_minutes: Number(e.target.value) })} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Total Marks</label>
                  <input type="number" min={1} style={INPUT} value={newTestForm.total_marks} onChange={(e) => setNewTestForm({ ...newTestForm, total_marks: Number(e.target.value) })} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Subjects / Syllabus Label</label>
                  <input style={INPUT} value={newTestForm.subject} onChange={(e) => setNewTestForm({ ...newTestForm, subject: e.target.value })} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Topics Covered</label>
                  <input style={INPUT} value={newTestForm.chapter} onChange={(e) => setNewTestForm({ ...newTestForm, chapter: e.target.value })} />
                </div>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700 }}>Pre-Exam Instructions (Shown on Student Initial Window)</label>
                <textarea rows={3} style={INPUT} value={newTestForm.instructions} onChange={(e) => setNewTestForm({ ...newTestForm, instructions: e.target.value })} />
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13, fontWeight: 600 }}>
                  <input type="checkbox" checked={newTestForm.require_access_code} onChange={(e) => setNewTestForm({ ...newTestForm, require_access_code: e.target.checked })} />
                  Require Specific Access Code (from Mentor/Admin) to Start
                </label>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" style={BTN} onClick={() => setShowNewTestForm(false)}>Cancel</button>
                  <button type="submit" style={{ ...BTN, background: "#1d4ed8", color: "#fff", borderColor: "#1d4ed8" }} disabled={savingTest}>
                    {savingTest ? "Creating..." : "Create Test"}
                  </button>
                </div>
              </div>
            </form>
          )}

          {testDetail?.test && (
            <>
              {/* Edit Initial Window Settings */}
              <div style={CARD}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>
                    Initial Window Settings — {testDetail.test.title}
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      style={BTN}
                      onClick={() => apiCbtAdminRegradeTest(adminToken, testDetail.test.id).then((r) => notify("ok", `Regraded ${r.regradedCount} submitted attempts.`))}
                    >
                      Re-evaluate Submitted Attempts
                    </button>
                    <button
                      type="button"
                      style={{ ...BTN, background: "#15803d", color: "#fff", borderColor: "#15803d" }}
                      onClick={handleSaveInitialWindow}
                      disabled={savingTest}
                    >
                      Save Initial Window
                    </button>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Title</label>
                    <input style={INPUT} value={testDetail.test.title} onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, title: e.target.value } }))} />
                  </div>
                  <div>
                    <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Batch Plan</label>
                    <select style={INPUT} value={testDetail.test.batch_plan} onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, batch_plan: e.target.value } }))}>
                      {BATCH_PLANS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Duration (Minutes)</label>
                    <input type="number" style={INPUT} value={testDetail.test.duration_minutes} onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, duration_minutes: Number(e.target.value) } }))} />
                  </div>
                  <div>
                    <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Total Marks</label>
                    <input type="number" style={INPUT} value={testDetail.test.total_marks} onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, total_marks: Number(e.target.value) } }))} />
                  </div>
                  <div>
                    <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Topics Label</label>
                    <input style={INPUT} value={testDetail.test.chapter || ""} onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, chapter: e.target.value } }))} />
                  </div>
                </div>

                <div style={{ marginTop: 10 }}>
                  <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>Pre-Exam Instructions</label>
                  <textarea rows={2} style={INPUT} value={testDetail.test.instructions || ""} onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, instructions: e.target.value } }))} />
                </div>

                <div style={{ marginTop: 10, display: "flex", gap: 18, flexWrap: "wrap", fontSize: 13, fontWeight: 600 }}>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <input type="checkbox" checked={Boolean(testDetail.test.is_published)} onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, is_published: e.target.checked } }))} />
                    Published to Student Dashboard (when uploaded with Mentor Code or directly)
                  </label>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <input type="checkbox" checked={testDetail.test.require_access_code !== false} onChange={(e) => setTestDetail((p) => ({ ...p, test: { ...p.test, require_access_code: e.target.checked } }))} />
                    Require Access Code to Start
                  </label>
                </div>
              </div>

              {/* Section Marking & Assembled Paper */}
              <div style={CARD}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 15 }}>
                      Assembled Test Paper ({paperItems.length} Questions · Calculated Total Marks: {paperTotalMarks})
                    </div>
                    <div style={{ fontSize: 12, color: "#64748b" }}>
                      Configure section marking schemes and pick chapter-wise questions below.
                    </div>
                  </div>
                  <button
                    type="button"
                    style={{ ...BTN, background: "#1d4ed8", color: "#fff", borderColor: "#1d4ed8" }}
                    onClick={handleSavePaper}
                    disabled={savingTest}
                  >
                    {savingTest ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                    Save &amp; Sync Test Paper
                  </button>
                </div>

                {/* Sections Strip */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginBottom: 14 }}>
                  {sectionsDraft.map((sec, idx) => (
                    <div key={sec.tempKey || idx} style={{ padding: 10, border: "1px solid #e2e8f0", borderRadius: 8, background: "#f8fafc", fontSize: 12 }}>
                      <input
                        style={{ ...INPUT, fontWeight: 700, marginBottom: 6 }}
                        value={sec.name}
                        onChange={(e) =>
                          setSectionsDraft((prev) => prev.map((s, i) => (i === idx ? { ...s, name: e.target.value, tempKey: e.target.value } : s)))
                        }
                      />
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <span>+</span>
                        <input
                          type="number"
                          style={{ ...INPUT, width: 58, padding: "4px 6px" }}
                          value={sec.marks_correct}
                          onChange={(e) =>
                            setSectionsDraft((prev) => prev.map((s, i) => (i === idx ? { ...s, marks_correct: Number(e.target.value) } : s)))
                          }
                        />
                        <span>/</span>
                        <input
                          type="number"
                          style={{ ...INPUT, width: 58, padding: "4px 6px" }}
                          value={sec.marks_wrong}
                          onChange={(e) =>
                            setSectionsDraft((prev) => prev.map((s, i) => (i === idx ? { ...s, marks_wrong: Number(e.target.value) } : s)))
                          }
                        />
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <input
                            type="checkbox"
                            checked={sec.partial_marking}
                            onChange={(e) =>
                              setSectionsDraft((prev) => prev.map((s, i) => (i === idx ? { ...s, partial_marking: e.target.checked } : s)))
                            }
                          />
                          Partial
                        </label>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Selected Paper Questions */}
                {paperItems.length === 0 ? (
                  <div style={{ padding: 18, border: "1px dashed #cbd5e1", borderRadius: 8, textAlign: "center", color: "#64748b", fontSize: 13 }}>
                    No questions added to this test yet. Click <strong>"+ Add to Test"</strong> in the Chapter-wise Question Bank right below!
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 320, overflowY: "auto" }}>
                    {paperItems.map((item, idx) => (
                      <div
                        key={item.question_id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          padding: "9px 12px",
                          border: "1px solid #e2e8f0",
                          borderRadius: 7,
                          background: "#ffffff",
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 220 }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: "#1d4ed8" }}>
                            Q{idx + 1} · {item.question?.subject} → {item.question?.chapter || "General"} → {item.question?.topic || "General"} ({item.question?.question_type})
                          </div>
                          <div style={{ fontSize: 12.5, color: "#334155", marginTop: 2 }}>
                            <MathText text={(item.question?.prompt_latex || "").slice(0, 140)} />
                          </div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <select
                            style={{ ...INPUT, width: 130, padding: "5px 8px", fontSize: 12 }}
                            value={item.sectionKey}
                            onChange={(e) =>
                              setPaperItems((prev) => prev.map((p, i) => (i === idx ? { ...p, sectionKey: e.target.value } : p)))
                            }
                          >
                            {sectionsDraft.map((s) => (
                              <option key={s.name} value={s.name}>{s.name}</option>
                            ))}
                          </select>
                          <button type="button" style={{ ...BTN, padding: "5px 7px" }} onClick={() => movePaperItem(idx, -1)}><ArrowUp size={13} /></button>
                          <button type="button" style={{ ...BTN, padding: "5px 7px" }} onClick={() => movePaperItem(idx, 1)}><ArrowDown size={13} /></button>
                          <button type="button" style={{ ...BTN, padding: "5px 9px", color: "#dc2626", borderColor: "#fecaca" }} onClick={() => toggleQuestionInPaper(item.question || { id: item.question_id })}>
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Pick Chapter-Wise Questions from Database */}
              <div style={CARD}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>
                    Chapter-Wise Question Bank (Pick to Add / Remove)
                  </div>
                  <button
                    type="button"
                    style={{ ...BTN, background: "#0f172a", color: "#fff" }}
                    onClick={() => { setQDraft(emptyQuestionDraft(bankFilter.subject || "Physics")); setSubTab("bank"); }}
                  >
                    <Plus size={14} /> New Bank Question
                  </button>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8, marginBottom: 12 }}>
                  <select style={INPUT} value={bankFilter.subject} onChange={(e) => setBankFilter({ ...bankFilter, subject: e.target.value, chapter: "", topic: "" })}>
                    <option value="">All Subjects</option>
                    {taxonomy.subjects.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
                  </select>
                  <select style={INPUT} value={bankFilter.chapter} onChange={(e) => setBankFilter({ ...bankFilter, chapter: e.target.value, topic: "" })}>
                    <option value="">All Chapters</option>
                    {availableChapters.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                  </select>
                  <select style={INPUT} value={bankFilter.topic} onChange={(e) => setBankFilter({ ...bankFilter, topic: e.target.value })}>
                    <option value="">All Topics</option>
                    {availableTopics.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
                  </select>
                  <input style={INPUT} placeholder="Search question text..." value={bankFilter.q} onChange={(e) => setBankFilter({ ...bankFilter, q: e.target.value })} />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 380, overflowY: "auto" }}>
                  {filteredBankQuestions.map((q) => {
                    const added = paperQuestionIds.has(q.id);
                    return (
                      <div
                        key={q.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          padding: "10px 12px",
                          border: `1px solid ${added ? "#86efac" : "#e2e8f0"}`,
                          background: added ? "#f0fdf4" : "#ffffff",
                          borderRadius: 7,
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 200 }}>
                          <div style={{ fontSize: 11.5, fontWeight: 700, color: "#475569" }}>
                            {q.subject} · {q.chapter || "General"} · {q.topic || "General"} · <span style={{ textTransform: "uppercase" }}>{q.difficulty}</span> · +{q.marks_correct}/{q.marks_wrong}
                          </div>
                          <div style={{ fontSize: 13, color: "#0f172a", marginTop: 3 }}>
                            <MathText text={(q.prompt_latex || "").slice(0, 180)} />
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button type="button" style={BTN} onClick={() => openEditQuestion(q)}><Edit3 size={13} /> Edit</button>
                          <button
                            type="button"
                            style={{
                              ...BTN,
                              background: added ? "#15803d" : "#1d4ed8",
                              color: "#ffffff",
                              borderColor: added ? "#15803d" : "#1d4ed8",
                            }}
                            onClick={() => toggleQuestionInPaper(q)}
                          >
                            {added ? "Added ✓" : "+ Add to Test"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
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
            <div style={{ fontWeight: 800, fontSize: 16 }}>Chapter-Wise Question Bank ({filteredBankQuestions.length})</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input style={{ ...INPUT, width: 150 }} placeholder="New Chapter..." value={newChapName} onChange={(e) => setNewChapName(e.target.value)} />
              <button type="button" style={BTN} onClick={handleAddChapter}>+ Chapter</button>
              <input style={{ ...INPUT, width: 150 }} placeholder="New Topic..." value={newTopicName} onChange={(e) => setNewTopicName(e.target.value)} />
              <button type="button" style={BTN} onClick={handleAddTopic}>+ Topic</button>
              <button type="button" style={{ ...BTN, background: "#1d4ed8", color: "#fff", borderColor: "#1d4ed8" }} onClick={() => setQDraft(emptyQuestionDraft("Physics"))}>
                <Plus size={14} /> Add Question
              </button>
            </div>
          </div>

          {qDraft && (
            <form onSubmit={handleSaveQuestion} style={{ ...CARD, borderColor: "#93c5fd", background: "#f8fafc", display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ fontWeight: 800, fontSize: 15 }}>{qDraft.id ? "Edit Question (Live Syncs Active Tests)" : "Create New Bank Question"}</div>
                <button type="button" onClick={() => setQDraft(null)} style={{ background: "none", border: "none", cursor: "pointer" }}><X size={18} /></button>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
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

              {/* Prompt + Live KaTeX Preview */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Question Prompt (Supports LaTeX $...$)</label>
                  <textarea rows={4} style={INPUT} value={qDraft.prompt_latex} onChange={(e) => setQDraft({ ...qDraft, prompt_latex: e.target.value })} placeholder="Find the electric flux through..." />
                  <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <label style={{ ...BTN, cursor: "pointer" }}>
                      <Upload size={13} /> {uploadingRole === "prompt:" ? "Uploading..." : "Upload Question Diagram"}
                      <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => handleUploadDiagram(e.target.files?.[0], "prompt")} />
                    </label>
                    {qDraft.prompt_images.map((img, i) => (
                      <div key={i} style={{ display: "inline-flex", alignItems: "center", gap: 4, border: "1px solid #cbd5e1", padding: 3, borderRadius: 5, background: "#fff" }}>
                        {img.signed_url && <img src={img.signed_url} alt="Prompt" style={{ height: 34, width: 34, objectFit: "cover" }} />}
                        <button type="button" onClick={() => setQDraft((p) => ({ ...p, prompt_images: p.prompt_images.filter((_, j) => j !== i) }))} style={{ border: "none", background: "none", cursor: "pointer", color: "#dc2626" }}><X size={13} /></button>
                      </div>
                    ))}
                  </div>
                </div>
                <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 7, padding: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", marginBottom: 6 }}>LIVE KATEX PREVIEW</div>
                  <MathText text={qDraft.prompt_latex || "Type LaTeX like $E = mc^2$ on the left..."} />
                </div>
              </div>

              {/* Options or Numerical Answer */}
              {qDraft.question_type === "numerical" ? (
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Correct Numerical Answer</label>
                  <input style={{ ...INPUT, maxWidth: 260 }} value={String(qDraft.correct_answer ?? "")} onChange={(e) => setQDraft({ ...qDraft, correct_answer: e.target.value })} placeholder="e.g. 42 or 3.14" />
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  {qDraft.options.map((opt) => (
                    <div key={opt.key} style={{ background: "#fff", padding: 10, borderRadius: 7, border: "1px solid #e2e8f0", display: "flex", flexDirection: "column", gap: 6 }}>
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
                        placeholder={`Option ${opt.key} text / LaTeX`}
                      />
                      <label style={{ ...BTN, padding: "4px 8px", fontSize: 11.5, width: "fit-content" }}>
                        <Upload size={12} /> {uploadingRole === `option:${opt.key}` ? "Uploading..." : opt.image_path ? "Change Diagram" : "Option Diagram"}
                        <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => handleUploadDiagram(e.target.files?.[0], "option", opt.key)} />
                      </label>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <label style={{ fontSize: 12, fontWeight: 700 }}>Detailed Solution (LaTeX + optional diagram)</label>
                <textarea rows={2} style={INPUT} value={qDraft.solution_latex} onChange={(e) => setQDraft({ ...qDraft, solution_latex: e.target.value })} />
                <div style={{ marginTop: 6, display: "flex", gap: 8, alignItems: "center" }}>
                  <label style={{ ...BTN, padding: "5px 10px", fontSize: 12 }}>
                    <Upload size={12} /> Upload Solution Diagram
                    <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => handleUploadDiagram(e.target.files?.[0], "solution")} />
                  </label>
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
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8, marginBottom: 12 }}>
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
              <input style={INPUT} placeholder="Search..." value={bankFilter.q} onChange={(e) => setBankFilter({ ...bankFilter, q: e.target.value })} />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {filteredBankQuestions.map((q) => (
                <div key={q.id} style={{ padding: 12, border: "1px solid #e2e8f0", borderRadius: 8, display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#1d4ed8" }}>
                      {q.subject} → {q.chapter || "General"} → {q.topic || "General"} · Rev #{q.revision || 1}
                    </div>
                    <div style={{ fontSize: 13.5, marginTop: 3 }}>
                      <MathText text={(q.prompt_latex || "").slice(0, 220)} />
                    </div>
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
              ))}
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
                <select style={INPUT} value={codeForm.mentor_id} onChange={(e) => setCodeForm({ ...codeForm, mentor_id: e.target.value })}>
                  <option value="">Any Approved Mentor</option>
                  {mentors.map((m) => <option key={m.id} value={m.id}>{m.name} {m.cbtUploadApproved ? "✓" : "(Unapproved)"}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700 }}>Student ID (Optional)</label>
                <input style={INPUT} placeholder="Blank = Any mentee" value={codeForm.student_id} onChange={(e) => setCodeForm({ ...codeForm, student_id: e.target.value.toUpperCase() })} />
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
              <button type="submit" style={{ ...BTN, background: "#1d4ed8", color: "#fff", borderColor: "#1d4ed8" }}>
                <KeyRound size={14} /> Generate Test Access Code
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
                          onClick={() => apiCbtAdminUpdateCode(adminToken, c.id, { is_active: !c.is_active }).then(loadAll)}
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
    </div>
  );
}
