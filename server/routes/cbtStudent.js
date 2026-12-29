import express from "express";
import rateLimit from "express-rate-limit";
import Mentor from "../models/Mentor.js";
import User from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";
import { requireBatch } from "../middleware/batchGuard.js";
import { query, withTransaction } from "../cbt/db.js";
import { sendAdminIssueAlert } from "../cbt/alerts.js";
import { areBatchPlansCompatible } from "../cbt/batches.js";
import {
  buildAssetPath,
  createSignedUrls,
  hydrateQuestionsWithSignedUrls,
  uploadImageBase64,
} from "../cbt/storage.js";
import {
  classifyMasteryStatus,
  evaluateAttemptSnapshot,
  formatDurationParts,
  isAnswerProvided,
  nextReviewSchedule,
  scoreQuestion,
} from "../cbt/evaluator.js";
import { predictCbtPercentileAndRank } from "../cbt/rankPredictor.js";

const router = express.Router();
router.use((_req, res, next) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate");
  next();
});
router.use(requireAuth, requireBatch);

const startCodeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many invalid test access code attempts. Please wait 15 minutes." },
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_MAX_TEST_ATTEMPTS = 3;
const VALID_MISTAKE_TAGS = new Set([
  "",
  "conceptual_gap",
  "silly_error",
  "formula_memory",
  "misread_question",
  "time_pressure",
  "wild_guess",
  "partial_trap",
  "overtime_skip",
]);

function isUuid(v) {
  return UUID_RE.test(String(v || "").trim());
}

function stripQuestionSecrets(q) {
  const {
    correct_answer,
    solution_latex,
    solution_image_url,
    solution_image_signed_url,
    solution_images,
    wrong_answer_explanations,
    ...safeQuestion
  } = q;
  return safeQuestion;
}

async function fetchTestQuestions(clientOrQuery, testId) {
  const sql = `
    SELECT tq.section_id, tq.qno,
           COALESCE(tq.marks_correct, q.marks_correct) AS marks_correct,
           COALESCE(tq.marks_wrong, q.marks_wrong) AS marks_wrong,
           COALESCE(tq.partial_marking, q.partial_marking) AS partial_marking,
           COALESCE(tq.ideal_time_seconds, q.ideal_time_seconds) AS ideal_time_seconds,
           tq.cohort_attempt_count, tq.cohort_correct_count,
           tq.cohort_avg_time_seconds, tq.topper_avg_time_seconds,
           q.id, q.bank_qno, q.subject_id, q.chapter_id, q.topic_id,
           q.subject, q.chapter, q.topic, q.difficulty, q.question_type,
           q.prompt_latex, q.prompt_image_url, q.prompt_images, q.options,
           q.correct_answer, q.solution_latex, q.solution_image_url,
           q.solution_images, q.wrong_answer_explanations,
           q.question_source, q.source_year, q.language,
           q.revision AS question_revision, q.updated_at AS question_updated_at
    FROM cbt_test_questions tq
    JOIN cbt_questions q ON q.id = tq.question_id
    WHERE tq.test_id = $1
    ORDER BY tq.qno ASC
  `;
  const r = clientOrQuery.query ? await clientOrQuery.query(sql, [testId]) : await query(sql, [testId]);
  if (r.rows.length > 0) return r.rows;

  // Fallback for legacy single-test linked rows (cbt_questions.test_id)
  const legacySql = `
    SELECT section_id, qno, marks_correct, marks_wrong, partial_marking, ideal_time_seconds,
           0 AS cohort_attempt_count, 0 AS cohort_correct_count,
           NULL::numeric AS cohort_avg_time_seconds, NULL::numeric AS topper_avg_time_seconds,
           id, subject_id, chapter_id, topic_id,
           subject, chapter, topic, difficulty, question_type,
           prompt_latex, prompt_image_url, prompt_images, options,
           correct_answer, solution_latex, solution_image_url,
           solution_images, wrong_answer_explanations,
           question_source, source_year, language,
           revision AS question_revision, updated_at AS question_updated_at
    FROM cbt_questions
    WHERE test_id = $1 AND is_active = TRUE
    ORDER BY qno ASC NULLS LAST, created_at ASC
  `;
  const leg = clientOrQuery.query ? await clientOrQuery.query(legacySql, [testId]) : await query(legacySql, [testId]);
  return leg.rows;
}

// ── 0. Student CBT Profile, Photo Upload & Mentor Info ──────────────────────
async function getStudentCbtProfile(batch) {
  const photoPath = batch.photoPath !== undefined
    ? batch.photoPath
    : ((await User.findById(batch.userId).select("photoPath").lean())?.photoPath || "");

  const [mentorDoc, signedMap] = await Promise.all([
    batch.studentId
      ? Mentor.findOne({ students: batch.studentId.toUpperCase(), active: true })
          .select("name college")
          .lean()
      : Promise.resolve(null),
    photoPath ? createSignedUrls([photoPath], 7200).catch(() => new Map()) : Promise.resolve(new Map()),
  ]);

  const photoSignedUrl = photoPath ? (signedMap.get(photoPath) || "") : "";

  return {
    studentName: batch.name,
    studentId: batch.studentId,
    email: batch.email,
    plan: batch.plan,
    photoPath,
    photoSignedUrl,
    hasPhoto: Boolean(photoPath),
    mentorName: mentorDoc?.name || "Campus Point Mentor",
    mentorCollege: mentorDoc?.college || "",
  };
}

router.post("/profile/photo", async (req, res) => {
  try {
    const { dataUrl, base64, mimeType } = req.body || {};
    const payload = dataUrl || base64;
    if (!payload) return res.status(400).json({ error: "Please select a photo to upload" });

    const dataMimeMatch = String(payload).match(/^data:([^;]+);base64,/i);
    const resolvedMime = mimeType || dataMimeMatch?.[1] || "image/webp";
    const storagePath = buildAssetPath({
      subject: "students",
      questionId: req.batch.userId,
      role: "prompt",
      mimeType: resolvedMime,
    });

    const uploaded = await uploadImageBase64({
      dataUrlOrBase64: payload,
      storagePath,
      mimeType: resolvedMime,
    });

    await User.findByIdAndUpdate(req.batch.userId, { photoPath: uploaded.storagePath });

    res.json({
      photoPath: uploaded.storagePath,
      photoSignedUrl: uploaded.signedUrl,
      hasPhoto: true,
    });
  } catch (e) {
    console.error("[cbtStudent/profile/photo]", e.message);
    res.status(400).json({ error: e.message || "Failed to upload student photo" });
  }
});

// ── 1. List Published Tests, Profile & Mentor Assignments ────────────────────
router.get("/tests", async (req, res) => {
  try {
    const { userId, studentId, email, plan } = req.batch;
    const category = String(req.query.category || "").trim();

    const [profile, testsRes, assignRes] = await Promise.all([
      getStudentCbtProfile(req.batch),
      query(
        `SELECT t.*,
                (SELECT COUNT(*)::int FROM cbt_test_questions tq WHERE tq.test_id = t.id) AS question_count,
                (SELECT COUNT(*)::int FROM cbt_attempts a_cnt
                 WHERE a_cnt.test_id = t.id AND a_cnt.user_id = $1
                   AND (a_cnt.student_id = '' OR UPPER(a_cnt.student_id) = UPPER($3))) AS attempts_used,
                (SELECT COALESCE(SUM(rr.granted_attempts), 0)::int
                 FROM cbt_reattempt_requests rr
                 WHERE rr.test_id = t.id AND rr.user_id = $1 AND rr.status = 'approved'
                   AND (rr.student_id = '' OR UPPER(rr.student_id) = UPPER($3))) AS approved_extra_attempts,
                la.id AS latest_attempt_id,
                la.attempt_number AS latest_attempt_number,
                la.status AS latest_attempt_status,
                la.score AS latest_score,
                la.max_marks AS latest_max_marks,
                la.accuracy_pct AS latest_accuracy_pct,
                la.percentile AS latest_percentile,
                la.submitted_at AS latest_submitted_at,
                lr.id AS reattempt_request_id,
                lr.status AS reattempt_request_status,
                lr.granted_attempts AS reattempt_granted_attempts,
                lr.admin_note AS reattempt_admin_note,
                lr.created_at AS reattempt_requested_at
         FROM cbt_tests t
         LEFT JOIN LATERAL (
           SELECT a.*
           FROM cbt_attempts a
           WHERE a.test_id = t.id AND a.user_id = $1
             AND (a.student_id = '' OR UPPER(a.student_id) = UPPER($3))
           ORDER BY a.attempt_number DESC
           LIMIT 1
         ) la ON TRUE
         LEFT JOIN LATERAL (
           SELECT r.*
           FROM cbt_reattempt_requests r
           WHERE r.test_id = t.id AND r.user_id = $1
             AND (r.student_id = '' OR UPPER(r.student_id) = UPPER($3))
           ORDER BY r.created_at DESC
           LIMIT 1
         ) lr ON TRUE
         WHERE t.is_published = TRUE
           AND t.approval_status = 'approved'
           AND EXISTS (
             SELECT 1 FROM cbt_test_assignments a
             WHERE a.test_id = t.id
               AND UPPER(a.student_id) = UPPER($3)
           )
           AND ($2 = '' OR t.category = $2)
         ORDER BY t.created_at DESC`,
        [userId, category, studentId]
      ),
      query(
        `SELECT a.*, t.title AS test_title, t.batch_plan AS test_batch_plan, t.duration_minutes, t.total_marks, t.exam_mode
         FROM cbt_test_assignments a
         JOIN cbt_tests t ON t.id = a.test_id
         WHERE t.is_published = TRUE
           AND t.approval_status = 'approved'
           AND UPPER(a.student_id) = UPPER($1)
         ORDER BY CASE WHEN a.status = 'completed' THEN 1 ELSE 0 END, a.due_at ASC NULLS LAST, a.created_at DESC`,
        [studentId]
      ),
    ]);

    // Strict batch isolation: only expose tests uploaded by mentor for THIS batch student ID
    const visibleTests = testsRes.rows.filter((t) => areBatchPlansCompatible(t.batch_plan, plan));
    const visibleAssigns = assignRes.rows.filter(
      (a) =>
        areBatchPlansCompatible(a.test_batch_plan, plan) &&
        (!a.batch_plan || areBatchPlansCompatible(a.batch_plan, plan))
    );

    res.json({
      profile,
      tests: visibleTests.map((t) => {
        const attemptsUsed = Number(t.attempts_used || 0);
        const allowedAttempts = DEFAULT_MAX_TEST_ATTEMPTS + Number(t.approved_extra_attempts || 0);
        return {
          ...t,
          attempts_used: attemptsUsed,
          allowed_attempts: allowedAttempts,
          max_default_attempts: DEFAULT_MAX_TEST_ATTEMPTS,
          test_number: `CP-${String(t.exam_mode || "JEE").toUpperCase().slice(0, 3)}-${String(t.id).slice(0, 6).toUpperCase()}`,
        };
      }),
      assignments: visibleAssigns,
    });
  } catch (e) {
    console.error("[cbtStudent/tests]", e.message);
    res.status(500).json({ error: "Failed to load available tests" });
  }
});

// ── 1b. Pre-Exam Summary & NTA Distribution Breakdown (No Question Leakage) ──
router.get("/tests/:testId/instructions", async (req, res) => {
  try {
    const { testId } = req.params;
    if (!isUuid(testId)) return res.status(400).json({ error: "Invalid test id" });
    const { userId, studentId, plan } = req.batch;

    const testRes = await query(
      `SELECT t.*
       FROM cbt_tests t
       WHERE t.id = $1
         AND t.is_published = TRUE
         AND t.approval_status = 'approved'
         AND EXISTS (
           SELECT 1 FROM cbt_test_assignments a
           WHERE a.test_id = t.id
             AND UPPER(a.student_id) = UPPER($2)
         )`,
      [testId, studentId]
    );
    const test = testRes.rows.find((t) => areBatchPlansCompatible(t.batch_plan, plan));
    if (!test) {
      return res.status(404).json({ error: "This test has not been uploaded to your batch by your mentor yet." });
    }

    const [profile, secRes, metaRes, activeAttRes, policyRes, latestReqRes] = await Promise.all([
      getStudentCbtProfile(req.batch),
      query(`SELECT * FROM cbt_sections WHERE test_id = $1 ORDER BY sort_order, name`, [testId]),
      query(
        `SELECT tq.section_id,
                COALESCE(tq.marks_correct, q.marks_correct) AS marks_correct,
                COALESCE(tq.marks_wrong, q.marks_wrong) AS marks_wrong,
                COALESCE(tq.partial_marking, q.partial_marking) AS partial_marking,
                q.subject, q.chapter, q.topic, q.question_type
         FROM cbt_test_questions tq
         JOIN cbt_questions q ON q.id = tq.question_id
         WHERE tq.test_id = $1
         ORDER BY tq.qno ASC`,
        [testId]
      ),
      query(
        `SELECT id, attempt_number, started_at, ends_at
         FROM cbt_attempts
         WHERE test_id = $1 AND user_id = $2 AND status = 'in_progress'
         ORDER BY attempt_number DESC
         LIMIT 1`,
        [testId, userId]
      ),
      query(
        `SELECT
           (SELECT COUNT(*)::int FROM cbt_attempts WHERE test_id = $1 AND user_id = $2) AS attempts_used,
           (SELECT COALESCE(SUM(granted_attempts), 0)::int FROM cbt_reattempt_requests WHERE test_id = $1 AND user_id = $2 AND status = 'approved') AS approved_extra`,
        [testId, userId]
      ),
      query(
        `SELECT id, status, attempts_used, reason, granted_attempts, admin_note, created_at, resolved_at
         FROM cbt_reattempt_requests
         WHERE test_id = $1 AND user_id = $2
         ORDER BY created_at DESC
         LIMIT 1`,
        [testId, userId]
      ),
    ]);

    const rows = metaRes.rows;
    const secNameById = new Map(secRes.rows.map((s) => [s.id, s.name]));

    const topicMap = new Map();
    const sectionMap = new Map();
    const typeLabel = (t) => (t === "numerical" ? "NAT" : t === "multi" ? "MSQ" : "MCQ");

    for (const r of rows) {
      const sub = r.subject || "General";
      if (!topicMap.has(sub)) {
        topicMap.set(sub, { subject: sub, topicSet: new Set(), questions: 0, marks: 0 });
      }
      const tb = topicMap.get(sub);
      tb.questions += 1;
      tb.marks += Number(r.marks_correct ?? 4);
      if (r.chapter && r.topic && r.chapter !== r.topic) {
        tb.topicSet.add(`${r.chapter} — ${r.topic}`);
      } else if (r.chapter) {
        tb.topicSet.add(r.chapter);
      } else if (r.topic) {
        tb.topicSet.add(r.topic);
      }

      const secKey = r.section_id || sub;
      const secTitle = (r.section_id && secNameById.get(r.section_id)) || sub;
      if (!sectionMap.has(secKey)) {
        sectionMap.set(secKey, {
          section: secTitle,
          questions: 0,
          marks: 0,
          types: new Set(),
          marksCorrect: Number(r.marks_correct ?? 4),
          marksWrong: Number(r.marks_wrong ?? -1),
        });
      }
      const sb = sectionMap.get(secKey);
      sb.questions += 1;
      sb.marks += Number(r.marks_correct ?? 4);
      sb.types.add(typeLabel(r.question_type));
    }

    const topicDistribution = Array.from(topicMap.values()).map((t) => {
      const topicList = Array.from(t.topicSet);
      return {
        subject: t.subject,
        topics: topicList.join(", ") || test.chapter || "Full Syllabus",
        topicList: topicList.length ? topicList : [test.chapter || "Full Syllabus"],
        questions: t.questions,
        marks: t.marks,
      };
    });

    const detailedBreakdown = Array.from(sectionMap.values()).map((s) => ({
      section: s.section,
      questions: s.questions,
      typeSummary: Array.from(s.types).join(" + "),
      marks: s.marks,
      marksCorrect: s.marksCorrect,
      marksWrong: s.marksWrong,
    }));

    const firstRow = rows[0];
    const attemptsUsed = Number(policyRes.rows[0]?.attempts_used || 0);
    const allowedAttempts = DEFAULT_MAX_TEST_ATTEMPTS + Number(policyRes.rows[0]?.approved_extra || 0);
    const hasActiveAttempt = Boolean(activeAttRes.rows.length);
    const limitReached = !hasActiveAttempt && attemptsUsed >= allowedAttempts;
    const canRequestExtra = attemptsUsed >= DEFAULT_MAX_TEST_ATTEMPTS && attemptsUsed >= allowedAttempts;

    res.json({
      profile,
      test: {
        ...test,
        question_count: rows.length,
        test_number: `CP-${String(test.exam_mode || "JEE").toUpperCase().slice(0, 3)}-${String(test.id).slice(0, 6).toUpperCase()}`,
      },
      markingScheme: {
        marksCorrect: Number(firstRow?.marks_correct ?? 4),
        marksWrong: Number(firstRow?.marks_wrong ?? -1),
        unattempted: 0,
        partialMarking: rows.some((r) => r.partial_marking),
      },
      topicDistribution,
      detailedBreakdown,
      hasActiveAttempt,
      attemptPolicy: {
        attempts_used: attemptsUsed,
        allowed_attempts: allowedAttempts,
        max_default_attempts: DEFAULT_MAX_TEST_ATTEMPTS,
        limit_reached: limitReached,
        can_request_extra: canRequestExtra,
        latest_request: latestReqRes.rows[0] || null,
      },
    });
  } catch (e) {
    console.error("[cbtStudent/instructions]", e.message);
    res.status(500).json({ error: "Failed to load test instructions" });
  }
});

function computeTimerSnapshot(attempt, testDurationMinutes) {
  const nowMs = Date.now();
  const startMs = new Date(attempt.started_at || nowMs).getTime();
  const defaultEndsMs = startMs + Number(testDurationMinutes || 180) * 60 * 1000 + Number(attempt.extra_seconds || 0) * 1000;
  const endsAtMs = attempt.ends_at ? new Date(attempt.ends_at).getTime() : defaultEndsMs;
  const remainingSeconds = attempt.status === "submitted"
    ? 0
    : Math.max(0, Math.floor((endsAtMs - nowMs) / 1000));
  return {
    server_now: new Date(nowMs).toISOString(),
    started_at: new Date(startMs).toISOString(),
    ends_at: new Date(endsAtMs).toISOString(),
    extra_seconds: Number(attempt.extra_seconds || 0),
    remaining_seconds: remainingSeconds,
  };
}

// ── 2. Start or Resume CBT Test Session (Access Code + Server Timer + Zero Answer Leakage)
router.post("/tests/:testId/start", startCodeLimiter, async (req, res) => {
  try {
    const { testId } = req.params;
    if (!isUuid(testId)) return res.status(400).json({ error: "Invalid test id" });

    const { userId, studentId, email, name, plan } = req.batch;
    const suppliedCode = String(req.body?.access_code || "").trim().toUpperCase();

    const testRes = await query(
      `SELECT * FROM cbt_tests t
       WHERE t.id = $1
         AND t.is_published = TRUE
         AND t.approval_status = 'approved'
         AND EXISTS (
           SELECT 1 FROM cbt_test_assignments a
           WHERE a.test_id = t.id
             AND UPPER(a.student_id) = UPPER($2)
         )`,
      [testId, studentId]
    );
    const test = testRes.rows.find((t) => areBatchPlansCompatible(t.batch_plan, plan));
    if (!test) {
      return res.status(404).json({ error: "This test has not been uploaded to your batch by your mentor yet." });
    }

    const rawQuestions = await fetchTestQuestions(query, testId);
    if (!rawQuestions.length) return res.status(400).json({ error: "This test has no questions yet" });

    const sectionsRes = await query(
      `SELECT * FROM cbt_sections WHERE test_id = $1 ORDER BY sort_order, name`,
      [testId]
    );

    const session = await withTransaction(async (client) => {
      let attRes = await client.query(
        `SELECT * FROM cbt_attempts
         WHERE test_id = $1 AND user_id = $2 AND status = 'in_progress'
         ORDER BY attempt_number DESC
         LIMIT 1`,
        [testId, userId]
      );

      let attempt = attRes.rows[0];
      if (!attempt) {
        const policyRes = await client.query(
          `SELECT
             (SELECT COUNT(*)::int FROM cbt_attempts WHERE test_id = $1 AND user_id = $2) AS total_attempts,
             (SELECT COALESCE(SUM(granted_attempts), 0)::int FROM cbt_reattempt_requests WHERE test_id = $1 AND user_id = $2 AND status = 'approved') AS approved_extra,
             (SELECT id FROM cbt_reattempt_requests WHERE test_id = $1 AND user_id = $2 AND status = 'pending' ORDER BY created_at DESC LIMIT 1) AS pending_req_id`,
          [testId, userId]
        );
        const totalAttempts = Number(policyRes.rows[0]?.total_attempts || 0);
        const allowedAttempts = DEFAULT_MAX_TEST_ATTEMPTS + Number(policyRes.rows[0]?.approved_extra || 0);
        const pendingReqId = policyRes.rows[0]?.pending_req_id || null;

        if (totalAttempts >= allowedAttempts) {
          return {
            error: 403,
            code: "ATTEMPT_LIMIT_REACHED",
            message: pendingReqId
              ? `You have used ${totalAttempts} of ${allowedAttempts} allowed attempts. Your request for an extra attempt is pending Admin approval.`
              : `Maximum ${allowedAttempts} attempts reached for this test. Please send a request to Admin for permission to take another attempt.`,
          };
        }

        let verifiedCode = null;
        if (test.require_access_code !== false) {
          if (!suppliedCode) {
            return {
              error: 403,
              code: "ACCESS_CODE_REQUIRED",
              message: "Enter the test access code given by your mentor or admin to start this test.",
            };
          }

          const codeRes = await client.query(
            `SELECT * FROM cbt_test_codes
             WHERE test_id = $1
               AND UPPER(code) = $2
               AND is_active = TRUE
               AND (expires_at IS NULL OR expires_at > NOW())
               AND (student_id = '' OR UPPER(student_id) = UPPER($3))
             ORDER BY created_at DESC
             LIMIT 1
             FOR UPDATE`,
            [testId, suppliedCode, studentId]
          );

          if (!codeRes.rows.length) {
            return {
              error: 403,
              code: "ACCESS_CODE_INVALID",
              message: "Invalid, expired, or already-used access code. Please request a valid code from your mentor or admin.",
            };
          }
          verifiedCode = codeRes.rows[0];

          const prevUsedByStudent = await client.query(
            `SELECT 1 FROM cbt_attempts WHERE access_code_id = $1 AND user_id = $2 LIMIT 1`,
            [verifiedCode.id, userId]
          );

          if (!prevUsedByStudent.rows.length) {
            if (verifiedCode.used_count >= verifiedCode.max_uses) {
              return {
                error: 403,
                code: "ACCESS_CODE_LIMIT",
                message: "This access code has reached its maximum number of students.",
              };
            }
            await client.query(
              `UPDATE cbt_test_codes SET used_count = used_count + 1 WHERE id = $1`,
              [verifiedCode.id]
            );
          }
        }

        const numRes = await client.query(
          `SELECT COALESCE(MAX(attempt_number), 0)::int + 1 AS next_num
           FROM cbt_attempts WHERE test_id = $1 AND user_id = $2`,
          [testId, userId]
        );
        const ins = await client.query(
          `INSERT INTO cbt_attempts
             (test_id, user_id, student_id, student_email, student_name, batch_plan,
              attempt_number, max_marks, access_code_id, access_code_used, ends_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW() + ($11 * INTERVAL '1 minute'))
           RETURNING *`,
          [
            testId,
            userId,
            studentId,
            email,
            name,
            plan,
            numRes.rows[0].next_num,
            test.total_marks,
            verifiedCode ? verifiedCode.id : null,
            verifiedCode ? verifiedCode.code : "",
            Number(test.duration_minutes || 180),
          ]
        );
        attempt = ins.rows[0];
      }

      // Mark any pending assignment as started for THIS batch student ID only
      await client.query(
        `UPDATE cbt_test_assignments
         SET status = 'started'
         WHERE test_id = $1 AND status = 'assigned'
           AND UPPER(student_id) = UPPER($2)`,
        [testId, studentId]
      );

      const savedRes = await client.query(
        `SELECT question_id, answer_payload, palette_state, time_spent_seconds, visit_count, is_bookmarked
         FROM cbt_attempt_answers
         WHERE attempt_id = $1`,
        [attempt.id]
      );

      return { attempt, savedAnswers: savedRes.rows };
    });

    if (session.error) {
      return res.status(session.error).json({ error: session.message, code: session.code });
    }

    const signedQuestions = await hydrateQuestionsWithSignedUrls(rawQuestions, { includeSolution: false });
    const safeQuestions = signedQuestions.map(stripQuestionSecrets);

    res.json({
      test,
      sections: sectionsRes.rows,
      attempt: session.attempt,
      timer: computeTimerSnapshot(session.attempt, test.duration_minutes),
      questions: safeQuestions,
      savedAnswers: session.savedAnswers,
    });
  } catch (e) {
    console.error("[cbtStudent/start]", e.message);
    res.status(500).json({ error: "Failed to start test attempt" });
  }
});

// ── 2b. Live Sync: Server Timer + Immediate Question/Diagram Fix Refresh ─────
router.get("/attempts/:attemptId/sync", async (req, res) => {
  try {
    const { attemptId } = req.params;
    if (!isUuid(attemptId)) return res.status(400).json({ error: "Invalid attempt id" });

    const attRes = await query(
      `SELECT a.*, t.duration_minutes, t.revision AS test_revision, t.updated_at AS test_updated_at
       FROM cbt_attempts a
       JOIN cbt_tests t ON t.id = a.test_id
       WHERE a.id = $1 AND a.user_id = $2`,
      [attemptId, req.batch.userId]
    );
    if (!attRes.rows.length) return res.status(404).json({ error: "Attempt not found" });
    const attempt = attRes.rows[0];

    const sinceRev = Number(req.query.since_revision || 0);
    const forceRefresh = req.query.refresh === "1" || attempt.test_revision > sinceRev;

    const revRes = await query(
      `SELECT q.id AS question_id, q.revision, q.updated_at
       FROM cbt_test_questions tq
       JOIN cbt_questions q ON q.id = tq.question_id
       WHERE tq.test_id = $1
       ORDER BY tq.qno ASC`,
      [attempt.test_id]
    );

    let refreshedQuestions = null;
    if (forceRefresh && attempt.status === "in_progress") {
      const rawQuestions = await fetchTestQuestions(query, attempt.test_id);
      const signed = await hydrateQuestionsWithSignedUrls(rawQuestions, { includeSolution: false });
      refreshedQuestions = signed.map(stripQuestionSecrets);
    }

    res.json({
      attemptId: attempt.id,
      status: attempt.status,
      test_revision: Number(attempt.test_revision || 1),
      timer: computeTimerSnapshot(attempt, attempt.duration_minutes),
      questionRevisions: revRes.rows,
      refreshedQuestions,
    });
  } catch (e) {
    console.error("[cbtStudent/sync]", e.message);
    res.status(500).json({ error: "Failed to sync test session" });
  }
});

// ── 3. Autosave Single Answer + Telemetry ────────────────────────────────────
router.put("/attempts/:attemptId/answer", async (req, res) => {
  try {
    const { attemptId } = req.params;
    if (!isUuid(attemptId)) return res.status(400).json({ error: "Invalid attempt id" });

    const {
      question_id,
      answer_payload = null,
      palette_state = "not_answered",
      time_spent_seconds = 0,
      event_type = "save_answer",
      elapsed_seconds = 0,
      visit_increment = 0,
    } = req.body || {};

    if (!isUuid(question_id)) return res.status(400).json({ error: "Invalid question_id" });

    const validPalette = ["not_visited", "not_answered", "answered", "marked", "answered_marked"].includes(
      palette_state
    )
      ? palette_state
      : "not_answered";
    const validEvent = ["visit", "save_answer", "clear_answer", "mark_review", "unmark_review"].includes(event_type)
      ? event_type
      : "save_answer";

    const updated = await withTransaction(async (client) => {
      const attRes = await client.query(
        `SELECT * FROM cbt_attempts WHERE id = $1 AND user_id = $2`,
        [attemptId, req.batch.userId]
      );
      if (!attRes.rows.length) return { error: 404 };
      if (attRes.rows[0].status !== "in_progress") return { error: 409 };

      const qRes = await client.query(
        `SELECT question_type, ideal_time_seconds FROM cbt_questions WHERE id = $1`,
        [question_id]
      );
      if (!qRes.rows.length) return { error: 404 };
      const qMeta = qRes.rows[0];

      const existingRes = await client.query(
        `SELECT * FROM cbt_attempt_answers WHERE attempt_id = $1 AND question_id = $2`,
        [attemptId, question_id]
      );
      const prev = existingRes.rows[0] || null;
      const prevAns = prev?.answer_payload ?? null;
      const provided = isAnswerProvided(qMeta.question_type, answer_payload);
      const firstAnswer =
        prev?.first_answer !== null && prev?.first_answer !== undefined
          ? prev.first_answer
          : provided
            ? answer_payload
            : null;

      const ansChanged =
        provided &&
        isAnswerProvided(qMeta.question_type, prevAns) &&
        JSON.stringify(prevAns) !== JSON.stringify(answer_payload);

      const upsert = await client.query(
        `INSERT INTO cbt_attempt_answers
           (attempt_id, question_id, answer_payload, palette_state, time_spent_seconds,
            ideal_time_seconds, visit_count, answer_change_count, first_answer, updated_at)
         VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9::jsonb, NOW())
         ON CONFLICT (attempt_id, question_id) DO UPDATE SET
           answer_payload = EXCLUDED.answer_payload,
           palette_state = EXCLUDED.palette_state,
           time_spent_seconds = GREATEST(cbt_attempt_answers.time_spent_seconds, EXCLUDED.time_spent_seconds),
           visit_count = cbt_attempt_answers.visit_count + EXCLUDED.visit_count,
           answer_change_count = cbt_attempt_answers.answer_change_count + $10,
           first_answer = COALESCE(cbt_attempt_answers.first_answer, EXCLUDED.first_answer),
           updated_at = NOW()
         RETURNING question_id, palette_state, time_spent_seconds, visit_count, answer_change_count`,
        [
          attemptId,
          question_id,
          answer_payload === null ? null : JSON.stringify(answer_payload),
          validPalette,
          Math.max(0, Number(time_spent_seconds || 0)),
          Math.max(15, Number(qMeta.ideal_time_seconds || 90)),
          Math.max(0, Number(visit_increment || 0)),
          ansChanged ? 1 : 0,
          firstAnswer === null ? null : JSON.stringify(firstAnswer),
          ansChanged ? 1 : 0,
        ]
      );

      await client.query(
        `INSERT INTO cbt_attempt_events
           (attempt_id, question_id, event_type, previous_answer, next_answer, elapsed_seconds)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6)`,
        [
          attemptId,
          question_id,
          validEvent,
          prevAns === null ? null : JSON.stringify(prevAns),
          answer_payload === null ? null : JSON.stringify(answer_payload),
          Math.max(0, Number(elapsed_seconds || 0)),
        ]
      );

      await client.query(
        `UPDATE cbt_attempts
         SET last_saved_at = NOW(),
             last_question_id = $3::uuid,
             time_spent_seconds = GREATEST(time_spent_seconds, $2)
         WHERE id = $1`,
        [attemptId, Math.max(0, Number(elapsed_seconds || 0)), question_id]
      );

      return { saved: upsert.rows[0] };
    });

    if (updated.error === 404) return res.status(404).json({ error: "Attempt or question not found" });
    if (updated.error === 409) return res.status(409).json({ error: "Attempt already submitted" });

    res.json(updated);
  } catch (e) {
    console.error("[cbtStudent/autosave]", e.message);
    res.status(500).json({ error: "Failed to autosave answer" });
  }
});

// ── 3b. Proctoring Telemetry: Record Window/Tab Switch & Last Active Question ─
router.post("/attempts/:attemptId/proctor", async (req, res) => {
  try {
    const { attemptId } = req.params;
    if (!isUuid(attemptId)) return res.status(400).json({ error: "Invalid attempt id" });

    const event = String(req.body?.event || "ping").trim();
    const lastQuestionId = isUuid(req.body?.last_question_id) ? req.body.last_question_id : null;
    const isSwitch = event === "window_switch";

    const upd = await query(
      `UPDATE cbt_attempts
       SET last_saved_at = NOW(),
           last_question_id = COALESCE($3::uuid, last_question_id),
           tab_switch_count = tab_switch_count + CASE WHEN $4 THEN 1 ELSE 0 END
       WHERE id = $1 AND user_id = $2 AND status = 'in_progress'
       RETURNING id, status, last_question_id, tab_switch_count`,
      [attemptId, req.batch.userId, lastQuestionId, isSwitch]
    );

    if (!upd.rows.length) {
      return res.status(404).json({ error: "Active attempt not found" });
    }
    const row = upd.rows[0];
    res.json({
      attemptId: row.id,
      status: row.status,
      last_question_id: row.last_question_id,
      tab_switch_count: Number(row.tab_switch_count || 0),
      should_auto_submit: Number(row.tab_switch_count || 0) >= 2,
    });
  } catch (e) {
    console.error("[cbtStudent/proctor]", e.message);
    res.status(500).json({ error: "Failed to record proctoring state" });
  }
});

// ── 4. Submit Attempt -> Full Backend Evaluation + Analytics + Mistake Notebook
router.post("/attempts/:attemptId/submit", async (req, res) => {
  try {
    const { attemptId } = req.params;
    if (!isUuid(attemptId)) return res.status(400).json({ error: "Invalid attempt id" });

    const { userId, studentId, email } = req.batch;
    const bulkAnswers = Array.isArray(req.body?.answers) ? req.body.answers : [];
    const rawAutoReason = String(req.body?.auto_submit_reason || "").trim().slice(0, 64);
    const autoSubmitReason = ["window_switch_limit", "timer_expired"].includes(rawAutoReason) ? rawAutoReason : "";

    const finalState = await withTransaction(async (client) => {
      const attRes = await client.query(
        `SELECT * FROM cbt_attempts WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [attemptId, userId]
      );
      if (!attRes.rows.length) return { error: 404 };
      const attempt = attRes.rows[0];
      if (attempt.status === "submitted") {
        const tMeta = await client.query(
          `SELECT title AS test_title, category, exam_mode, duration_minutes, total_attempts_count AS test_total_attempts
           FROM cbt_tests WHERE id = $1`,
          [attempt.test_id]
        );
        return { alreadySubmitted: true, attempt: { ...attempt, ...(tMeta.rows[0] || {}) } };
      }

      // Batch-flush any last-second unsaved answers in a single SQL statement
      const validBulkMap = new Map();
      for (const a of bulkAnswers) {
        if (isUuid(a?.question_id)) validBulkMap.set(String(a.question_id), a);
      }
      const validBulk = Array.from(validBulkMap.values());
      if (validBulk.length > 0) {
        await client.query(
          `INSERT INTO cbt_attempt_answers
             (attempt_id, question_id, answer_payload, palette_state, time_spent_seconds, first_answer, updated_at)
           SELECT $1, u.qid, u.ans, u.pal, u.sec, u.ans, NOW()
           FROM UNNEST($2::uuid[], $3::jsonb[], $4::text[], $5::int[]) AS u(qid, ans, pal, sec)
           ON CONFLICT (attempt_id, question_id) DO UPDATE SET
             answer_payload = COALESCE(EXCLUDED.answer_payload, cbt_attempt_answers.answer_payload),
             palette_state = EXCLUDED.palette_state,
             time_spent_seconds = GREATEST(cbt_attempt_answers.time_spent_seconds, EXCLUDED.time_spent_seconds),
             first_answer = COALESCE(cbt_attempt_answers.first_answer, EXCLUDED.answer_payload),
             updated_at = NOW()`,
          [
            attemptId,
            validBulk.map((a) => a.question_id),
            validBulk.map((a) => (a.answer_payload == null ? null : JSON.stringify(a.answer_payload))),
            validBulk.map((a) => String(a.palette_state || "not_answered")),
            validBulk.map((a) => Math.max(0, Math.round(Number(a.time_spent_seconds || 0)))),
          ]
        );
      }

      const [testMetaRes, questions, answerRowsRes] = await Promise.all([
        client.query(`SELECT title, category, exam_mode, duration_minutes FROM cbt_tests WHERE id = $1`, [attempt.test_id]),
        fetchTestQuestions(client, attempt.test_id),
        client.query(`SELECT * FROM cbt_attempt_answers WHERE attempt_id = $1`, [attemptId]),
      ]);
      const testMeta = testMetaRes.rows[0] || { title: "CBT Test", category: "chapter", exam_mode: "jee_main", duration_minutes: 180 };
      const isFullSyllabusJee =
        testMeta.category === "full" &&
        (testMeta.exam_mode === "jee_main" || testMeta.exam_mode === "jee_advanced");

      const evaluation = evaluateAttemptSnapshot({
        questions,
        answerRows: answerRowsRes.rows,
      });

      const submittedDuration = Math.max(
        evaluation.time_spent_seconds,
        Number(req.body?.total_elapsed_seconds || 0)
      );

      // Batch update all per-question graded outcomes in ONE query
      const eaList = evaluation.evaluatedAnswers;
      if (eaList.length > 0) {
        await client.query(
          `INSERT INTO cbt_attempt_answers
             (attempt_id, question_id, answer_payload, palette_state, time_spent_seconds,
              ideal_time_seconds, time_efficiency, visit_count, answer_change_count,
              first_answer, answer_switch_outcome, awarded_marks, outcome, mistake_tag, updated_at)
           SELECT $1, u.qid, u.ans, u.pal, u.sec, u.ideal, u.eff, u.vis, u.chg,
                  u.first_ans, u.sw, u.marks, u.outc, u.mtag, NOW()
           FROM UNNEST(
             $2::uuid[], $3::jsonb[], $4::text[], $5::int[], $6::int[],
             $7::text[], $8::int[], $9::int[], $10::jsonb[], $11::text[],
             $12::numeric[], $13::text[], $14::text[]
           ) AS u(qid, ans, pal, sec, ideal, eff, vis, chg, first_ans, sw, marks, outc, mtag)
           ON CONFLICT (attempt_id, question_id) DO UPDATE SET
             ideal_time_seconds = EXCLUDED.ideal_time_seconds,
             time_efficiency = EXCLUDED.time_efficiency,
             answer_switch_outcome = EXCLUDED.answer_switch_outcome,
             awarded_marks = EXCLUDED.awarded_marks,
             outcome = EXCLUDED.outcome,
             updated_at = NOW()`,
          [
            attemptId,
            eaList.map((e) => e.question_id),
            eaList.map((e) => (e.answer_payload === null ? null : JSON.stringify(e.answer_payload))),
            eaList.map((e) => e.palette_state),
            eaList.map((e) => Math.round(e.time_spent_seconds)),
            eaList.map((e) => Math.round(e.ideal_time_seconds)),
            eaList.map((e) => e.time_efficiency),
            eaList.map((e) => Math.round(e.visit_count)),
            eaList.map((e) => Math.round(e.answer_change_count)),
            eaList.map((e) => (e.first_answer === null ? null : JSON.stringify(e.first_answer))),
            eaList.map((e) => e.answer_switch_outcome),
            eaList.map((e) => e.awarded_marks),
            eaList.map((e) => e.outcome),
            eaList.map((e) => e.mistake_tag || ""),
          ]
        );
      }

      // Batch upsert persistent Mistake Notebook entries in ONE query
      const nbRows = [];
      for (const ea of eaList) {
        let entryReason = null;
        let severity = "medium";
        if (ea.outcome === "wrong") {
          entryReason = "wrong";
          severity = "high";
        } else if (ea.outcome === "partial") {
          entryReason = "partial";
          severity = "medium";
        } else if (ea.time_efficiency === "overtime_correct") {
          entryReason = "overtime_correct";
          severity = "low";
        } else if (ea.time_efficiency === "wasted_skip") {
          entryReason = "wasted_skip";
          severity = "medium";
        }
        if (entryReason) nbRows.push({ ...ea, entryReason, severity });
      }
      if (nbRows.length > 0) {
        await client.query(
          `INSERT INTO cbt_mistake_notebook
             (user_id, student_id, question_id, source_attempt_id, source_test_id,
              subject_id, chapter_id, topic_id, subject, chapter, topic,
              entry_reason, severity, review_status, repeat_mistake_count, next_review_at, updated_at)
           SELECT $1, $2, u.qid, $3, $4, u.sid, u.cid, u.tid, u.sub, u.ch, u.tp,
                  u.reason, u.sev, 'pending', 1, NOW() + INTERVAL '1 day', NOW()
           FROM UNNEST(
             $5::uuid[], $6::uuid[], $7::uuid[], $8::uuid[],
             $9::text[], $10::text[], $11::text[], $12::text[], $13::text[]
           ) AS u(qid, sid, cid, tid, sub, ch, tp, reason, sev)
           ON CONFLICT (user_id, question_id) DO UPDATE SET
             source_attempt_id = EXCLUDED.source_attempt_id,
             source_test_id = EXCLUDED.source_test_id,
             entry_reason = EXCLUDED.entry_reason,
             severity = CASE
               WHEN cbt_mistake_notebook.repeat_mistake_count >= 1 OR EXCLUDED.severity = 'high' THEN 'high'
               ELSE EXCLUDED.severity
             END,
             review_status = 'pending',
             repeat_mistake_count = cbt_mistake_notebook.repeat_mistake_count + 1,
             next_review_at = NOW() + INTERVAL '1 day',
             mastered_at = NULL,
             updated_at = NOW()`,
          [
            userId,
            studentId,
            attemptId,
            attempt.test_id,
            nbRows.map((r) => r.question_id),
            nbRows.map((r) => r.subject_id || null),
            nbRows.map((r) => r.chapter_id || null),
            nbRows.map((r) => r.topic_id || null),
            nbRows.map((r) => r.subject || ""),
            nbRows.map((r) => r.chapter || ""),
            nbRows.map((r) => r.topic || ""),
            nbRows.map((r) => r.entryReason),
            nbRows.map((r) => r.severity),
          ]
        );
      }

      // Batch upsert per-attempt AND cumulative student topic stats in TWO queries
      const tRows = evaluation.topicStatsRows;
      if (tRows.length > 0) {
        await client.query(
          `INSERT INTO cbt_attempt_topic_stats
             (attempt_id, test_id, user_id, subject_id, chapter_id, topic_id,
              subject, chapter, topic, total_questions, correct_count, partial_count,
              wrong_count, skipped_count, marks_obtained, max_marks, accuracy_pct,
              total_time_seconds, avg_time_seconds, ideal_time_seconds,
              overtime_count, silly_error_count, conceptual_gap_count, topic_status)
           SELECT $1, $2, $3, u.sid, u.cid, u.tid, u.sub, u.ch, u.tp,
                  u.tq, u.cc, u.pc, u.wc, u.sc, u.mo, u.mm, u.acc,
                  u.tts, u.ats, u.its, u.oc, u.sec_err, u.cgc, u.tstat
           FROM UNNEST(
             $4::uuid[], $5::uuid[], $6::uuid[], $7::text[], $8::text[], $9::text[],
             $10::int[], $11::int[], $12::int[], $13::int[], $14::int[],
             $15::numeric[], $16::numeric[], $17::numeric[],
             $18::int[], $19::numeric[], $20::int[],
             $21::int[], $22::int[], $23::int[], $24::text[]
           ) AS u(sid, cid, tid, sub, ch, tp, tq, cc, pc, wc, sc, mo, mm, acc, tts, ats, its, oc, sec_err, cgc, tstat)
           ON CONFLICT (attempt_id, subject, chapter, topic) DO UPDATE SET
             total_questions = EXCLUDED.total_questions,
             correct_count = EXCLUDED.correct_count,
             partial_count = EXCLUDED.partial_count,
             wrong_count = EXCLUDED.wrong_count,
             skipped_count = EXCLUDED.skipped_count,
             marks_obtained = EXCLUDED.marks_obtained,
             max_marks = EXCLUDED.max_marks,
             accuracy_pct = EXCLUDED.accuracy_pct,
             total_time_seconds = EXCLUDED.total_time_seconds,
             avg_time_seconds = EXCLUDED.avg_time_seconds,
             ideal_time_seconds = EXCLUDED.ideal_time_seconds,
             overtime_count = EXCLUDED.overtime_count,
             topic_status = EXCLUDED.topic_status`,
          [
            attemptId,
            attempt.test_id,
            userId,
            tRows.map((t) => t.subject_id || null),
            tRows.map((t) => t.chapter_id || null),
            tRows.map((t) => t.topic_id || null),
            tRows.map((t) => t.subject || ""),
            tRows.map((t) => t.chapter || ""),
            tRows.map((t) => t.topic || "General"),
            tRows.map((t) => t.total_questions),
            tRows.map((t) => t.correct_count),
            tRows.map((t) => t.partial_count),
            tRows.map((t) => t.wrong_count),
            tRows.map((t) => t.skipped_count),
            tRows.map((t) => t.marks_obtained),
            tRows.map((t) => t.max_marks),
            tRows.map((t) => t.accuracy_pct),
            tRows.map((t) => t.total_time_seconds),
            tRows.map((t) => t.avg_time_seconds),
            tRows.map((t) => t.ideal_time_seconds),
            tRows.map((t) => t.overtime_count),
            tRows.map((t) => t.silly_error_count),
            tRows.map((t) => t.conceptual_gap_count),
            tRows.map((t) => t.topic_status),
          ]
        );

        await client.query(
          `INSERT INTO cbt_student_topic_stats
             (user_id, student_id, subject_id, chapter_id, topic_id,
              subject, chapter, topic, total_questions, correct_count, partial_count,
              wrong_count, skipped_count, total_time_seconds, avg_time_seconds,
              overtime_count, accuracy_pct, mastery_status, last_attempted_at)
           SELECT $1, $2, u.sid, u.cid, u.tid, u.sub, u.ch, u.tp,
                  u.tq, u.cc, u.pc, u.wc, u.sc, u.tts, u.ats, u.oc, u.acc, u.mstat, NOW()
           FROM UNNEST(
             $3::uuid[], $4::uuid[], $5::uuid[], $6::text[], $7::text[], $8::text[],
             $9::int[], $10::int[], $11::int[], $12::int[], $13::int[],
             $14::int[], $15::numeric[], $16::int[], $17::numeric[], $18::text[]
           ) AS u(sid, cid, tid, sub, ch, tp, tq, cc, pc, wc, sc, tts, ats, oc, acc, mstat)
           ON CONFLICT (user_id, subject, chapter, topic) DO UPDATE SET
             total_questions = cbt_student_topic_stats.total_questions + EXCLUDED.total_questions,
             correct_count = cbt_student_topic_stats.correct_count + EXCLUDED.correct_count,
             partial_count = cbt_student_topic_stats.partial_count + EXCLUDED.partial_count,
             wrong_count = cbt_student_topic_stats.wrong_count + EXCLUDED.wrong_count,
             skipped_count = cbt_student_topic_stats.skipped_count + EXCLUDED.skipped_count,
             total_time_seconds = cbt_student_topic_stats.total_time_seconds + EXCLUDED.total_time_seconds,
             overtime_count = cbt_student_topic_stats.overtime_count + EXCLUDED.overtime_count,
             avg_time_seconds = ROUND(
               (cbt_student_topic_stats.total_time_seconds + EXCLUDED.total_time_seconds)::numeric
               / NULLIF(cbt_student_topic_stats.total_questions + EXCLUDED.total_questions, 0), 2
             ),
             accuracy_pct = COALESCE(ROUND(
               100.0 * (cbt_student_topic_stats.correct_count + EXCLUDED.correct_count)
               / NULLIF(
                   (cbt_student_topic_stats.correct_count + EXCLUDED.correct_count)
                   + (cbt_student_topic_stats.partial_count + EXCLUDED.partial_count)
                   + (cbt_student_topic_stats.wrong_count + EXCLUDED.wrong_count), 0
                 ), 2
             ), 0),
             mastery_status = CASE
               WHEN (
                 (cbt_student_topic_stats.correct_count + EXCLUDED.correct_count)
                 + (cbt_student_topic_stats.partial_count + EXCLUDED.partial_count)
                 + (cbt_student_topic_stats.wrong_count + EXCLUDED.wrong_count)
               ) = 0 THEN 'average'
               WHEN (
                 100.0 * (cbt_student_topic_stats.correct_count + EXCLUDED.correct_count)
                 / (
                   (cbt_student_topic_stats.correct_count + EXCLUDED.correct_count)
                   + (cbt_student_topic_stats.partial_count + EXCLUDED.partial_count)
                   + (cbt_student_topic_stats.wrong_count + EXCLUDED.wrong_count)
                 )
               ) >= 75 THEN 'strong'
               WHEN (
                 100.0 * (cbt_student_topic_stats.correct_count + EXCLUDED.correct_count)
                 / (
                   (cbt_student_topic_stats.correct_count + EXCLUDED.correct_count)
                   + (cbt_student_topic_stats.partial_count + EXCLUDED.partial_count)
                   + (cbt_student_topic_stats.wrong_count + EXCLUDED.wrong_count)
                 )
               ) >= 45 THEN 'average'
               ELSE 'weak'
             END,
             last_attempted_at = NOW()`,
          [
            userId,
            studentId,
            tRows.map((t) => t.subject_id || null),
            tRows.map((t) => t.chapter_id || null),
            tRows.map((t) => t.topic_id || null),
            tRows.map((t) => t.subject || ""),
            tRows.map((t) => t.chapter || ""),
            tRows.map((t) => t.topic || "General"),
            tRows.map((t) => t.total_questions),
            tRows.map((t) => t.correct_count),
            tRows.map((t) => t.partial_count),
            tRows.map((t) => t.wrong_count),
            tRows.map((t) => t.skipped_count),
            tRows.map((t) => t.total_time_seconds),
            tRows.map((t) => t.avg_time_seconds),
            tRows.map((t) => t.overtime_count),
            tRows.map((t) => t.accuracy_pct),
            tRows.map((t) => t.topic_status),
          ]
        );
      }

      // Percentile & Predicted AIR use Campus Point's calibrated JEE Main / JEE Advanced
      // Rank Predictor; batch cohort_rank counts unique peer students ONLY for full-syllabus JEE tests.
      let percentile = null;
      let cohortRank = null;
      let predictedRank = null;
      if (isFullSyllabusJee) {
        const predicted = predictCbtPercentileAndRank({
          examMode: testMeta.exam_mode,
          score: evaluation.score,
          maxMarks: evaluation.max_marks,
          subjectBreakdown: evaluation.subject_breakdown,
        });
        percentile = predicted.percentile;
        predictedRank = predicted.predictedRank;

        const cohortRes = await client.query(
          `SELECT COUNT(*) FILTER (WHERE best_score > $2)::int AS higher_count
           FROM (
             SELECT user_id, MAX(score) AS best_score
             FROM cbt_attempts
             WHERE test_id = $1 AND status = 'submitted' AND user_id <> $3
             GROUP BY user_id
           ) peers`,
          [attempt.test_id, evaluation.score, userId]
        );
        const cohort = cohortRes.rows[0];
        cohortRank = (cohort?.higher_count || 0) + 1;
      }

      const updAttempt = await client.query(
        `UPDATE cbt_attempts SET
           status = 'submitted',
           submitted_at = NOW(),
           last_saved_at = NOW(),
           time_spent_seconds = $2,
           score = $3,
           max_marks = $4,
           correct_count = $5,
           partial_count = $6,
           wrong_count = $7,
           skipped_count = $8,
           accuracy_pct = $9,
           percentile = $10,
           cohort_rank = $11,
           subject_breakdown = $12::jsonb,
           chapter_breakdown = $13::jsonb,
           topic_breakdown = $14::jsonb,
           difficulty_breakdown = $15::jsonb,
           time_analytics = $16::jsonb,
           changed_answer_summary = $17::jsonb,
           mistake_summary = $18::jsonb,
           attempt_strategy = $19::jsonb,
           auto_submit_reason = CASE WHEN $20 <> '' THEN $20 ELSE auto_submit_reason END,
           predicted_rank = $21::jsonb
         WHERE id = $1
         RETURNING *`,
        [
          attemptId,
          submittedDuration,
          evaluation.score,
          evaluation.max_marks,
          evaluation.correct_count,
          evaluation.partial_count,
          evaluation.wrong_count,
          evaluation.skipped_count,
          evaluation.accuracy_pct,
          percentile,
          cohortRank,
          JSON.stringify(evaluation.subject_breakdown),
          JSON.stringify(evaluation.chapter_breakdown),
          JSON.stringify(evaluation.topic_breakdown),
          JSON.stringify(evaluation.difficulty_breakdown),
          JSON.stringify(evaluation.time_analytics),
          JSON.stringify(evaluation.changed_answer_summary),
          JSON.stringify(evaluation.mistake_summary),
          JSON.stringify(evaluation.attempt_strategy),
          autoSubmitReason,
          predictedRank ? JSON.stringify(predictedRank) : null,
        ]
      );

      // Update aggregate stats on cbt_tests (unique students) & cbt_test_questions
      const updTestRes = await client.query(
        `UPDATE cbt_tests t SET
           avg_score = sub.avg_s,
           top_score = sub.max_s,
           total_attempts_count = sub.cnt
         FROM (
           SELECT COALESCE(AVG(best_s), 0)::numeric(8,2) AS avg_s,
                  COALESCE(MAX(best_s), 0)::numeric(8,2) AS max_s,
                  COUNT(*)::int AS cnt
           FROM (
             SELECT user_id, MAX(score) AS best_s
             FROM cbt_attempts
             WHERE test_id = $1 AND status = 'submitted'
             GROUP BY user_id
           ) per_student
         ) sub
         WHERE t.id = $1
         RETURNING total_attempts_count`,
        [attempt.test_id]
      );

      await client.query(
        `UPDATE cbt_test_questions tq SET
           cohort_attempt_count = agg.cnt,
           cohort_correct_count = agg.corr,
           cohort_avg_time_seconds = agg.avg_t
         FROM (
           SELECT a.question_id,
                  COUNT(*)::int AS cnt,
                  COUNT(*) FILTER (WHERE a.outcome = 'correct')::int AS corr,
                  ROUND(AVG(a.time_spent_seconds), 2) AS avg_t
           FROM cbt_attempt_answers a
           JOIN cbt_attempts att ON att.id = a.attempt_id
           WHERE att.test_id = $1 AND att.status = 'submitted'
           GROUP BY a.question_id
         ) agg
         WHERE tq.test_id = $1 AND tq.question_id = agg.question_id`,
        [attempt.test_id]
      );

      await client.query(
        `UPDATE cbt_test_assignments
         SET status = 'completed'
         WHERE test_id = $1 AND status IN ('assigned', 'started')
           AND UPPER(student_id) = UPPER($2)`,
        [attempt.test_id, studentId]
      );

      return {
        attempt: {
          ...updAttempt.rows[0],
          test_title: testMeta.title,
          category: testMeta.category,
          exam_mode: testMeta.exam_mode,
          duration_minutes: testMeta.duration_minutes,
          test_total_attempts: updTestRes.rows[0]?.total_attempts_count || 1,
        },
      };
    });

    if (finalState.error === 404) return res.status(404).json({ error: "Attempt not found" });

    const policyRes = await query(
      `SELECT
         (SELECT COUNT(*)::int FROM cbt_attempts WHERE test_id = $1 AND user_id = $2) AS attempts_used,
         (SELECT COALESCE(SUM(granted_attempts), 0)::int FROM cbt_reattempt_requests WHERE test_id = $1 AND user_id = $2 AND status = 'approved') AS approved_extra,
         (SELECT status FROM cbt_reattempt_requests WHERE test_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 1) AS req_status`,
      [finalState.attempt.test_id, req.batch.userId]
    );
    const pr = policyRes.rows[0] || {};
    const attemptsUsed = Number(pr.attempts_used || finalState.attempt.attempt_number || 1);
    const allowedAttempts = DEFAULT_MAX_TEST_ATTEMPTS + Number(pr.approved_extra || 0);

    res.json({
      attempt: {
        ...finalState.attempt,
        attempts_used: attemptsUsed,
        allowed_attempts: allowedAttempts,
        reattempt_request_status: pr.req_status || null,
      },
      alreadySubmitted: Boolean(finalState.alreadySubmitted),
    });
  } catch (e) {
    console.error("[cbtStudent/submit]", e.message);
    res.status(500).json({ error: "Failed to evaluate and submit test" });
  }
});

// ── 5. Student Attempt History & Full 6-Section Post-Test Analysis ───────────
router.get("/attempts", async (req, res) => {
  try {
    const r = await query(
      `SELECT a.*, t.title AS test_title, t.batch_plan AS test_batch_plan, t.category, t.exam_mode,
              t.avg_score AS test_avg_score, t.top_score AS test_top_score
       FROM cbt_attempts a
       JOIN cbt_tests t ON t.id = a.test_id
       WHERE a.user_id = $1
         AND (a.student_id = '' OR UPPER(a.student_id) = UPPER($2))
       ORDER BY a.started_at DESC
       LIMIT 50`,
      [req.batch.userId, req.batch.studentId]
    );
    const filtered = r.rows.filter((a) =>
      areBatchPlansCompatible(a.batch_plan || a.test_batch_plan, req.batch.plan)
    );
    res.json({ attempts: filtered });
  } catch (e) {
    console.error("[cbtStudent/attempts]", e.message);
    res.status(500).json({ error: "Failed to load attempts" });
  }
});

router.get("/attempts/:attemptId/analysis", async (req, res) => {
  try {
    const { attemptId } = req.params;
    if (!isUuid(attemptId)) return res.status(400).json({ error: "Invalid attempt id" });

    const attRes = await query(
      `SELECT a.*, t.title AS test_title, t.category, t.exam_mode, t.duration_minutes,
              t.avg_score AS test_avg_score, t.top_score AS test_top_score,
              t.total_attempts_count AS test_total_attempts
       FROM cbt_attempts a
       JOIN cbt_tests t ON t.id = a.test_id
       WHERE a.id = $1 AND a.user_id = $2`,
      [attemptId, req.batch.userId]
    );
    if (!attRes.rows.length) return res.status(404).json({ error: "Attempt not found" });
    const attempt = attRes.rows[0];
    if (attempt.status !== "submitted") {
      return res.status(403).json({ error: "Submit the test before viewing solutions and analytics" });
    }

    const [rawQuestions, ansRes, topicStatsRes] = await Promise.all([
      fetchTestQuestions(query, attempt.test_id),
      query(`SELECT * FROM cbt_attempt_answers WHERE attempt_id = $1`, [attemptId]),
      query(
        `SELECT * FROM cbt_attempt_topic_stats
         WHERE attempt_id = $1
         ORDER BY accuracy_pct ASC, subject, chapter, topic`,
        [attemptId]
      ),
    ]);

    const signedQuestions = await hydrateQuestionsWithSignedUrls(rawQuestions, { includeSolution: true });
    const ansMap = new Map(ansRes.rows.map((a) => [String(a.question_id), a]));

    const review = signedQuestions.map((q) => {
      const ans = ansMap.get(String(q.id)) || {
        question_id: q.id,
        answer_payload: null,
        palette_state: "not_visited",
        time_spent_seconds: 0,
        ideal_time_seconds: q.ideal_time_seconds,
        time_efficiency: "quick_skip",
        awarded_marks: 0,
        outcome: "skipped",
        mistake_tag: "",
        is_bookmarked: false,
        student_note: "",
        mentor_remark: "",
      };
      return {
        ...q,
        attempt_answer: {
          ...ans,
          time_formatted: formatDurationParts(ans.time_spent_seconds).formatted,
          time_parts: formatDurationParts(ans.time_spent_seconds),
          ideal_time_formatted: formatDurationParts(ans.ideal_time_seconds ?? q.ideal_time_seconds).formatted,
        },
      };
    });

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
      review,
    });
  } catch (e) {
    console.error("[cbtStudent/analysis]", e.message);
    res.status(500).json({ error: "Failed to load attempt analysis" });
  }
});

// ── 6. Self-Analysis: Reflection & Per-Question Mistake Tagging ──────────────
router.patch("/attempts/:attemptId/reflection", async (req, res) => {
  try {
    const { attemptId } = req.params;
    if (!isUuid(attemptId)) return res.status(400).json({ error: "Invalid attempt id" });

    const reflection = String(req.body?.self_reflection || "").slice(0, 4000);
    const rawConf = req.body?.self_rated_confidence;
    const conf =
      rawConf === null || rawConf === undefined
        ? null
        : Math.min(5, Math.max(1, Math.round(Number(rawConf))));

    const r = await query(
      `UPDATE cbt_attempts
       SET self_reflection = $1,
           self_rated_confidence = $2
       WHERE id = $3 AND user_id = $4 AND status = 'submitted'
       RETURNING id, self_reflection, self_rated_confidence`,
      [reflection, conf, attemptId, req.batch.userId]
    );
    if (!r.rows.length) return res.status(404).json({ error: "Submitted attempt not found" });
    res.json(r.rows[0]);
  } catch (e) {
    console.error("[cbtStudent/reflection]", e.message);
    res.status(500).json({ error: "Failed to save reflection" });
  }
});

router.patch("/attempts/:attemptId/answers/:questionId/annotate", async (req, res) => {
  try {
    const { attemptId, questionId } = req.params;
    if (!isUuid(attemptId) || !isUuid(questionId)) {
      return res.status(400).json({ error: "Invalid attempt or question id" });
    }

    const mistakeTag = VALID_MISTAKE_TAGS.has(String(req.body?.mistake_tag || ""))
      ? String(req.body?.mistake_tag || "")
      : "";
    const studentNote = String(req.body?.student_note ?? "").slice(0, 2000);
    const takeawayRule = String(req.body?.takeaway_rule ?? "").slice(0, 500);
    const isBookmarked =
      req.body?.is_bookmarked !== undefined ? Boolean(req.body.is_bookmarked) : undefined;

    const updated = await withTransaction(async (client) => {
      const attRes = await client.query(
        `SELECT id, test_id, status FROM cbt_attempts WHERE id = $1 AND user_id = $2`,
        [attemptId, req.batch.userId]
      );
      if (!attRes.rows.length) return { error: 404 };
      if (attRes.rows[0].status !== "submitted") return { error: 403 };
      const testId = attRes.rows[0].test_id;

      const curAnsRes = await client.query(
        `SELECT * FROM cbt_attempt_answers WHERE attempt_id = $1 AND question_id = $2`,
        [attemptId, questionId]
      );
      if (!curAnsRes.rows.length) return { error: 404 };
      const curAns = curAnsRes.rows[0];
      const nextBookmark = isBookmarked !== undefined ? isBookmarked : curAns.is_bookmarked;

      const updAns = await client.query(
        `UPDATE cbt_attempt_answers
         SET mistake_tag = $1,
             student_note = $2,
             is_bookmarked = $3,
             updated_at = NOW()
         WHERE attempt_id = $4 AND question_id = $5
         RETURNING *`,
        [mistakeTag, studentNote, nextBookmark, attemptId, questionId]
      );

      // Recompute mistake_summary on cbt_attempts
      const sumRes = await client.query(
        `SELECT mistake_tag, COUNT(*)::int AS cnt
         FROM cbt_attempt_answers
         WHERE attempt_id = $1 AND mistake_tag <> ''
         GROUP BY mistake_tag`,
        [attemptId]
      );
      const summary = {};
      for (const r of sumRes.rows) summary[r.mistake_tag] = r.cnt;
      await client.query(`UPDATE cbt_attempts SET mistake_summary = $1::jsonb WHERE id = $2`, [
        JSON.stringify(summary),
        attemptId,
      ]);

      // Sync mistake_tag / note / bookmark into persistent Mistake Notebook
      if (nextBookmark || mistakeTag || studentNote || takeawayRule) {
        const qMeta = await client.query(
          `SELECT subject_id, chapter_id, topic_id, subject, chapter, topic
           FROM cbt_questions WHERE id = $1`,
          [questionId]
        );
        const q = qMeta.rows[0] || {};
        const reason = curAns.outcome === "wrong" || curAns.outcome === "partial" ? curAns.outcome : "bookmarked";
        await client.query(
          `INSERT INTO cbt_mistake_notebook
             (user_id, student_id, question_id, source_attempt_id, source_test_id,
              subject_id, chapter_id, topic_id, subject, chapter, topic,
              entry_reason, mistake_tag, student_note, takeaway_rule, review_status, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'pending', NOW())
           ON CONFLICT (user_id, question_id) DO UPDATE SET
             mistake_tag = CASE WHEN EXCLUDED.mistake_tag <> '' THEN EXCLUDED.mistake_tag ELSE cbt_mistake_notebook.mistake_tag END,
             student_note = CASE WHEN EXCLUDED.student_note <> '' THEN EXCLUDED.student_note ELSE cbt_mistake_notebook.student_note END,
             takeaway_rule = CASE WHEN EXCLUDED.takeaway_rule <> '' THEN EXCLUDED.takeaway_rule ELSE cbt_mistake_notebook.takeaway_rule END,
             updated_at = NOW()`,
          [
            req.batch.userId,
            req.batch.studentId,
            questionId,
            attemptId,
            testId,
            q.subject_id || null,
            q.chapter_id || null,
            q.topic_id || null,
            q.subject || "",
            q.chapter || "",
            q.topic || "",
            reason,
            mistakeTag,
            studentNote,
            takeawayRule,
          ]
        );
      }

      return { answer: updAns.rows[0], mistakeSummary: summary };
    });

    if (updated.error === 404) return res.status(404).json({ error: "Answer not found" });
    if (updated.error === 403) return res.status(403).json({ error: "Submit attempt first" });
    res.json(updated);
  } catch (e) {
    console.error("[cbtStudent/annotate]", e.message);
    res.status(500).json({ error: "Failed to annotate answer" });
  }
});

// ── 7. Long-Term Topic Mastery & Mistake Notebook Queue ──────────────────────
router.get("/analytics/overview", async (req, res) => {
  try {
    const sid = req.batch.studentId || "";
    const [topicsRes, recentTestsRes, notebookSummaryRes] = await Promise.all([
      query(
        `SELECT * FROM cbt_student_topic_stats
         WHERE user_id = $1
           AND (student_id = '' OR UPPER(student_id) = UPPER($2))
         ORDER BY accuracy_pct ASC, total_questions DESC`,
        [req.batch.userId, sid]
      ),
      query(
        `SELECT a.id, a.test_id, a.score, a.max_marks, a.accuracy_pct, a.percentile, a.submitted_at,
                a.batch_plan, t.batch_plan AS test_batch_plan
         FROM cbt_attempts a
         JOIN cbt_tests t ON t.id = a.test_id
         WHERE a.user_id = $1 AND a.status = 'submitted'
           AND (a.student_id = '' OR UPPER(a.student_id) = UPPER($2))
         ORDER BY a.submitted_at ASC
         LIMIT 20`,
        [req.batch.userId, sid]
      ),
      query(
        `SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE review_status = 'pending')::int AS pending,
           COUNT(*) FILTER (WHERE review_status = 'retrying')::int AS retrying,
           COUNT(*) FILTER (WHERE review_status = 'mastered')::int AS mastered,
           COUNT(*) FILTER (WHERE review_status <> 'mastered' AND next_review_at <= NOW())::int AS due_today
         FROM cbt_mistake_notebook
         WHERE user_id = $1
           AND (student_id = '' OR UPPER(student_id) = UPPER($2))`,
        [req.batch.userId, sid]
      ),
    ]);

    const scopedTrend = recentTestsRes.rows.filter((r) =>
      areBatchPlansCompatible(r.batch_plan || r.test_batch_plan, req.batch.plan)
    );

    res.json({
      topics: topicsRes.rows,
      scoreTrend: scopedTrend,
      mistakeNotebook: notebookSummaryRes.rows[0] || {
        total: 0,
        pending: 0,
        retrying: 0,
        mastered: 0,
        due_today: 0,
      },
    });
  } catch (e) {
    console.error("[cbtStudent/overview]", e.message);
    res.status(500).json({ error: "Failed to load CBT analytics overview" });
  }
});

router.get("/mistake-notebook", async (req, res) => {
  try {
    const {
      subject = "",
      mistake_tag = "",
      review_status = "",
      due_only = "false",
    } = req.query;

    const where = ["m.user_id = $1"];
    const params = [req.batch.userId];
    if (req.batch.studentId) {
      params.push(req.batch.studentId);
      where.push(`(m.student_id = '' OR UPPER(m.student_id) = UPPER($${params.length}))`);
    }

    if (subject) {
      params.push(subject);
      where.push(`m.subject = $${params.length}`);
    }
    if (mistake_tag) {
      params.push(mistake_tag);
      where.push(`m.mistake_tag = $${params.length}`);
    }
    if (review_status && review_status !== "all") {
      params.push(review_status);
      where.push(`m.review_status = $${params.length}`);
    }
    if (due_only === "true") {
      where.push(`m.review_status <> 'mastered' AND m.next_review_at <= NOW()`);
    }

    const r = await query(
      `SELECT m.*,
              q.difficulty, q.question_type, q.prompt_latex, q.prompt_image_url, q.prompt_images,
              q.options, q.correct_answer, q.solution_latex, q.solution_image_url, q.solution_images,
              q.wrong_answer_explanations, q.ideal_time_seconds,
              t.title AS source_test_title
       FROM cbt_mistake_notebook m
       JOIN cbt_questions q ON q.id = m.question_id
       LEFT JOIN cbt_tests t ON t.id = m.source_test_id
       WHERE ${where.join(" AND ")}
       ORDER BY m.next_review_at ASC, m.severity DESC, m.updated_at DESC
       LIMIT 100`,
      params
    );

    const entries = await hydrateQuestionsWithSignedUrls(r.rows, { includeSolution: true });
    res.json({ entries });
  } catch (e) {
    console.error("[cbtStudent/notebook/list]", e.message);
    res.status(500).json({ error: "Failed to load mistake notebook" });
  }
});

router.patch("/mistake-notebook/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid notebook entry id" });

    const curRes = await query(`SELECT * FROM cbt_mistake_notebook WHERE id = $1 AND user_id = $2`, [
      id,
      req.batch.userId,
    ]);
    if (!curRes.rows.length) return res.status(404).json({ error: "Notebook entry not found" });
    const cur = curRes.rows[0];

    const b = req.body || {};
    const mistakeTag =
      b.mistake_tag !== undefined && VALID_MISTAKE_TAGS.has(String(b.mistake_tag))
        ? String(b.mistake_tag)
        : cur.mistake_tag;
    const reviewStatus = ["pending", "retrying", "mastered"].includes(b.review_status)
      ? b.review_status
      : cur.review_status;

    const r = await query(
      `UPDATE cbt_mistake_notebook
       SET mistake_tag = $1,
           student_note = $2,
           takeaway_rule = $3,
           review_status = $4,
           mastered_at = CASE WHEN $4 = 'mastered' THEN COALESCE(mastered_at, NOW()) ELSE NULL END,
           updated_at = NOW()
       WHERE id = $5 AND user_id = $6
       RETURNING *`,
      [
        mistakeTag,
        b.student_note !== undefined ? String(b.student_note).slice(0, 2000) : cur.student_note,
        b.takeaway_rule !== undefined ? String(b.takeaway_rule).slice(0, 500) : cur.takeaway_rule,
        reviewStatus,
        id,
        req.batch.userId,
      ]
    );
    res.json({ entry: r.rows[0] });
  } catch (e) {
    console.error("[cbtStudent/notebook/patch]", e.message);
    res.status(500).json({ error: "Failed to update mistake notebook entry" });
  }
});

router.post("/mistake-notebook/:id/retry", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid notebook entry id" });

    const entryRes = await query(
      `SELECT m.*, q.question_type, q.correct_answer, q.marks_correct, q.marks_wrong, q.partial_marking,
              q.solution_latex, q.solution_image_url, q.solution_images
       FROM cbt_mistake_notebook m
       JOIN cbt_questions q ON q.id = m.question_id
       WHERE m.id = $1 AND m.user_id = $2`,
      [id, req.batch.userId]
    );
    if (!entryRes.rows.length) return res.status(404).json({ error: "Notebook entry not found" });
    const entry = entryRes.rows[0];

    const evalRes = scoreQuestion(entry, req.body?.answer_payload);
    const solvedCorrectly = evalRes.outcome === "correct";
    const nextRetryCount = Number(entry.retry_count || 0) + 1;
    const sched = nextReviewSchedule(nextRetryCount, solvedCorrectly);

    const upd = await query(
      `UPDATE cbt_mistake_notebook
       SET retry_count = $1,
           review_status = $2,
           last_retried_at = NOW(),
           next_review_at = $3,
           mastered_at = $4,
           updated_at = NOW()
       WHERE id = $5 AND user_id = $6
       RETURNING *`,
      [nextRetryCount, sched.reviewStatus, sched.nextReviewAt, sched.masteredAt, id, req.batch.userId]
    );

    const [hydrated] = await hydrateQuestionsWithSignedUrls([entry], { includeSolution: true });

    res.json({
      outcome: evalRes.outcome,
      solvedCorrectly,
      correct_answer: entry.correct_answer,
      solution_latex: hydrated.solution_latex,
      solution_images: hydrated.solution_images,
      entry: upd.rows[0],
    });
  } catch (e) {
    console.error("[cbtStudent/notebook/retry]", e.message);
    res.status(500).json({ error: "Failed to check retry attempt" });
  }
});

// ── 8. Report Question or Test Portal Issue (Instant Email Alert to Admin) ───
async function handleStudentIssueReport(req, res, explicitQuestionId = null) {
  try {
    const rawQid = explicitQuestionId || req.body?.question_id;
    const questionId = isUuid(rawQid) ? rawQid : null;
    const testId = isUuid(req.body?.test_id) ? req.body.test_id : null;
    const attemptId = isUuid(req.body?.attempt_id) ? req.body.attempt_id : null;

    const validCats = new Set([
      "question_issue",
      "diagram_not_loading",
      "timer_sync",
      "portal_crash",
      "slow_loading",
      "other",
    ]);
    const rawCat = String(req.body?.report_category || (questionId ? "question_issue" : "other")).trim();
    const reportCategory = validCats.has(rawCat) ? rawCat : "other";

    const qno = req.body?.qno != null && Number.isFinite(Number(req.body.qno)) ? Number(req.body.qno) : null;
    const reason = String(req.body?.reason || reportCategory).trim().slice(0, 80);
    const details = String(req.body?.details || "").trim().slice(0, 2000);
    if (!details && !reason) {
      return res.status(400).json({ error: "Please describe the issue before sending" });
    }

    const browserInfo =
      req.body?.browser_info && typeof req.body.browser_info === "object" ? req.body.browser_info : {};

    const ins = await query(
      `INSERT INTO cbt_question_reports
         (question_id, test_id, attempt_id, report_category, qno,
          reported_by_role, reported_by_id, reported_by_email,
          student_name, student_id, batch_plan, reason, details, browser_info)
       VALUES ($1, $2, $3, $4, $5, 'student', $6, $7, $8, $9, $10, $11, $12, $13::jsonb)
       RETURNING *`,
      [
        questionId,
        testId,
        attemptId,
        reportCategory,
        qno,
        req.batch.userId,
        req.batch.email,
        req.batch.name,
        req.batch.studentId,
        req.batch.plan,
        reason,
        details,
        JSON.stringify(browserInfo),
      ]
    );
    const report = ins.rows[0];

    let testTitle = "";
    let questionPrompt = "";
    if (testId) {
      const tr = await query(`SELECT title FROM cbt_tests WHERE id = $1`, [testId]);
      testTitle = tr.rows[0]?.title || "";
    }
    if (questionId) {
      const qr = await query(`SELECT prompt_latex FROM cbt_questions WHERE id = $1`, [questionId]);
      questionPrompt = qr.rows[0]?.prompt_latex || "";
    }

    const emailResult = await sendAdminIssueAlert({ report, testTitle, questionPrompt });

    await query(
      `UPDATE cbt_question_reports
       SET admin_email_sent = $1, admin_email_error = $2
       WHERE id = $3`,
      [Boolean(emailResult.sent), String(emailResult.error || ""), report.id]
    );

    res.status(201).json({
      report: { ...report, admin_email_sent: Boolean(emailResult.sent) },
      emailSent: Boolean(emailResult.sent),
    });
  } catch (e) {
    console.error("[cbtStudent/report]", e.message);
    res.status(500).json({ error: "Failed to submit issue report" });
  }
}

router.post("/reports", (req, res) => handleStudentIssueReport(req, res, null));
router.post("/questions/:questionId/report", (req, res) => handleStudentIssueReport(req, res, req.params.questionId));

// ── 9. Request Admin Permission for Extra Attempt (During/After 3rd Attempt)
router.post("/tests/:testId/reattempt-request", async (req, res) => {
  try {
    const { testId } = req.params;
    if (!isUuid(testId)) return res.status(400).json({ error: "Invalid test id" });

    const { userId, studentId, email, name, plan } = req.batch;
    const reason = String(req.body?.reason || "Requesting an additional attempt after 3 attempts.").trim().slice(0, 1000);

    const testRes = await query(
      `SELECT id, title, batch_plan FROM cbt_tests t
       WHERE t.id = $1
         AND t.is_published = TRUE
         AND t.approval_status = 'approved'
         AND EXISTS (
           SELECT 1 FROM cbt_test_assignments a
           WHERE a.test_id = t.id
             AND UPPER(a.student_id) = UPPER($2)
         )`,
      [testId, studentId]
    );
    if (!testRes.rows.some((t) => areBatchPlansCompatible(t.batch_plan, plan))) {
      return res.status(404).json({ error: "Test not found for your batch" });
    }

    const countsRes = await query(
      `SELECT
         (SELECT COUNT(*)::int FROM cbt_attempts WHERE test_id = $1 AND user_id = $2) AS attempts_used,
         (SELECT COALESCE(SUM(granted_attempts), 0)::int FROM cbt_reattempt_requests WHERE test_id = $1 AND user_id = $2 AND status = 'approved') AS approved_extra`,
      [testId, userId]
    );
    const attemptsUsed = Number(countsRes.rows[0]?.attempts_used || 0);
    const allowedAttempts = DEFAULT_MAX_TEST_ATTEMPTS + Number(countsRes.rows[0]?.approved_extra || 0);

    if (attemptsUsed < DEFAULT_MAX_TEST_ATTEMPTS && attemptsUsed < allowedAttempts) {
      return res.status(400).json({
        error: `You can still start attempts normally (${attemptsUsed}/${allowedAttempts} used). You can request Admin permission during or after your 3rd attempt.`,
      });
    }

    if (attemptsUsed < allowedAttempts) {
      return res.status(400).json({
        error: `You already have permission remaining (${attemptsUsed}/${allowedAttempts} attempts used). You can start the test directly.`,
      });
    }

    const ins = await query(
      `INSERT INTO cbt_reattempt_requests
         (test_id, user_id, student_id, student_name, student_email, batch_plan, attempts_used, reason, status, granted_attempts)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', 1)
       ON CONFLICT (test_id, user_id) WHERE status = 'pending'
       DO UPDATE SET
         reason = EXCLUDED.reason,
         attempts_used = EXCLUDED.attempts_used,
         student_name = EXCLUDED.student_name,
         created_at = NOW()
       RETURNING *`,
      [testId, userId, studentId, name, email, plan, attemptsUsed, reason]
    );

    res.status(201).json({
      request: ins.rows[0],
      attempts_used: attemptsUsed,
      allowed_attempts: allowedAttempts,
    });
  } catch (e) {
    console.error("[cbtStudent/reattempt-request]", e.message);
    res.status(500).json({ error: "Failed to submit re-attempt request" });
  }
});

export default router;
