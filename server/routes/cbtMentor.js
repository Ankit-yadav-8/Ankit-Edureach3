import express from "express";
import {
  requireMentor,
  requirePasswordChanged,
  resolveAssignedStudent,
} from "../middleware/mentor.js";
import { query, withTransaction } from "../cbt/db.js";
import { generateAccessCode } from "../cbt/alerts.js";
import { areBatchPlansCompatible } from "../cbt/batches.js";
import { formatDurationParts } from "../cbt/evaluator.js";
import {
  buildAssetPath,
  getBucketName,
  hydrateQuestionsWithSignedUrls,
  uploadImageBase64,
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

// ── Mentor CBT Approval Status & Taxonomy ────────────────────────────────────
router.get("/status", async (req, res) => {
  res.json({
    mentorId: String(req.mentor._id),
    name: req.mentor.name,
    cbtUploadApproved: Boolean(req.mentor.cbtUploadApproved),
    cbtApprovedAt: req.mentor.cbtApprovedAt || null,
  });
});

router.get("/taxonomy", async (_req, res) => {
  try {
    const [subs, chs, tps] = await Promise.all([
      query(`SELECT id, name, sort_order FROM cbt_subjects ORDER BY sort_order, name`),
      query(`SELECT id, subject_id, name, class_level, sort_order FROM cbt_chapters ORDER BY sort_order, name`),
      query(`SELECT id, chapter_id, name, sort_order FROM cbt_topics ORDER BY sort_order, name`),
    ]);
    res.json({ subjects: subs.rows, chapters: chs.rows, topics: tps.rows });
  } catch (e) {
    console.error("[cbtMentor/taxonomy]", e.message);
    res.status(500).json({ error: "Failed to load taxonomy" });
  }
});

// ── Approved Mentor: Upload Diagrams, Create Questions & Upload Tests ────────
router.post("/assets/upload", requireCbtUploadApproval, async (req, res) => {
  try {
    const {
      dataUrl,
      base64,
      mimeType,
      subject = "general",
      questionId = "bank",
      role = "prompt",
      optionKey = "",
    } = req.body || {};
    const payload = dataUrl || base64;
    if (!payload) return res.status(400).json({ error: "Missing image dataUrl or base64" });

    const dataMimeMatch = String(payload).match(/^data:([^;]+);base64,/i);
    const resolvedMime = mimeType || dataMimeMatch?.[1] || "image/webp";
    const storagePath = buildAssetPath({ subject, questionId, role, optionKey, mimeType: resolvedMime });

    const uploaded = await uploadImageBase64({
      dataUrlOrBase64: payload,
      storagePath,
      mimeType: resolvedMime,
    });
    res.status(201).json(uploaded);
  } catch (e) {
    console.error("[cbtMentor/assets/upload]", e.message);
    res.status(400).json({ error: e.message || "Failed to upload diagram" });
  }
});

router.post("/questions", requireCbtUploadApproval, async (req, res) => {
  try {
    const body = req.body || {};
    if (body.correct_answer === undefined || body.correct_answer === null) {
      return res.status(400).json({ error: "correct_answer is required" });
    }
    const promptImages = Array.isArray(body.prompt_images) ? body.prompt_images : [];
    const solutionImages = Array.isArray(body.solution_images) ? body.solution_images : [];
    const options = Array.isArray(body.options) ? body.options : [];
    const bucket = getBucketName();

    const created = await withTransaction(async (client) => {
      const ids = await resolveHierarchyIds(client, {
        subject: body.subject || "Physics",
        chapter: body.chapter || "",
        topic: body.topic || "",
      });
      const ins = await client.query(
        `INSERT INTO cbt_questions
           (subject_id, chapter_id, topic_id, subject, chapter, topic, difficulty, question_type,
            prompt_latex, prompt_image_url, prompt_images, options, correct_answer,
            marks_correct, marks_wrong, partial_marking, ideal_time_seconds,
            solution_latex, solution_image_url, solution_images, wrong_answer_explanations,
            question_source, source_year, created_by_role, created_by_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
                 $9, $10, $11::jsonb, $12::jsonb, $13::jsonb,
                 $14, $15, $16, $17,
                 $18, $19, $20::jsonb, $21::jsonb,
                 $22, $23, 'mentor', $24)
         RETURNING *`,
        [
          ids.subjectId,
          ids.chapterId,
          ids.topicId,
          String(body.subject || "Physics").trim(),
          String(body.chapter || "").trim(),
          String(body.topic || "").trim(),
          ["easy", "moderate", "hard"].includes(body.difficulty) ? body.difficulty : "moderate",
          ["single", "multi", "numerical", "custom"].includes(body.question_type) ? body.question_type : "single",
          String(body.prompt_latex || ""),
          String(body.prompt_image_url || ""),
          JSON.stringify(promptImages),
          JSON.stringify(options),
          JSON.stringify(body.correct_answer),
          Number(body.marks_correct ?? 4),
          Number(body.marks_wrong ?? -1),
          Boolean(body.partial_marking),
          Math.max(15, Number(body.ideal_time_seconds || 90)),
          String(body.solution_latex || ""),
          String(body.solution_image_url || ""),
          JSON.stringify(solutionImages),
          JSON.stringify(body.wrong_answer_explanations || {}),
          String(body.question_source || `Mentor: ${req.mentor.name}`).trim(),
          body.source_year ? Number(body.source_year) : null,
          String(req.mentor._id),
        ]
      );
      const q = ins.rows[0];
      for (let i = 0; i < promptImages.length; i += 1) {
        if (!promptImages[i]?.path) continue;
        await client.query(
          `INSERT INTO cbt_question_assets (question_id, asset_role, storage_bucket, storage_path, sort_order)
           VALUES ($1, 'prompt', $2, $3, $4)`,
          [q.id, bucket, promptImages[i].path, i + 1]
        );
      }
      for (let i = 0; i < solutionImages.length; i += 1) {
        if (!solutionImages[i]?.path) continue;
        await client.query(
          `INSERT INTO cbt_question_assets (question_id, asset_role, storage_bucket, storage_path, sort_order)
           VALUES ($1, 'solution', $2, $3, $4)`,
          [q.id, bucket, solutionImages[i].path, i + 1]
        );
      }
      return q;
    });

    const [hydrated] = await hydrateQuestionsWithSignedUrls([created], { includeSolution: true });
    res.status(201).json({ question: hydrated });
  } catch (e) {
    console.error("[cbtMentor/questions/create]", e.message);
    res.status(400).json({ error: e.message || "Failed to create question" });
  }
});

router.get("/tests", async (req, res) => {
  try {
    const plan = String(req.query.plan || "").trim();
    const r = await query(
      `SELECT id, title, batch_plan, category, exam_mode, subject, chapter, duration_minutes,
              total_marks, is_published, published_to_mentors, approval_status, require_access_code, created_by_role,
              created_by_id, created_by_name, revision,
              (SELECT COUNT(*)::int FROM cbt_test_questions tq WHERE tq.test_id = cbt_tests.id) AS question_count
       FROM cbt_tests
       WHERE ($1 = '' OR batch_plan = $1)
         AND (
           ((published_to_mentors = TRUE OR is_published = TRUE) AND approval_status = 'approved')
           OR (created_by_role = 'mentor' AND created_by_id = $2)
         )
       ORDER BY created_at DESC`,
      [plan, String(req.mentor._id)]
    );
    res.json({ tests: r.rows });
  } catch (e) {
    console.error("[cbtMentor/tests]", e.message);
    res.status(500).json({ error: "Failed to load tests" });
  }
});

router.post("/tests", requireCbtUploadApproval, async (req, res) => {
  try {
    const b = req.body || {};
    if (!String(b.title || "").trim()) return res.status(400).json({ error: "Test title is required" });

    const r = await query(
      `INSERT INTO cbt_tests
         (title, batch_plan, category, exam_mode, subject, chapter,
          duration_minutes, total_marks, instructions, is_published,
          created_by_role, created_by_id, created_by_name,
          approval_status, approved_by, approved_at, require_access_code)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'mentor', $11, $12, 'approved', 'admin-preapproved', NOW(), $13)
       RETURNING *`,
      [
        String(b.title).trim(),
        String(b.batch_plan || "mentor-jee-2027").trim(),
        ["daily", "weekly", "full", "chapter"].includes(b.category) ? b.category : "weekly",
        ["jee_main", "jee_advanced", "chapter", "custom"].includes(b.exam_mode) ? b.exam_mode : "jee_main",
        String(b.subject || "").trim(),
        String(b.chapter || "").trim(),
        Math.min(600, Math.max(1, Number(b.duration_minutes || 180))),
        Number(b.total_marks || 300),
        String(b.instructions || ""),
        b.is_published !== undefined ? Boolean(b.is_published) : true,
        String(req.mentor._id),
        String(req.mentor.name || "Mentor"),
        b.require_access_code !== undefined ? Boolean(b.require_access_code) : true,
      ]
    );
    res.status(201).json({ test: r.rows[0] });
  } catch (e) {
    console.error("[cbtMentor/tests/create]", e.message);
    res.status(400).json({ error: e.message || "Failed to create test" });
  }
});

router.put("/tests/:id/questions", requireCbtUploadApproval, async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid test id" });
    const { sections = [], items = [] } = req.body || {};

    const result = await withTransaction(async (client) => {
      const testRes = await client.query(
        `SELECT id, created_by_role, created_by_id FROM cbt_tests WHERE id = $1`,
        [id]
      );
      if (!testRes.rows.length) return { error: 404 };
      const t = testRes.rows[0];
      if (t.created_by_role !== "mentor" || t.created_by_id !== String(req.mentor._id)) {
        return { error: 403 };
      }

      await client.query(`DELETE FROM cbt_test_questions WHERE test_id = $1`, [id]);
      await client.query(`DELETE FROM cbt_sections WHERE test_id = $1`, [id]);

      const secMap = new Map();
      for (let i = 0; i < sections.length; i += 1) {
        const s = sections[i];
        const secIns = await client.query(
          `INSERT INTO cbt_sections (test_id, name, sort_order, marks_correct, marks_wrong, partial_marking)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
          [
            id,
            String(s.name || `Section ${i + 1}`).trim(),
            Number(s.sort_order ?? i + 1),
            Number(s.marks_correct ?? 4),
            Number(s.marks_wrong ?? -1),
            Boolean(s.partial_marking),
          ]
        );
        if (s.tempKey) secMap.set(String(s.tempKey), secIns.rows[0].id);
        secMap.set(secIns.rows[0].name.toLowerCase(), secIns.rows[0].id);
      }

      let totalMarks = 0;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (!isUuid(item.question_id)) throw new Error(`Invalid question_id at index ${i}`);
        const secId = isUuid(item.section_id)
          ? item.section_id
          : secMap.get(String(item.sectionKey || item.sectionName || "").toLowerCase()) || null;
        const qRow = await client.query(`SELECT marks_correct FROM cbt_questions WHERE id = $1`, [item.question_id]);
        if (!qRow.rows.length) throw new Error(`Question not found: ${item.question_id}`);
        totalMarks += Number(item.marks_correct ?? qRow.rows[0].marks_correct ?? 4);

        await client.query(
          `INSERT INTO cbt_test_questions
             (test_id, section_id, question_id, qno, marks_correct, marks_wrong, partial_marking, ideal_time_seconds)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            id,
            secId,
            item.question_id,
            Number(item.qno || i + 1),
            item.marks_correct != null ? Number(item.marks_correct) : null,
            item.marks_wrong != null ? Number(item.marks_wrong) : null,
            item.partial_marking != null ? Boolean(item.partial_marking) : null,
            item.ideal_time_seconds != null ? Number(item.ideal_time_seconds) : null,
          ]
        );
      }

      await client.query(
        `UPDATE cbt_tests SET total_marks = $1, revision = revision + 1, updated_at = NOW() WHERE id = $2`,
        [totalMarks, id]
      );
      return { questionCount: items.length, totalMarks };
    });

    if (result.error === 404) return res.status(404).json({ error: "Test not found" });
    if (result.error === 403) return res.status(403).json({ error: "You can only edit tests you uploaded" });
    res.json(result);
  } catch (e) {
    console.error("[cbtMentor/tests/assemble]", e.message);
    res.status(400).json({ error: e.message || "Failed to assemble test questions" });
  }
});

// ── Test Access Codes (View Admin-Assigned / Own Codes + Upload Test Using Code)
router.get("/codes", async (req, res) => {
  try {
    const mentorId = String(req.mentor._id);
    const r = await query(
      `SELECT c.*, t.title AS test_title, t.batch_plan, t.duration_minutes, t.total_marks,
              t.is_published, t.approval_status, t.category, t.exam_mode,
              (SELECT COUNT(*)::int FROM cbt_test_questions tq WHERE tq.test_id = t.id) AS question_count,
              (SELECT COUNT(DISTINCT a.user_id)::int FROM cbt_attempts a WHERE a.access_code_id = c.id) AS unique_students_count
       FROM cbt_test_codes c
       JOIN cbt_tests t ON t.id = c.test_id
       WHERE (
         (c.mentor_id = $1 AND c.mentor_uploaded_at IS NOT NULL)
         OR (c.created_by_role = 'mentor' AND c.created_by_id = $1)
       )
       ORDER BY c.created_at DESC
       LIMIT 100`,
      [mentorId]
    );
    res.json({ codes: r.rows });
  } catch (e) {
    console.error("[cbtMentor/codes/list]", e.message);
    res.status(500).json({ error: "Failed to load test access codes" });
  }
});

// Approved mentor enters the specific code created by Admin to upload/release that
// test to their students' dashboard; the student uses the exact same code to attend.
router.post("/codes/upload-test", requireCbtUploadApproval, async (req, res) => {
  try {
    const rawCode = String(req.body?.code || "").trim().toUpperCase();
    if (!rawCode) return res.status(400).json({ error: "Enter the test upload code given by Admin" });

    const mentorId = String(req.mentor._id);
    const mentorName = String(req.mentor.name || "Mentor");
    const hasExplicitSelection = Array.isArray(req.body?.student_ids);
    const requestedSids = hasExplicitSelection
      ? req.body.student_ids.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
      : (req.mentor.students || []).map((s) => String(s).trim().toUpperCase()).filter(Boolean);

    if (hasExplicitSelection && requestedSids.length === 0) {
      return res.status(400).json({ error: "Please select at least one student to give this test to." });
    }

    const resolvedStudents = [];
    for (const sid of requestedSids) {
      const enr = await resolveAssignedStudent(req.mentor, sid);
      if (enr) resolvedStudents.push(enr);
    }

    const out = await withTransaction(async (client) => {
      const codeRes = await client.query(
        `SELECT c.*, t.title AS test_title, t.batch_plan AS test_batch_plan, t.duration_minutes, t.total_marks
         FROM cbt_test_codes c
         JOIN cbt_tests t ON t.id = c.test_id
         WHERE UPPER(c.code) = $1
           AND c.is_active = TRUE
           AND (c.expires_at IS NULL OR c.expires_at > NOW())
           AND (c.mentor_id = '' OR c.mentor_id = $2)
         ORDER BY c.created_at DESC
         LIMIT 1
         FOR UPDATE`,
        [rawCode, mentorId]
      );
      if (!codeRes.rows.length) return null;
      const codeRow = codeRes.rows[0];

      // Mark test published/approved and stamp mentor_uploaded_at on the code
      await client.query(
        `UPDATE cbt_tests
         SET is_published = TRUE, approval_status = 'approved', updated_at = NOW()
         WHERE id = $1`,
        [codeRow.test_id]
      );

      const updCode = await client.query(
        `UPDATE cbt_test_codes
         SET mentor_id = CASE WHEN mentor_id = '' THEN $2 ELSE mentor_id END,
             mentor_name = CASE WHEN mentor_name = '' THEN $3 ELSE mentor_name END,
             mentor_uploaded_at = COALESCE(mentor_uploaded_at, NOW())
         WHERE id = $1
         RETURNING *`,
        [codeRow.id, mentorId, mentorName]
      );

      let assignedCount = 0;
      let alreadyAssignedCount = 0;
      const skippedBatches = new Set();
      const dueAt = req.body?.due_at ? new Date(req.body.due_at) : null;
      const note = String(req.body?.note || `Assigned by Mentor ${mentorName}. Ask your mentor for the test access code.`).slice(0, 1000);

      for (const enr of resolvedStudents) {
        if (codeRow.student_id && codeRow.student_id.toUpperCase() !== enr.studentId.toUpperCase()) {
          continue;
        }
        if (!areBatchPlansCompatible(codeRow.test_batch_plan, enr.plan)) {
          skippedBatches.add(enr.plan);
          continue;
        }
        const existingAssign = await client.query(
          `SELECT id FROM cbt_test_assignments WHERE test_id = $1 AND UPPER(student_id) = UPPER($2)`,
          [codeRow.test_id, enr.studentId]
        );
        if (!existingAssign.rows.length) {
          await client.query(
            `INSERT INTO cbt_test_assignments
               (test_id, mentor_id, mentor_name, student_id, student_email, batch_plan, due_at, status, note)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'assigned', $8)`,
            [codeRow.test_id, mentorId, mentorName, enr.studentId, enr.email.toLowerCase(), enr.plan, dueAt, note]
          );
          assignedCount += 1;
        } else {
          alreadyAssignedCount += 1;
        }
      }

      if (assignedCount === 0 && alreadyAssignedCount === 0 && skippedBatches.size > 0 && resolvedStudents.length > 0) {
        return {
          batchMismatch: true,
          testBatchPlan: codeRow.test_batch_plan,
          skippedBatches: Array.from(skippedBatches),
        };
      }

      return { code: updCode.rows[0], testTitle: codeRow.test_title, assignedCount, alreadyAssignedCount };
    });

    if (!out) {
      return res.status(404).json({ error: "Invalid, expired, or unassigned mentor test code." });
    }
    if (out.batchMismatch) {
      return res.status(400).json({
        error: `This test belongs to batch "${out.testBatchPlan}", so it was not assigned to students in ${out.skippedBatches.join(", ")}.`,
      });
    }
    res.json(out);
  } catch (e) {
    console.error("[cbtMentor/codes/upload-test]", e.message);
    res.status(400).json({ error: e.message || "Failed to upload test using code" });
  }
});

router.post("/tests/:testId/codes", requireCbtUploadApproval, async (req, res) => {
  try {
    const { testId } = req.params;
    if (!isUuid(testId)) return res.status(400).json({ error: "Invalid test id" });

    const testRes = await query(
      `SELECT id, is_published, approval_status, created_by_id FROM cbt_tests WHERE id = $1`,
      [testId]
    );
    if (!testRes.rows.length) return res.status(404).json({ error: "Test not found" });

    const b = req.body || {};
    let targetStudentId = "";
    let targetEmail = "";
    if (b.student_id) {
      const enr = await resolveAssignedStudent(req.mentor, b.student_id);
      if (!enr) return res.status(404).json({ error: "Assigned student not found" });
      targetStudentId = enr.studentId;
      targetEmail = enr.email.toLowerCase();
    }

    const codeStr = b.code
      ? String(b.code).trim().toUpperCase().replace(/[^A-Z0-9-]/g, "")
      : generateAccessCode("MN");
    if (codeStr.length < 4) return res.status(400).json({ error: "Access code must be at least 4 characters" });

    const maxUses = Math.max(1, Number(b.max_uses || (targetStudentId ? 1 : 25)));
    const expiresAt = b.expires_in_hours
      ? new Date(Date.now() + Number(b.expires_in_hours) * 3600 * 1000)
      : null;

    const r = await query(
      `INSERT INTO cbt_test_codes
         (test_id, code, created_by_role, created_by_id, created_by_name,
          student_id, student_email, max_uses, expires_at, note)
       VALUES ($1, $2, 'mentor', $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        testId,
        codeStr,
        String(req.mentor._id),
        String(req.mentor.name || "Mentor"),
        targetStudentId,
        targetEmail,
        maxUses,
        expiresAt,
        String(b.note || `Issued by Mentor ${req.mentor.name}`),
      ]
    );
    res.status(201).json({ code: r.rows[0] });
  } catch (e) {
    console.error("[cbtMentor/codes/create]", e.message);
    res.status(400).json({ error: e.message || "Failed to generate test code" });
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

router.post("/students/:studentId/assign", async (req, res) => {
  try {
    const enr = await resolveAssignedStudent(req.mentor, req.params.studentId);
    if (!enr) return res.status(404).json({ error: "Student not found" });

    const { test_id, due_at = null, note = "" } = req.body || {};
    if (!isUuid(test_id)) return res.status(400).json({ error: "Valid test_id is required" });

    const testCheck = await query(
      `SELECT id, batch_plan FROM cbt_tests WHERE id = $1 AND is_published = TRUE AND approval_status = 'approved'`,
      [test_id]
    );
    if (!testCheck.rows.length) return res.status(404).json({ error: "Approved published test not found" });
    if (!areBatchPlansCompatible(testCheck.rows[0].batch_plan, enr.plan)) {
      return res.status(400).json({
        error: `This test is configured for batch "${testCheck.rows[0].batch_plan}" and cannot be assigned to a student in "${enr.plan}".`,
      });
    }

    const ins = await query(
      `INSERT INTO cbt_test_assignments
         (test_id, mentor_id, mentor_name, student_id, student_email, batch_plan, due_at, status, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'assigned', $8)
       RETURNING *`,
      [
        test_id,
        String(req.mentor._id),
        String(req.mentor.name || "Mentor"),
        enr.studentId,
        enr.email.toLowerCase(),
        enr.plan,
        due_at ? new Date(due_at) : null,
        String(note || "").slice(0, 1000),
      ]
    );
    res.status(201).json({ assignment: ins.rows[0] });
  } catch (e) {
    console.error("[cbtMentor/assign]", e.message);
    res.status(400).json({ error: "Failed to assign test" });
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
