import express from "express";
import Enrollment from "../models/Enrollment.js";
import {
  requireMentor,
  requirePasswordChanged,
  resolveAssignedStudent,
} from "../middleware/mentor.js";
import { query, withTransaction } from "../cbt/db.js";
import { formatDurationParts } from "../cbt/evaluator.js";
import {
  hydrateQuestionsWithSignedUrls,
} from "../cbt/storage.js";

const router = express.Router();
router.use(requireMentor, requirePasswordChanged);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(v) {
  return UUID_RE.test(String(v || "").trim());
}

// Only admin-approved mentors can upload/create CBT tests, questions, diagrams, and test codes.
function requireCbtUploadApproval(req, res, next) {
  if (!req.mentor?.cbtUploadApproved) {
    return res.status(403).json({
      error: "Admin approval is required before you can upload CBT tests or generate access codes.",
      code: "CBT_APPROVAL_REQUIRED",
    });
  }
  next();
}

async function resolveHierarchyIds(client, { subject, chapter, topic }) {
  let sId = null;
  let cId = null;
  let tId = null;
  const sName = String(subject || "").trim();
  const cName = String(chapter || "").trim();
  const tName = String(topic || "").trim();

  if (sName) {
    const subRes = await client.query(
      `INSERT INTO cbt_subjects (name) VALUES ($1)
       ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [sName]
    );
    sId = subRes.rows[0]?.id || null;
  }
  if (sId && cName) {
    const chRes = await client.query(
      `INSERT INTO cbt_chapters (subject_id, name) VALUES ($1, $2)
       ON CONFLICT (subject_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [sId, cName]
    );
    cId = chRes.rows[0]?.id || null;
  }
  if (cId && tName) {
    const tpRes = await client.query(
      `INSERT INTO cbt_topics (chapter_id, name) VALUES ($1, $2)
       ON CONFLICT (chapter_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [cId, tName]
    );
    tId = tpRes.rows[0]?.id || null;
  }
  return { subjectId: sId, chapterId: cId, topicId: tId };
}

// Helper: resolve this mentor's assigned active paid students
async function getMentorAssignedStudentMap(mentor) {
  const rawSids = [...new Set(
    (mentor?.students || []).map((s) => String(s || "").trim().toUpperCase()).filter(Boolean)
  )];
  if (!rawSids.length) return { sids: [], bySid: new Map() };

  const enrs = await Enrollment.find({
    status: "paid",
    studentId: { $in: rawSids },
  })
    .select("studentId name email plan accessStatus")
    .sort({ createdAt: -1 })
    .lean();

  const bySid = new Map();
  for (const e of enrs) {
    const sid = String(e.studentId || "").trim().toUpperCase();
    if (sid && !bySid.has(sid)) {
      bySid.set(sid, {
        studentId: sid,
        name: e.name || sid,
        plan: e.plan || "",
        accessStatus: e.accessStatus === "revoked" ? "revoked" : "active",
      });
    }
  }
  return { sids: [...bySid.keys()], bySid };
}

async function urlToDataUrl(url) {
  if (!url) return "";
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const r = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!r.ok) return "";
    const mime = r.headers.get("content-type") || "image/png";
    const buf = Buffer.from(await r.arrayBuffer());
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return "";
  }
}

async function attachEmbeddedDataUrls(questions) {
  const urls = new Set();
  for (const q of questions) {
    if (q.prompt_image_signed_url) urls.add(q.prompt_image_signed_url);
    if (Array.isArray(q.prompt_images)) {
      for (const im of q.prompt_images) if (im?.signed_url) urls.add(im.signed_url);
    }
    if (Array.isArray(q.options)) {
      for (const op of q.options) if (op?.signed_url) urls.add(op.signed_url);
    }
  }

  const urlList = [...urls];
  const dataMap = new Map();
  const BATCH = 8;
  for (let i = 0; i < urlList.length; i += BATCH) {
    const chunk = urlList.slice(i, i + BATCH);
    const results = await Promise.all(chunk.map(async (u) => [u, await urlToDataUrl(u)]));
    for (const [u, d] of results) if (d) dataMap.set(u, d);
  }

  return questions.map((q) => ({
    ...q,
    prompt_image_data_url: q.prompt_image_signed_url ? (dataMap.get(q.prompt_image_signed_url) || "") : "",
    prompt_images: Array.isArray(q.prompt_images)
      ? q.prompt_images.map((im) => ({
          ...im,
          data_url: im?.signed_url ? (dataMap.get(im.signed_url) || "") : "",
        }))
      : [],
    options: Array.isArray(q.options)
      ? q.options.map((op) => ({
          ...op,
          data_url: op?.signed_url ? (dataMap.get(op.signed_url) || "") : "",
        }))
      : [],
  }));
}

// ── Mentor Question Papers (Tests Admin Uploaded & Assigned to This Mentor's Students) ──
router.get("/tests", async (req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    const { sids, bySid } = await getMentorAssignedStudentMap(req.mentor);
    if (!sids.length) return res.json({ tests: [] });

    const r = await query(
      `SELECT t.id, t.title, t.batch_plan, t.category, t.exam_mode, t.subject, t.chapter,
              t.duration_minutes, t.total_marks, t.is_published, t.approval_status, t.created_at,
              (SELECT COUNT(*)::int FROM cbt_test_questions tq WHERE tq.test_id = t.id) AS question_count,
              COALESCE(
                json_agg(
                  DISTINCT jsonb_build_object(
                    'student_id', UPPER(ta.student_id),
                    'status', ta.status,
                    'assigned_at', ta.created_at
                  )
                ) FILTER (WHERE ta.id IS NOT NULL),
                '[]'::json
              ) AS assigned_rows
       FROM cbt_tests t
       JOIN cbt_test_assignments ta
         ON ta.test_id = t.id
        AND UPPER(ta.student_id) = ANY($1::text[])
       WHERE t.is_published = TRUE
         AND t.approval_status = 'approved'
       GROUP BY t.id
       ORDER BY MAX(ta.created_at) DESC, t.created_at DESC`,
      [sids]
    );

    const tests = r.rows.map((row) => {
      const seenSids = new Set();
      const assignedStudents = [];
      for (const ar of Array.isArray(row.assigned_rows) ? row.assigned_rows : []) {
        const sid = String(ar.student_id || "").toUpperCase();
        if (!sid || seenSids.has(sid)) continue;
        seenSids.add(sid);
        const info = bySid.get(sid);
        assignedStudents.push({
          student_id: sid,
          student_name: info?.name || sid,
          batch_plan: info?.plan || "",
          status: ar.status || "assigned",
          assigned_at: ar.assigned_at,
        });
      }
      const { assigned_rows, ...rest } = row;
      return { ...rest, assigned_students: assignedStudents };
    });

    res.json({ tests });
  } catch (e) {
    console.error("[cbtMentor/tests]", e.message);
    res.status(500).json({ error: "Failed to load assigned question papers" });
  }
});

router.get("/tests/:testId/paper", async (req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    const { testId } = req.params;
    if (!isUuid(testId)) return res.status(400).json({ error: "Invalid test id" });

    const { sids, bySid } = await getMentorAssignedStudentMap(req.mentor);
    if (!sids.length) {
      return res.status(403).json({ error: "This test is not assigned to any of your students." });
    }

    const accessRes = await query(
      `SELECT t.*,
              json_agg(DISTINCT UPPER(ta.student_id)) AS assigned_sids
       FROM cbt_tests t
       JOIN cbt_test_assignments ta
         ON ta.test_id = t.id
        AND UPPER(ta.student_id) = ANY($2::text[])
       WHERE t.id = $1
         AND t.is_published = TRUE
         AND t.approval_status = 'approved'
       GROUP BY t.id`,
      [testId, sids]
    );

    if (!accessRes.rows.length) {
      return res.status(403).json({ error: "This test is not assigned to any of your students." });
    }

    const testRow = accessRes.rows[0];
    const assignedStudents = (testRow.assigned_sids || []).map((sid) => {
      const info = bySid.get(String(sid).toUpperCase());
      return { student_id: sid, student_name: info?.name || sid, batch_plan: info?.plan || "" };
    });

    const [secRes, qRes] = await Promise.all([
      query(`SELECT * FROM cbt_sections WHERE test_id = $1 ORDER BY sort_order, name`, [testId]),
      query(
        `SELECT tq.qno, tq.section_id,
                COALESCE(tq.marks_correct, q.marks_correct) AS marks_correct,
                COALESCE(tq.marks_wrong, q.marks_wrong) AS marks_wrong,
                COALESCE(tq.partial_marking, q.partial_marking) AS partial_marking,
                q.id, q.subject, q.chapter, q.topic, q.difficulty, q.question_type,
                q.prompt_latex, q.prompt_image_url, q.prompt_images, q.options,
                q.correct_answer
         FROM cbt_test_questions tq
         JOIN cbt_questions q ON q.id = tq.question_id
         WHERE tq.test_id = $1
         ORDER BY tq.qno ASC`,
        [testId]
      ),
    ]);

    let questions = await hydrateQuestionsWithSignedUrls(qRes.rows, { includeSolution: false });
    if (req.query.embed === "1") {
      questions = await attachEmbeddedDataUrls(questions);
    }

    const { assigned_sids, ...cleanTest } = testRow;
    res.json({
      test: cleanTest,
      sections: secRes.rows,
      questions,
      assigned_students: assignedStudents,
    });
  } catch (e) {
    console.error("[cbtMentor/tests/paper]", e.message);
    res.status(500).json({ error: "Failed to load question paper" });
  }
});

// Lightweight fallback proxy for Supabase CBT diagram images if browser CORS blocks direct fetch during PDF export
router.get("/asset-proxy", async (req, res) => {
  try {
    const rawUrl = String(req.query.url || "").trim();
    if (!rawUrl) return res.status(400).json({ error: "Missing asset url" });

    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return res.status(400).json({ error: "Invalid asset url" });
    }

    const supabaseBase = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
    let allowedOrigin = "";
    try {
      if (supabaseBase) allowedOrigin = new URL(supabaseBase).origin;
    } catch {}

    const isAllowed =
      parsed.protocol === "https:" &&
      ((allowedOrigin && parsed.origin === allowedOrigin) ||
        parsed.hostname.endsWith(".supabase.co") ||
        parsed.hostname === "res.cloudinary.com");

    if (!isAllowed) {
      return res.status(403).json({ error: "Asset origin not permitted" });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const upstream = await fetch(parsed.toString(), { signal: controller.signal });
    clearTimeout(timer);

    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: "Asset fetch failed" });
    }

    const mime = String(upstream.headers.get("content-type") || "image/png").split(";")[0].trim();
    if (!mime.startsWith("image/")) {
      return res.status(415).json({ error: "Unsupported asset content type" });
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > 5 * 1024 * 1024) {
      return res.status(413).json({ error: "Asset too large" });
    }

    res.set("Content-Type", mime);
    res.set("Cache-Control", "private, max-age=300");
    return res.send(buf);
  } catch (e) {
    if (e?.name === "AbortError") {
      return res.status(504).json({ error: "Asset proxy timed out" });
    }
    return res.status(500).json({ error: "Failed to load asset" });
  }
});

// ── Assigned Mentee CBT Analytics, Assignments & Review ──────────────────────
router.get("/students/:studentId/overview", async (req, res) => {
  try {
    const enr = await resolveAssignedStudent(req.mentor, req.params.studentId);
    if (!enr) return res.status(404).json({ error: "Student not found" });

    const candidateEmails = Array.isArray(enr.candidateEmails) && enr.candidateEmails.length
      ? enr.candidateEmails
      : [enr.email.toLowerCase()];
    const sid = enr.studentId;

    const [attemptsRes, topicsRes, mistakeRes, assignmentsRes] = await Promise.all([
      query(
        `SELECT a.id, a.test_id, a.attempt_number, t.title AS test_title, t.category, t.exam_mode, a.score, a.max_marks,
                a.accuracy_pct, a.percentile, a.cohort_rank, a.correct_count, a.wrong_count,
                a.skipped_count, a.time_spent_seconds, a.submitted_at, a.mentor_feedback, a.reviewed_at
         FROM cbt_attempts a
         JOIN cbt_tests t ON t.id = a.test_id
         WHERE a.status = 'submitted'
           AND (UPPER(a.student_id) = UPPER($1) OR (a.student_id = '' AND LOWER(a.student_email) = ANY($2::text[])))
         ORDER BY a.submitted_at DESC
         LIMIT 25`,
        [sid, candidateEmails]
      ),
      query(
        `SELECT * FROM cbt_student_topic_stats
         WHERE student_id = $1
         ORDER BY accuracy_pct ASC, total_questions DESC`,
        [sid]
      ),
      query(
        `SELECT subject, topic, mistake_tag, entry_reason, severity, review_status, repeat_mistake_count
         FROM cbt_mistake_notebook
         WHERE student_id = $1 AND review_status <> 'mastered'
         ORDER BY repeat_mistake_count DESC, updated_at DESC
         LIMIT 25`,
        [sid]
      ),
      query(
        `SELECT a.*, t.title AS test_title, t.exam_mode, t.total_marks
         FROM cbt_test_assignments a
         JOIN cbt_tests t ON t.id = a.test_id
         WHERE UPPER(a.student_id) = UPPER($1)
         ORDER BY a.created_at DESC
         LIMIT 20`,
        [sid]
      ),
    ]);

    res.json({
      student: { studentId: enr.studentId, name: enr.name, plan: enr.plan },
      attempts: attemptsRes.rows,
      topics: topicsRes.rows,
      activeMistakes: mistakeRes.rows,
      assignments: assignmentsRes.rows,
    });
  } catch (e) {
    console.error("[cbtMentor/student/overview]", e.message);
    res.status(500).json({ error: "Failed to load student CBT overview" });
  }
});

router.get("/students/:studentId/attempts/:attemptId", async (req, res) => {
  try {
    const { studentId, attemptId } = req.params;
    if (!isUuid(attemptId)) return res.status(400).json({ error: "Invalid attempt id" });

    const enr = await resolveAssignedStudent(req.mentor, studentId);
    if (!enr) return res.status(404).json({ error: "Student not found" });

    const candidateEmails = Array.isArray(enr.candidateEmails) && enr.candidateEmails.length
      ? enr.candidateEmails
      : [enr.email.toLowerCase()];

    const attRes = await query(
      `SELECT a.*, t.title AS test_title, t.category, t.exam_mode, t.duration_minutes,
              t.avg_score AS test_avg_score, t.top_score AS test_top_score,
              t.total_attempts_count AS test_total_attempts
       FROM cbt_attempts a
       JOIN cbt_tests t ON t.id = a.test_id
       WHERE a.id = $1 AND a.status = 'submitted' AND (UPPER(a.student_id) = UPPER($2) OR LOWER(a.student_email) = ANY($3::text[]))`,
      [attemptId, enr.studentId, candidateEmails]
    );
    if (!attRes.rows.length) return res.status(404).json({ error: "Submitted attempt not found" });
    const attempt = attRes.rows[0];

    const [qRes, ansRes, topicStatsRes] = await Promise.all([
      query(
        `SELECT tq.qno, tq.section_id,
                COALESCE(tq.marks_correct, q.marks_correct) AS marks_correct,
                COALESCE(tq.marks_wrong, q.marks_wrong) AS marks_wrong,
                COALESCE(tq.ideal_time_seconds, q.ideal_time_seconds) AS ideal_time_seconds,
                q.*
         FROM cbt_test_questions tq
         JOIN cbt_questions q ON q.id = tq.question_id
         WHERE tq.test_id = $1
         ORDER BY tq.qno ASC`,
        [attempt.test_id]
      ),
      query(`SELECT * FROM cbt_attempt_answers WHERE attempt_id = $1`, [attemptId]),
      query(
        `SELECT * FROM cbt_attempt_topic_stats WHERE attempt_id = $1 ORDER BY accuracy_pct ASC`,
        [attemptId]
      ),
    ]);

    const signed = await hydrateQuestionsWithSignedUrls(qRes.rows, { includeSolution: true });
    const ansMap = new Map(ansRes.rows.map((a) => [String(a.question_id), a]));

    res.json({
      attempt: {
        ...attempt,
        total_time_parts: formatDurationParts(attempt.time_spent_seconds),
      },
      topicStats: topicStatsRes.rows.map((ts) => ({
        ...ts,
        total_time_parts: formatDurationParts(ts.total_time_seconds),
        avg_time_formatted: formatDurationParts(ts.avg_time_seconds).formatted,
      })),
      review: signed.map((q) => {
        const ans = ansMap.get(String(q.id));
        return {
          ...q,
          attempt_answer: ans
            ? {
                ...ans,
                time_formatted: formatDurationParts(ans.time_spent_seconds).formatted,
                time_parts: formatDurationParts(ans.time_spent_seconds),
              }
            : null,
        };
      }),
    });
  } catch (e) {
    console.error("[cbtMentor/attempt/detail]", e.message);
    res.status(500).json({ error: "Failed to load attempt review" });
  }
});

router.patch("/students/:studentId/attempts/:attemptId/review", async (req, res) => {
  try {
    const { studentId, attemptId } = req.params;
    if (!isUuid(attemptId)) return res.status(400).json({ error: "Invalid attempt id" });

    const enr = await resolveAssignedStudent(req.mentor, studentId);
    if (!enr) return res.status(404).json({ error: "Student not found" });

    const mentorFeedback = String(req.body?.mentor_feedback ?? "").slice(0, 3000);
    const remarks = Array.isArray(req.body?.question_remarks) ? req.body.question_remarks : [];

    const candidateEmails = Array.isArray(enr.candidateEmails) && enr.candidateEmails.length
      ? enr.candidateEmails
      : [enr.email.toLowerCase()];

    const out = await withTransaction(async (client) => {
      const attRes = await client.query(
        `UPDATE cbt_attempts
         SET mentor_feedback = $1,
             reviewed_by_mentor_id = $2,
             reviewed_at = NOW()
         WHERE id = $3 AND status = 'submitted' AND (UPPER(student_id) = UPPER($4) OR LOWER(student_email) = ANY($5::text[]))
         RETURNING id, user_id, mentor_feedback, reviewed_by_mentor_id, reviewed_at`,
        [mentorFeedback, String(req.mentor._id), attemptId, enr.studentId, candidateEmails]
      );
      if (!attRes.rows.length) return null;
      const attempt = attRes.rows[0];

      for (const item of remarks) {
        if (!isUuid(item?.question_id)) continue;
        const txt = String(item.mentor_remark || "").slice(0, 1000);
        await client.query(
          `UPDATE cbt_attempt_answers
           SET mentor_remark = $1, updated_at = NOW()
           WHERE attempt_id = $2 AND question_id = $3`,
          [txt, attemptId, item.question_id]
        );
        await client.query(
          `UPDATE cbt_mistake_notebook
           SET mentor_remark = $1, updated_at = NOW()
           WHERE user_id = $2 AND question_id = $3`,
          [txt, attempt.user_id, item.question_id]
        );
      }

      return attempt;
    });

    if (!out) return res.status(404).json({ error: "Submitted attempt not found" });
    res.json({ attempt: out });
  } catch (e) {
    console.error("[cbtMentor/review]", e.message);
    res.status(500).json({ error: "Failed to save mentor review" });
  }
});

export default router;
