import express from "express";
import { requireAdmin } from "../middleware/admin.js";
import Enrollment from "../models/Enrollment.js";
import Mentor from "../models/Mentor.js";
import User from "../models/User.js";
import { query, withTransaction } from "../cbt/db.js";
import { generateAccessCode } from "../cbt/alerts.js";
import { areBatchPlansCompatible } from "../cbt/batches.js";
import { planLabel } from "../utils/plans.js";
import { evaluateAttemptSnapshot } from "../cbt/evaluator.js";
import { predictCbtPercentileAndRank } from "../cbt/rankPredictor.js";
import {
  buildAssetPath,
  deleteAsset,
  getBucketName,
  hydrateQuestionsWithSignedUrls,
  uploadImageBase64,
} from "../cbt/storage.js";

const router = express.Router();
router.use(requireAdmin);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(v) {
  return UUID_RE.test(String(v || "").trim());
}

function parseQuestionNumberSpec(spec) {
  const parts = String(spec || "")
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const ordered = [];
  const seen = new Set();

  for (const raw of parts) {
    const cleaned = raw.replace(/^q#?/i, "").replace(/^#/, "");
    const rangeMatch = cleaned.match(/^(\d+)-(\d+)$/);
    if (rangeMatch) {
      let start = Number(rangeMatch[1]);
      let end = Number(rangeMatch[2]);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start <= 0 || end <= 0) continue;
      const step = start <= end ? 1 : -1;
      let steps = 0;
      for (let n = start; step > 0 ? n <= end : n >= end; n += step) {
        if (!seen.has(n)) {
          seen.add(n);
          ordered.push(n);
        }
        steps += 1;
        if (steps >= 200 || ordered.length >= 250) break;
      }
    } else if (/^\d+$/.test(cleaned)) {
      const n = Number(cleaned);
      if (Number.isInteger(n) && n > 0 && !seen.has(n)) {
        seen.add(n);
        ordered.push(n);
      }
    }
    if (ordered.length >= 250) break;
  }

  return ordered;
}

async function resolveHierarchyIds(client, { subjectId, chapterId, topicId, subject, chapter, topic }) {
  let sId = isUuid(subjectId) ? subjectId : null;
  let cId = isUuid(chapterId) ? chapterId : null;
  let tId = isUuid(topicId) ? topicId : null;

  const sName = String(subject || "").trim();
  const cName = String(chapter || "").trim();
  const tName = String(topic || "").trim();

  if (!sId && sName) {
    const subRes = await client.query(
      `INSERT INTO cbt_subjects (name) VALUES ($1)
       ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [sName]
    );
    sId = subRes.rows[0]?.id || null;
  }

  if (!cId && sId && cName) {
    const chRes = await client.query(
      `INSERT INTO cbt_chapters (subject_id, name) VALUES ($1, $2)
       ON CONFLICT (subject_id, name) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [sId, cName]
    );
    cId = chRes.rows[0]?.id || null;
  }

  if (!tId && cId && tName) {
    const tpRes = await client.query(
      `INSERT INTO cbt_topics (chapter_id, name) VALUES ($1, $2)
       ON CONFLICT (chapter_id, name) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [cId, tName]
    );
    tId = tpRes.rows[0]?.id || null;
  }

  return { subjectId: sId, chapterId: cId, topicId: tId };
}

async function syncQuestionAssets(client, questionId, { promptImages = [], solutionImages = [], options = [] }) {
  await client.query(`DELETE FROM cbt_question_assets WHERE question_id = $1`, [questionId]);
  const bucket = getBucketName();

  for (let i = 0; i < promptImages.length; i += 1) {
    const img = promptImages[i];
    if (!img?.path) continue;
    await client.query(
      `INSERT INTO cbt_question_assets
         (question_id, asset_role, storage_bucket, storage_path, alt_text, caption, sort_order)
       VALUES ($1, 'prompt', $2, $3, $4, $5, $6)`,
      [questionId, bucket, img.path, img.alt || "", img.caption || "", img.sort_order || i + 1]
    );
  }

  for (let i = 0; i < solutionImages.length; i += 1) {
    const img = solutionImages[i];
    if (!img?.path) continue;
    await client.query(
      `INSERT INTO cbt_question_assets
         (question_id, asset_role, storage_bucket, storage_path, alt_text, caption, sort_order)
       VALUES ($1, 'solution', $2, $3, $4, $5, $6)`,
      [questionId, bucket, img.path, img.alt || "", img.caption || "", img.sort_order || i + 1]
    );
  }

  for (let i = 0; i < options.length; i += 1) {
    const opt = options[i];
    if (!opt?.image_path) continue;
    await client.query(
      `INSERT INTO cbt_question_assets
         (question_id, asset_role, option_key, storage_bucket, storage_path, sort_order)
       VALUES ($1, 'option', $2, $3, $4, $5)`,
      [questionId, String(opt.key || ""), bucket, opt.image_path, i + 1]
    );
  }
}

// ── Taxonomy (Subject -> Chapter -> Topic) ───────────────────────────────────
router.get("/taxonomy", async (_req, res) => {
  try {
    const [subs, chs, tps] = await Promise.all([
      query(`SELECT id, name, sort_order FROM cbt_subjects ORDER BY sort_order, name`),
      query(`SELECT id, subject_id, name, class_level, sort_order FROM cbt_chapters ORDER BY sort_order, name`),
      query(`SELECT id, chapter_id, name, sort_order FROM cbt_topics ORDER BY sort_order, name`),
    ]);
    res.json({ subjects: subs.rows, chapters: chs.rows, topics: tps.rows });
  } catch (e) {
    console.error("[cbtAdmin/taxonomy]", e.message);
    res.status(500).json({ error: "Failed to load taxonomy" });
  }
});

router.post("/chapters", async (req, res) => {
  try {
    const { subject_id, name, class_level = "", sort_order = 1 } = req.body || {};
    if (!isUuid(subject_id) || !String(name || "").trim()) {
      return res.status(400).json({ error: "subject_id and chapter name are required" });
    }
    const r = await query(
      `INSERT INTO cbt_chapters (subject_id, name, class_level, sort_order)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (subject_id, name)
       DO UPDATE SET class_level = EXCLUDED.class_level, sort_order = EXCLUDED.sort_order
       RETURNING *`,
      [subject_id, String(name).trim(), String(class_level).trim(), Number(sort_order) || 1]
    );
    res.status(201).json({ chapter: r.rows[0] });
  } catch (e) {
    console.error("[cbtAdmin/chapters]", e.message);
    res.status(500).json({ error: "Failed to save chapter" });
  }
});

router.post("/topics", async (req, res) => {
  try {
    const { chapter_id, name, sort_order = 1 } = req.body || {};
    if (!isUuid(chapter_id) || !String(name || "").trim()) {
      return res.status(400).json({ error: "chapter_id and topic name are required" });
    }
    const r = await query(
      `INSERT INTO cbt_topics (chapter_id, name, sort_order)
       VALUES ($1, $2, $3)
       ON CONFLICT (chapter_id, name)
       DO UPDATE SET sort_order = EXCLUDED.sort_order
       RETURNING *`,
      [chapter_id, String(name).trim(), Number(sort_order) || 1]
    );
    res.status(201).json({ topic: r.rows[0] });
  } catch (e) {
    console.error("[cbtAdmin/topics]", e.message);
    res.status(500).json({ error: "Failed to save topic" });
  }
});

// ── Supabase Storage Diagram Upload / Delete ─────────────────────────────────
router.post("/assets/upload", async (req, res) => {
  try {
    const {
      dataUrl,
      base64,
      mimeType,
      subject = "general",
      questionId = "bank",
      role = "prompt",
      optionKey = "",
      altText = "",
      caption = "",
      sortOrder = 1,
    } = req.body || {};

    const payload = dataUrl || base64;
    if (!payload) return res.status(400).json({ error: "Missing image dataUrl or base64" });

    const dataMimeMatch = String(payload).match(/^data:([^;]+);base64,/i);
    const resolvedMime = mimeType || dataMimeMatch?.[1] || "image/webp";

    const storagePath = buildAssetPath({
      subject,
      questionId,
      role,
      optionKey,
      mimeType: resolvedMime,
    });

    const uploaded = await uploadImageBase64({
      dataUrlOrBase64: payload,
      storagePath,
      mimeType: resolvedMime,
    });

    if (isUuid(questionId)) {
      await query(
        `INSERT INTO cbt_question_assets
           (question_id, asset_role, option_key, storage_bucket, storage_path, alt_text, caption, mime_type, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          questionId,
          ["prompt", "solution", "option"].includes(role) ? role : "prompt",
          String(optionKey || ""),
          uploaded.bucket,
          uploaded.storagePath,
          String(altText || ""),
          String(caption || ""),
          uploaded.mimeType,
          Number(sortOrder) || 1,
        ]
      );
    }

    res.status(201).json(uploaded);
  } catch (e) {
    console.error("[cbtAdmin/assets/upload]", e.message);
    res.status(400).json({ error: e.message || "Failed to upload diagram" });
  }
});

router.delete("/assets", async (req, res) => {
  try {
    const storagePath = String(req.body?.storagePath || req.query?.path || "").trim();
    if (!storagePath) return res.status(400).json({ error: "storagePath required" });
    const ok = await deleteAsset(storagePath);
    await query(`DELETE FROM cbt_question_assets WHERE storage_path = $1`, [storagePath]);
    res.json({ deleted: ok });
  } catch (e) {
    console.error("[cbtAdmin/assets/delete]", e.message);
    res.status(400).json({ error: e.message || "Failed to delete asset" });
  }
});

// ── Central Question Bank CRUD ───────────────────────────────────────────────
router.get("/questions", async (req, res) => {
  try {
    const {
      subject = "",
      chapter = "",
      topic = "",
      difficulty = "",
      question_type = "",
      q = "",
      numbers = "",
      sort = "qno_asc",
      active = "true",
      limit = "50",
      offset = "0",
    } = req.query;

    const where = [];
    const params = [];

    if (active !== "all") {
      params.push(active !== "false");
      where.push(`q.is_active = $${params.length}`);
    }
    if (subject) {
      params.push(subject);
      where.push(`q.subject = $${params.length}`);
    }
    if (chapter) {
      params.push(chapter);
      where.push(`q.chapter = $${params.length}`);
    }
    if (topic) {
      params.push(topic);
      where.push(`q.topic = $${params.length}`);
    }
    if (difficulty) {
      params.push(difficulty);
      where.push(`q.difficulty = $${params.length}`);
    }
    if (question_type) {
      params.push(question_type);
      where.push(`q.question_type = $${params.length}`);
    }

    const parsedNumbers = String(numbers).trim() ? parseQuestionNumberSpec(numbers) : [];
    if (String(numbers).trim() && parsedNumbers.length === 0) {
      return res.json({ questions: [], total: 0, next_bank_qno: 1 });
    }
    if (parsedNumbers.length > 0) {
      params.push(parsedNumbers);
      where.push(`q.bank_qno = ANY($${params.length}::int[])`);
    }

    const trimmedSearch = String(q).trim();
    if (trimmedSearch) {
      const numOnlyMatch = trimmedSearch.match(/^(?:q#?|#)?(\d+)$/i);
      if (numOnlyMatch) {
        const searchQno = Number(numOnlyMatch[1]);
        params.push(searchQno);
        const numParamIdx = params.length;
        params.push(`%${trimmedSearch}%`);
        const likeParamIdx = params.length;
        where.push(`(q.bank_qno = $${numParamIdx} OR q.prompt_latex ILIKE $${likeParamIdx} OR q.topic ILIKE $${likeParamIdx} OR q.chapter ILIKE $${likeParamIdx} OR q.question_source ILIKE $${likeParamIdx})`);
      } else {
        params.push(`%${trimmedSearch}%`);
        where.push(`(q.prompt_latex ILIKE $${params.length} OR q.topic ILIKE $${params.length} OR q.chapter ILIKE $${params.length} OR q.question_source ILIKE $${params.length})`);
      }
    }

    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const orderSql =
      sort === "newest"
        ? "ORDER BY q.created_at DESC"
        : sort === "qno_desc"
          ? "ORDER BY q.bank_qno DESC NULLS LAST, q.created_at DESC"
          : "ORDER BY q.bank_qno ASC NULLS LAST, q.created_at ASC";
    const lim = Math.min(500, Math.max(1, Number(limit) || 100));
    const off = Math.max(0, Number(offset) || 0);

    const [rowsRes, countRes, nextQnoRes] = await Promise.all([
      query(
        `SELECT q.*
         FROM cbt_questions q
         ${whereSql}
         ${orderSql}
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, lim, off]
      ),
      query(`SELECT COUNT(*)::int AS total FROM cbt_questions q ${whereSql}`, params),
      query(`SELECT GREATEST(COALESCE(MAX(bank_qno), 0) + 1, 1)::int AS next_qno FROM cbt_questions`),
    ]);

    const questions = await hydrateQuestionsWithSignedUrls(rowsRes.rows, { includeSolution: true });
    res.json({
      questions,
      total: countRes.rows[0]?.total || 0,
      next_bank_qno: nextQnoRes.rows[0]?.next_qno || 1,
    });
  } catch (e) {
    console.error("[cbtAdmin/questions/list]", e.message);
    res.status(500).json({ error: "Failed to load questions" });
  }
});

router.post("/questions/by-numbers", async (req, res) => {
  try {
    const { numbers = "", subject = "" } = req.body || {};
    const parsedNumbers = parseQuestionNumberSpec(numbers);
    if (!parsedNumbers.length) {
      return res.status(400).json({ error: "Enter valid question numbers like: 1, 3, 5-10" });
    }

    const params = [parsedNumbers];
    let subjectSql = "";
    if (String(subject).trim()) {
      params.push(String(subject).trim());
      subjectSql = `AND LOWER(q.subject) = LOWER($${params.length})`;
    }

    const r = await query(
      `SELECT q.*
       FROM cbt_questions q
       WHERE q.is_active = TRUE
         AND q.bank_qno = ANY($1::int[])
         ${subjectSql}`,
      params
    );

    const hydrated = await hydrateQuestionsWithSignedUrls(r.rows, { includeSolution: true });
    const byNum = new Map();
    for (const q of hydrated) {
      if (q.bank_qno != null) byNum.set(Number(q.bank_qno), q);
    }

    const orderedQuestions = [];
    const missingNumbers = [];
    for (const n of parsedNumbers) {
      const hit = byNum.get(n);
      if (hit) orderedQuestions.push(hit);
      else missingNumbers.push(n);
    }

    res.json({
      questions: orderedQuestions,
      requestedNumbers: parsedNumbers,
      missingNumbers,
    });
  } catch (e) {
    console.error("[cbtAdmin/questions/by-numbers]", e.message);
    res.status(500).json({ error: "Failed to pick questions by number" });
  }
});

router.post("/questions", async (req, res) => {
  try {
    const body = req.body || {};
    if (body.correct_answer === undefined || body.correct_answer === null) {
      return res.status(400).json({ error: "correct_answer is required" });
    }

    const rawBankQno = body.bank_qno;
    let explicitBankQno = null;
    if (rawBankQno !== undefined && rawBankQno !== null && String(rawBankQno).trim() !== "") {
      explicitBankQno = Number(rawBankQno);
      if (!Number.isInteger(explicitBankQno) || explicitBankQno <= 0) {
        return res.status(400).json({ error: "Question Number must be a positive whole number (e.g. 1, 2, 15)." });
      }
    }

    const promptImages = Array.isArray(body.prompt_images) ? body.prompt_images : [];
    const solutionImages = Array.isArray(body.solution_images) ? body.solution_images : [];
    const options = Array.isArray(body.options) ? body.options : [];

    const created = await withTransaction(async (client) => {
      const ids = await resolveHierarchyIds(client, {
        subjectId: body.subject_id,
        chapterId: body.chapter_id,
        topicId: body.topic_id,
        subject: body.subject || "Physics",
        chapter: body.chapter || "",
        topic: body.topic || "",
      });

      let resolvedBankQno = explicitBankQno;
      if (resolvedBankQno === null) {
        const nxt = await client.query(
          `SELECT GREATEST(nextval('cbt_questions_bank_qno_seq'), COALESCE((SELECT MAX(bank_qno) FROM cbt_questions), 0) + 1)::int AS n`
        );
        resolvedBankQno = nxt.rows[0].n;
      }

      await client.query(
        `SELECT setval('cbt_questions_bank_qno_seq', GREATEST($1, COALESCE((SELECT MAX(bank_qno) FROM cbt_questions), 0), 1), true)`,
        [resolvedBankQno]
      );

      const ins = await client.query(
        `INSERT INTO cbt_questions
           (bank_qno, subject_id, chapter_id, topic_id, subject, chapter, topic, difficulty, question_type,
            prompt_latex, prompt_image_url, prompt_images, options, correct_answer,
            marks_correct, marks_wrong, partial_marking, ideal_time_seconds, expected_accuracy_pct,
            solution_latex, solution_image_url, solution_images, wrong_answer_explanations,
            question_source, source_year, language)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9,
                 $10, $11, $12::jsonb, $13::jsonb, $14::jsonb,
                 $15, $16, $17, $18, $19,
                 $20, $21, $22::jsonb, $23::jsonb,
                 $24, $25, $26)
         RETURNING *`,
        [
          resolvedBankQno,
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
          body.expected_accuracy_pct != null ? Number(body.expected_accuracy_pct) : null,
          String(body.solution_latex || ""),
          String(body.solution_image_url || ""),
          JSON.stringify(solutionImages),
          JSON.stringify(body.wrong_answer_explanations || {}),
          String(body.question_source || "").trim(),
          body.source_year ? Number(body.source_year) : null,
          String(body.language || "english").trim(),
        ]
      );

      const q = ins.rows[0];
      await syncQuestionAssets(client, q.id, { promptImages, solutionImages, options });
      return q;
    });

    const [hydrated] = await hydrateQuestionsWithSignedUrls([created], { includeSolution: true });
    res.status(201).json({ question: hydrated });
  } catch (e) {
    console.error("[cbtAdmin/questions/create]", e.message);
    if (e?.code === "23505" && String(e?.constraint || "").includes("bank_qno")) {
      return res.status(400).json({ error: `Question Number #${req.body?.bank_qno} is already taken. Leave Question # empty for auto-numbering.` });
    }
    res.status(400).json({ error: e.message || "Failed to create question" });
  }
});

router.patch("/questions/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid question id" });
    const body = req.body || {};

    let nextBankQnoOverride;
    if (body.bank_qno !== undefined) {
      if (body.bank_qno === null || String(body.bank_qno).trim() === "") {
        nextBankQnoOverride = undefined;
      } else {
        const parsedQno = Number(body.bank_qno);
        if (!Number.isInteger(parsedQno) || parsedQno <= 0) {
          return res.status(400).json({ error: "Question Number must be a positive whole number." });
        }
        nextBankQnoOverride = parsedQno;
      }
    }

    const updated = await withTransaction(async (client) => {
      const existing = await client.query(`SELECT * FROM cbt_questions WHERE id = $1`, [id]);
      if (!existing.rows.length) return null;
      const cur = existing.rows[0];

      const nextSubject = body.subject !== undefined ? String(body.subject).trim() : cur.subject;
      const nextChapter = body.chapter !== undefined ? String(body.chapter).trim() : cur.chapter;
      const nextTopic = body.topic !== undefined ? String(body.topic).trim() : cur.topic;

      const ids = await resolveHierarchyIds(client, {
        subjectId: body.subject_id ?? cur.subject_id,
        chapterId: body.chapter_id ?? cur.chapter_id,
        topicId: body.topic_id ?? cur.topic_id,
        subject: nextSubject,
        chapter: nextChapter,
        topic: nextTopic,
      });

      const resolvedBankQno = nextBankQnoOverride !== undefined ? nextBankQnoOverride : cur.bank_qno;
      const promptImages = Array.isArray(body.prompt_images) ? body.prompt_images : cur.prompt_images;
      const solutionImages = Array.isArray(body.solution_images) ? body.solution_images : cur.solution_images;
      const options = Array.isArray(body.options) ? body.options : cur.options;

      const upd = await client.query(
        `UPDATE cbt_questions SET
           bank_qno = $27,
           subject_id = $1, chapter_id = $2, topic_id = $3,
           subject = $4, chapter = $5, topic = $6,
           difficulty = $7, question_type = $8,
           prompt_latex = $9, prompt_image_url = $10, prompt_images = $11::jsonb,
           options = $12::jsonb, correct_answer = $13::jsonb,
           marks_correct = $14, marks_wrong = $15, partial_marking = $16,
           ideal_time_seconds = $17, expected_accuracy_pct = $18,
           solution_latex = $19, solution_image_url = $20, solution_images = $21::jsonb,
           wrong_answer_explanations = $22::jsonb,
           question_source = $23, source_year = $24, is_active = $25,
           revision = cbt_questions.revision + 1,
           updated_at = NOW()
         WHERE id = $26
         RETURNING *`,
        [
          ids.subjectId,
          ids.chapterId,
          ids.topicId,
          nextSubject,
          nextChapter,
          nextTopic,
          body.difficulty ?? cur.difficulty,
          body.question_type ?? cur.question_type,
          body.prompt_latex ?? cur.prompt_latex,
          body.prompt_image_url ?? cur.prompt_image_url,
          JSON.stringify(promptImages),
          JSON.stringify(options),
          JSON.stringify(body.correct_answer !== undefined ? body.correct_answer : cur.correct_answer),
          Number(body.marks_correct ?? cur.marks_correct),
          Number(body.marks_wrong ?? cur.marks_wrong),
          body.partial_marking !== undefined ? Boolean(body.partial_marking) : cur.partial_marking,
          Math.max(15, Number(body.ideal_time_seconds ?? cur.ideal_time_seconds)),
          body.expected_accuracy_pct !== undefined ? body.expected_accuracy_pct : cur.expected_accuracy_pct,
          body.solution_latex ?? cur.solution_latex,
          body.solution_image_url ?? cur.solution_image_url,
          JSON.stringify(solutionImages),
          JSON.stringify(body.wrong_answer_explanations ?? cur.wrong_answer_explanations),
          body.question_source ?? cur.question_source,
          body.source_year !== undefined ? body.source_year : cur.source_year,
          body.is_active !== undefined ? Boolean(body.is_active) : cur.is_active,
          id,
          resolvedBankQno,
        ]
      );

      await syncQuestionAssets(client, id, { promptImages, solutionImages, options });
      if (resolvedBankQno != null) {
        await client.query(
          `SELECT setval('cbt_questions_bank_qno_seq', GREATEST($1, COALESCE((SELECT MAX(bank_qno) FROM cbt_questions), 0), 1), true)`,
          [resolvedBankQno]
        );
      }

      // Bump revision on every test referencing this question so active student sessions pull the fix immediately
      await client.query(
        `UPDATE cbt_tests SET revision = revision + 1, updated_at = NOW()
         WHERE id IN (
           SELECT test_id FROM cbt_test_questions WHERE question_id = $1
           UNION
           SELECT test_id FROM cbt_questions WHERE id = $1 AND test_id IS NOT NULL
         )`,
        [id]
      );

      return upd.rows[0];
    });

    if (!updated) return res.status(404).json({ error: "Question not found" });

    let regradedCount = 0;
    if (body.regradeSubmitted) {
      const affectedTests = await query(
        `SELECT DISTINCT test_id FROM cbt_test_questions WHERE question_id = $1`,
        [id]
      );
      for (const row of affectedTests.rows) {
        regradedCount += await regradeSubmittedAttemptsForTest(row.test_id);
      }
    }

    const [hydrated] = await hydrateQuestionsWithSignedUrls([updated], { includeSolution: true });
    res.json({ question: hydrated, regradedCount });
  } catch (e) {
    console.error("[cbtAdmin/questions/update]", e.message);
    if (e?.code === "23505" && String(e?.constraint || "").includes("bank_qno")) {
      return res.status(400).json({ error: `Question Number #${req.body?.bank_qno} is already used by another question.` });
    }
    res.status(400).json({ error: e.message || "Failed to update question" });
  }
});

router.delete("/questions/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid question id" });
    const r = await query(
      `UPDATE cbt_questions SET is_active = FALSE, updated_at = NOW() WHERE id = $1 RETURNING id`,
      [id]
    );
    if (!r.rows.length) return res.status(404).json({ error: "Question not found" });
    res.json({ deactivated: true, id });
  } catch (e) {
    console.error("[cbtAdmin/questions/delete]", e.message);
    res.status(500).json({ error: "Failed to archive question" });
  }
});

// ── Tests & Paper Assembly ───────────────────────────────────────────────────
router.get("/tests", async (_req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    const r = await query(
      `SELECT t.*,
              (SELECT COUNT(*)::int FROM cbt_test_questions tq WHERE tq.test_id = t.id) AS question_count,
              (SELECT COUNT(DISTINCT UPPER(ta.student_id))::int FROM cbt_test_assignments ta WHERE ta.test_id = t.id) AS assigned_students_count,
              (SELECT COUNT(DISTINCT a.user_id)::int FROM cbt_attempts a WHERE a.test_id = t.id) AS students_attempted_count,
              (SELECT COUNT(DISTINCT a.user_id) FILTER (WHERE a.status = 'submitted')::int FROM cbt_attempts a WHERE a.test_id = t.id) AS students_submitted_count,
              (SELECT COUNT(*) FILTER (WHERE a.status = 'submitted')::int FROM cbt_attempts a WHERE a.test_id = t.id) AS submitted_attempts_count,
              (SELECT COUNT(*) FILTER (WHERE a.status = 'in_progress')::int FROM cbt_attempts a WHERE a.test_id = t.id) AS in_progress_count,
              (SELECT ROUND(AVG(a.score)::numeric, 2) FROM cbt_attempts a WHERE a.test_id = t.id AND a.status = 'submitted') AS live_avg_score,
              (SELECT MAX(a.score) FROM cbt_attempts a WHERE a.test_id = t.id AND a.status = 'submitted') AS live_top_score
       FROM cbt_tests t
       ORDER BY t.created_at DESC`
    );
    res.json({ tests: r.rows });
  } catch (e) {
    console.error("[cbtAdmin/tests/list]", e.message);
    res.status(500).json({ error: "Failed to load tests" });
  }
});

router.get("/tests/:id/attempts", async (req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid test id" });
    const [testRes, attRes] = await Promise.all([
      query(`SELECT id, title, category, exam_mode, subject, total_marks, duration_minutes FROM cbt_tests WHERE id = $1`, [id]),
      query(
        `SELECT id, user_id, student_id, student_name, student_email, batch_plan, attempt_number,
                status, score, max_marks, accuracy_pct, percentile, cohort_rank, predicted_rank,
                correct_count, partial_count, wrong_count, skipped_count, time_spent_seconds,
                subject_breakdown, started_at, submitted_at
         FROM cbt_attempts
         WHERE test_id = $1
         ORDER BY submitted_at DESC NULLS LAST, started_at DESC
         LIMIT 250`,
        [id]
      ),
    ]);
    if (!testRes.rows.length) return res.status(404).json({ error: "Test not found" });

    const rows = attRes.rows || [];
    const sids = [...new Set(rows.map((r) => String(r.student_id || "").trim().toUpperCase()).filter(Boolean))];
    const emails = [...new Set(rows.map((r) => String(r.student_email || "").trim().toLowerCase()).filter(Boolean))];
    const userIds = [...new Set(rows.map((r) => String(r.user_id || "").trim()).filter((v) => /^[a-f\d]{24}$/i.test(v)))];

    const enrOr = [];
    if (sids.length) enrOr.push({ studentId: { $in: sids } });
    if (emails.length) enrOr.push({ email: { $in: emails } });
    if (userIds.length) enrOr.push({ userId: { $in: userIds } });

    const [enrs, users, mentors] = await Promise.all([
      enrOr.length
        ? Enrollment.find({ status: "paid", $or: enrOr })
            .select("studentId userId name email plan accessStatus createdAt")
            .sort({ createdAt: -1 })
            .lean()
        : Promise.resolve([]),
      userIds.length || emails.length
        ? User.find({
            $or: [
              ...(userIds.length ? [{ _id: { $in: userIds } }] : []),
              ...(emails.length ? [{ email: { $in: emails } }] : []),
            ],
          })
            .select("_id name email")
            .lean()
        : Promise.resolve([]),
      Mentor.find({ active: true }).select("name students").lean(),
    ]);

    const enrBySid = new Map();
    const enrByEmail = new Map();
    const enrByUserId = new Map();
    for (const e of enrs) {
      const sid = String(e.studentId || "").trim().toUpperCase();
      const em = String(e.email || "").trim().toLowerCase();
      const uid = e.userId ? String(e.userId) : "";
      if (sid && !enrBySid.has(sid)) enrBySid.set(sid, e);
      if (em && !enrByEmail.has(em)) enrByEmail.set(em, e);
      if (uid && !enrByUserId.has(uid)) enrByUserId.set(uid, e);
    }

    const userById = new Map(users.map((u) => [String(u._id), u]));
    const userByEmail = new Map(users.map((u) => [String(u.email || "").toLowerCase(), u]));
    const mentorNamesBySid = new Map();
    for (const m of mentors) {
      for (const rawS of m.students || []) {
        const s = String(rawS || "").trim().toUpperCase();
        if (!s) continue;
        if (!mentorNamesBySid.has(s)) mentorNamesBySid.set(s, []);
        mentorNamesBySid.get(s).push(m.name);
      }
    }

    const enriched = rows.map((a) => {
      const rawSid = String(a.student_id || "").trim().toUpperCase();
      const rawEm = String(a.student_email || "").trim().toLowerCase();
      const rawUid = String(a.user_id || "").trim();
      const matchedEnr =
        (rawSid && enrBySid.get(rawSid)) ||
        (rawUid && enrByUserId.get(rawUid)) ||
        (rawEm && enrByEmail.get(rawEm)) ||
        null;
      const matchedUser =
        (rawUid && userById.get(rawUid)) ||
        (rawEm && userByEmail.get(rawEm)) ||
        null;

      const resolvedSid = rawSid || String(matchedEnr?.studentId || "").trim().toUpperCase();
      const resolvedName =
        (matchedEnr?.name && matchedEnr.name.trim()) ||
        (matchedUser?.name && matchedUser.name.trim()) ||
        (a.student_name && a.student_name.trim()) ||
        rawEm ||
        "Student";
      const resolvedEmail = rawEm || String(matchedEnr?.email || matchedUser?.email || "").toLowerCase();
      const resolvedPlan = String(a.batch_plan || matchedEnr?.plan || "");

      return {
        ...a,
        student_id: resolvedSid,
        student_name: resolvedName,
        student_email: resolvedEmail,
        batch_plan: resolvedPlan,
        batch_label: resolvedPlan ? planLabel(resolvedPlan) : "",
        mentor_names: resolvedSid ? (mentorNamesBySid.get(resolvedSid) || []) : [],
        score: a.score != null ? Number(a.score) : 0,
        max_marks: a.max_marks != null ? Number(a.max_marks) : Number(testRes.rows[0].total_marks || 0),
        accuracy_pct: a.accuracy_pct != null ? Number(a.accuracy_pct) : 0,
        percentile: a.percentile != null ? Number(a.percentile) : null,
        correct_count: Number(a.correct_count || 0),
        partial_count: Number(a.partial_count || 0),
        wrong_count: Number(a.wrong_count || 0),
        skipped_count: Number(a.skipped_count || 0),
        time_spent_seconds: Number(a.time_spent_seconds || 0),
      };
    });

    const submittedRows = enriched.filter((r) => r.status === "submitted");
    const uniqueStudents = new Set(enriched.map((r) => r.student_id || r.user_id || r.student_email)).size;
    const avgScore = submittedRows.length
      ? Math.round((submittedRows.reduce((s, r) => s + r.score, 0) / submittedRows.length) * 100) / 100
      : null;
    const topScore = submittedRows.length
      ? Math.max(...submittedRows.map((r) => r.score))
      : null;
    const avgAccuracy = submittedRows.length
      ? Math.round((submittedRows.reduce((s, r) => s + r.accuracy_pct, 0) / submittedRows.length) * 100) / 100
      : null;

    res.json({
      test: testRes.rows[0],
      attempts: enriched,
      summary: {
        totalAttempts: enriched.length,
        uniqueStudents,
        submittedCount: submittedRows.length,
        liveCount: enriched.filter((r) => r.status !== "submitted").length,
        avgScore,
        topScore,
        avgAccuracy,
      },
    });
  } catch (e) {
    console.error("[cbtAdmin/tests/attempts]", e.message);
    res.status(500).json({ error: "Failed to load test attempts" });
  }
});

router.post("/tests", async (req, res) => {
  try {
    const b = req.body || {};
    if (!String(b.title || "").trim()) return res.status(400).json({ error: "Test title is required" });

    const createdTest = await withTransaction(async (client) => {
      const r = await client.query(
        `INSERT INTO cbt_tests
           (title, batch_plan, category, exam_mode, subject, chapter,
            duration_minutes, total_marks, instructions, is_published, published_to_mentors, require_access_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING *`,
        [
          String(b.title).trim(),
          String(b.batch_plan || "mentor-jee-2027").trim(),
          ["daily", "weekly", "full", "chapter"].includes(b.category) ? b.category : "full",
          ["jee_main", "jee_advanced", "chapter", "custom"].includes(b.exam_mode) ? b.exam_mode : "jee_main",
          String(b.subject || "").trim(),
          String(b.chapter || "").trim(),
          Math.min(600, Math.max(1, Number(b.duration_minutes || 180))),
          Number(b.total_marks || 300),
          String(b.instructions || ""),
          Boolean(b.is_published),
          Boolean(b.published_to_mentors),
          false,
        ]
      );
      const t = r.rows[0];

      // Create initial sections for the selected subjects cleanly
      const subNames = Array.isArray(b.subjects) && b.subjects.length > 0
        ? b.subjects
        : String(b.subject || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);

      for (let i = 0; i < subNames.length; i += 1) {
        const sName = subNames[i];
        const sLookup = await client.query(
          `SELECT id FROM cbt_subjects WHERE LOWER(name) = LOWER($1) LIMIT 1`,
          [sName]
        );
        await client.query(
          `INSERT INTO cbt_sections (test_id, name, subject_id, sort_order, marks_correct, marks_wrong, partial_marking)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            t.id,
            sName,
            sLookup.rows[0]?.id || null,
            i + 1,
            Number(b.marks_correct ?? 4),
            Number(b.marks_wrong ?? -1),
            t.exam_mode === "jee_advanced",
          ]
        );
      }

      return { ...t, question_count: 0 };
    });

    res.status(201).json({ test: createdTest });
  } catch (e) {
    console.error("[cbtAdmin/tests/create]", e.message);
    res.status(400).json({ error: e.message || "Failed to create test" });
  }
});

router.delete("/tests/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid test id" });

    const deleted = await withTransaction(async (client) => {
      const attUsers = await client.query(
        `SELECT DISTINCT user_id FROM cbt_attempts WHERE test_id = $1`,
        [id]
      );
      const userIds = attUsers.rows.map((r) => r.user_id).filter(Boolean);

      await client.query(`DELETE FROM cbt_question_reports WHERE test_id = $1`, [id]);
      await client.query(`DELETE FROM cbt_mistake_notebook WHERE source_test_id = $1`, [id]);

      const del = await client.query(`DELETE FROM cbt_tests WHERE id = $1 RETURNING id, title`, [id]);
      if (!del.rows.length) return null;

      // Refresh cumulative topic mastery stats for students whose attempts were removed
      if (userIds.length > 0) {
        await client.query(`DELETE FROM cbt_student_topic_stats WHERE user_id = ANY($1::text[])`, [userIds]);
        await client.query(
          `INSERT INTO cbt_student_topic_stats
             (user_id, student_id, subject_id, chapter_id, topic_id,
              subject, chapter, topic, total_questions, correct_count, partial_count,
              wrong_count, skipped_count, total_time_seconds, avg_time_seconds,
              overtime_count, accuracy_pct, mastery_status, last_attempted_at)
           SELECT
             ats.user_id,
             MAX(a.student_id) AS student_id,
             (ARRAY_AGG(ats.subject_id) FILTER (WHERE ats.subject_id IS NOT NULL))[1],
             (ARRAY_AGG(ats.chapter_id) FILTER (WHERE ats.chapter_id IS NOT NULL))[1],
             (ARRAY_AGG(ats.topic_id) FILTER (WHERE ats.topic_id IS NOT NULL))[1],
             ats.subject,
             ats.chapter,
             ats.topic,
             SUM(ats.total_questions)::int,
             SUM(ats.correct_count)::int,
             SUM(ats.partial_count)::int,
             SUM(ats.wrong_count)::int,
             SUM(ats.skipped_count)::int,
             SUM(ats.total_time_seconds)::int,
             ROUND(SUM(ats.total_time_seconds)::numeric / NULLIF(SUM(ats.total_questions), 0), 2),
             SUM(ats.overtime_count)::int,
             COALESCE(ROUND(
               100.0 * SUM(ats.correct_count) /
               NULLIF(SUM(ats.correct_count) + SUM(ats.partial_count) + SUM(ats.wrong_count), 0), 2
             ), 0),
             CASE
               WHEN SUM(ats.correct_count) + SUM(ats.partial_count) + SUM(ats.wrong_count) = 0 THEN 'average'
               WHEN (100.0 * SUM(ats.correct_count) / (SUM(ats.correct_count) + SUM(ats.partial_count) + SUM(ats.wrong_count))) >= 75 THEN 'strong'
               WHEN (100.0 * SUM(ats.correct_count) / (SUM(ats.correct_count) + SUM(ats.partial_count) + SUM(ats.wrong_count))) >= 45 THEN 'average'
               ELSE 'weak'
             END,
             MAX(ats.created_at)
           FROM cbt_attempt_topic_stats ats
           JOIN cbt_attempts a ON a.id = ats.attempt_id
           WHERE ats.user_id = ANY($1::text[])
           GROUP BY ats.user_id, ats.subject, ats.chapter, ats.topic`,
          [userIds]
        );
      }

      return del.rows[0];
    });

    if (!deleted) return res.status(404).json({ error: "Test not found" });
    res.json({ deleted: true, test: deleted });
  } catch (e) {
    console.error("[cbtAdmin/tests/delete]", e.message);
    res.status(500).json({ error: "Failed to delete test" });
  }
});

router.get("/tests/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid test id" });

    const [testRes, secRes, qRes, assignRes] = await Promise.all([
      query(`SELECT * FROM cbt_tests WHERE id = $1`, [id]),
      query(`SELECT * FROM cbt_sections WHERE test_id = $1 ORDER BY sort_order, name`, [id]),
      query(
        `SELECT tq.id AS mapping_id, tq.section_id, tq.qno,
                COALESCE(tq.marks_correct, q.marks_correct) AS marks_correct,
                COALESCE(tq.marks_wrong, q.marks_wrong) AS marks_wrong,
                COALESCE(tq.partial_marking, q.partial_marking) AS partial_marking,
                COALESCE(tq.ideal_time_seconds, q.ideal_time_seconds) AS ideal_time_seconds,
                tq.cohort_attempt_count, tq.cohort_correct_count, tq.cohort_avg_time_seconds,
                q.*
         FROM cbt_test_questions tq
         JOIN cbt_questions q ON q.id = tq.question_id
         WHERE tq.test_id = $1
         ORDER BY tq.qno ASC`,
        [id]
      ),
      query(`SELECT DISTINCT UPPER(student_id) AS student_id FROM cbt_test_assignments WHERE test_id = $1`, [id]),
    ]);

    if (!testRes.rows.length) return res.status(404).json({ error: "Test not found" });
    const questions = await hydrateQuestionsWithSignedUrls(qRes.rows, { includeSolution: true });
    const assignedStudentIds = assignRes.rows.map((r) => r.student_id).filter(Boolean);
    res.json({
      test: { ...testRes.rows[0], assigned_students_count: assignedStudentIds.length },
      sections: secRes.rows,
      questions,
      assigned_student_ids: assignedStudentIds,
    });
  } catch (e) {
    console.error("[cbtAdmin/tests/get]", e.message);
    res.status(500).json({ error: "Failed to load test paper" });
  }
});

router.patch("/tests/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid test id" });
    const b = req.body || {};
    const curRes = await query(`SELECT * FROM cbt_tests WHERE id = $1`, [id]);
    if (!curRes.rows.length) return res.status(404).json({ error: "Test not found" });
    const cur = curRes.rows[0];

    const approvalStatus = ["pending_approval", "approved", "rejected"].includes(b.approval_status)
      ? b.approval_status
      : cur.approval_status;

    const r = await query(
      `UPDATE cbt_tests SET
         title = $1, batch_plan = $2, category = $3, exam_mode = $4,
         subject = $5, chapter = $6, duration_minutes = $7, total_marks = $8,
         instructions = $9, is_published = $10, published_to_mentors = $11,
         require_access_code = $12,
         approval_status = $13::varchar,
         approved_by = CASE WHEN $13::varchar = 'approved' THEN 'admin' ELSE approved_by END,
         approved_at = CASE WHEN $13::varchar = 'approved' THEN COALESCE(approved_at, NOW()) ELSE approved_at END,
         rejection_reason = $14,
         revision = cbt_tests.revision + 1,
         updated_at = NOW()
       WHERE id = $15
       RETURNING *`,
      [
        b.title !== undefined ? String(b.title).trim() : cur.title,
        b.batch_plan !== undefined ? String(b.batch_plan).trim() : cur.batch_plan,
        b.category ?? cur.category,
        b.exam_mode ?? cur.exam_mode,
        b.subject !== undefined ? String(b.subject).trim() : cur.subject,
        b.chapter !== undefined ? String(b.chapter).trim() : cur.chapter,
        b.duration_minutes !== undefined ? Math.min(600, Math.max(1, Number(b.duration_minutes))) : cur.duration_minutes,
        b.total_marks !== undefined ? Number(b.total_marks) : cur.total_marks,
        b.instructions !== undefined ? String(b.instructions) : cur.instructions,
        b.is_published !== undefined ? Boolean(b.is_published) : cur.is_published,
        b.published_to_mentors !== undefined ? Boolean(b.published_to_mentors) : Boolean(cur.published_to_mentors),
        b.require_access_code !== undefined ? Boolean(b.require_access_code) : cur.require_access_code,
        approvalStatus,
        b.rejection_reason !== undefined ? String(b.rejection_reason) : cur.rejection_reason,
        id,
      ]
    );
    res.json({ test: r.rows[0] });
  } catch (e) {
    console.error("[cbtAdmin/tests/patch]", e.message);
    res.status(400).json({ error: e.message || "Failed to update test" });
  }
});

// Replace sections and question mapping for a test
router.put("/tests/:id/questions", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid test id" });
    const { sections = [], items = [] } = req.body || {};

    const result = await withTransaction(async (client) => {
      const testExists = await client.query(`SELECT id FROM cbt_tests WHERE id = $1`, [id]);
      if (!testExists.rows.length) return null;

      await client.query(`DELETE FROM cbt_test_questions WHERE test_id = $1`, [id]);
      await client.query(`DELETE FROM cbt_sections WHERE test_id = $1`, [id]);

      const secMap = new Map();
      if (sections.length > 0) {
        const secIns = await client.query(
          `INSERT INTO cbt_sections (test_id, name, subject_id, sort_order, marks_correct, marks_wrong, partial_marking)
           SELECT $1, u.name, u.sid, u.ord, u.mc, u.mw, u.pm
           FROM UNNEST($2::text[], $3::uuid[], $4::int[], $5::numeric[], $6::numeric[], $7::boolean[])
             AS u(name, sid, ord, mc, mw, pm)
           RETURNING *`,
          [
            id,
            sections.map((s, i) => String(s.name || `Section ${i + 1}`).trim()),
            sections.map((s) => (isUuid(s.subject_id) ? s.subject_id : null)),
            sections.map((s, i) => Number(s.sort_order ?? i + 1)),
            sections.map((s) => Number(s.marks_correct ?? 4)),
            sections.map((s) => Number(s.marks_wrong ?? -1)),
            sections.map((s) => Boolean(s.partial_marking)),
          ]
        );
        for (let i = 0; i < secIns.rows.length; i += 1) {
          const createdSec = secIns.rows[i];
          const s = sections[i];
          if (s?.tempKey) secMap.set(String(s.tempKey), createdSec.id);
          secMap.set(createdSec.name.toLowerCase(), createdSec.id);
        }
      }

      const qIds = items.map((item, i) => {
        if (!isUuid(item.question_id)) throw new Error(`Invalid question_id at index ${i}`);
        return item.question_id;
      });

      const marksMap = new Map();
      if (qIds.length > 0) {
        const qRows = await client.query(
          `SELECT id, marks_correct FROM cbt_questions WHERE id = ANY($1::uuid[])`,
          [[...new Set(qIds)]]
        );
        for (const r of qRows.rows) {
          marksMap.set(String(r.id), Number(r.marks_correct ?? 4));
        }
      }

      let totalMaxMarks = 0;
      const resolvedRows = items.map((item, i) => {
        const qDefault = marksMap.get(String(item.question_id));
        if (qDefault === undefined) throw new Error(`Question not found: ${item.question_id}`);
        const effectiveMarks = Number(item.marks_correct ?? qDefault ?? 4);
        totalMaxMarks += effectiveMarks;
        const resolvedSectionId = isUuid(item.section_id)
          ? item.section_id
          : secMap.get(String(item.sectionKey || item.sectionName || "").toLowerCase()) || null;
        return {
          sectionId: resolvedSectionId,
          questionId: item.question_id,
          qno: Number(item.qno || i + 1),
          marksCorrect: item.marks_correct != null ? Number(item.marks_correct) : null,
          marksWrong: item.marks_wrong != null ? Number(item.marks_wrong) : null,
          partialMarking: item.partial_marking != null ? Boolean(item.partial_marking) : null,
          idealTime: item.ideal_time_seconds != null ? Number(item.ideal_time_seconds) : null,
        };
      });

      if (resolvedRows.length > 0) {
        await client.query(
          `INSERT INTO cbt_test_questions
             (test_id, section_id, question_id, qno, marks_correct, marks_wrong, partial_marking, ideal_time_seconds)
           SELECT $1, u.sid, u.qid, u.qno, u.mc, u.mw, u.pm, u.its
           FROM UNNEST($2::uuid[], $3::uuid[], $4::int[], $5::numeric[], $6::numeric[], $7::boolean[], $8::int[])
             AS u(sid, qid, qno, mc, mw, pm, its)`,
          [
            id,
            resolvedRows.map((r) => r.sectionId),
            resolvedRows.map((r) => r.questionId),
            resolvedRows.map((r) => r.qno),
            resolvedRows.map((r) => r.marksCorrect),
            resolvedRows.map((r) => r.marksWrong),
            resolvedRows.map((r) => r.partialMarking),
            resolvedRows.map((r) => r.idealTime),
          ]
        );
      }

      if (items.length > 0 && req.body?.recomputeTotalMarks !== false) {
        await client.query(
          `UPDATE cbt_tests SET total_marks = $1, revision = revision + 1, updated_at = NOW() WHERE id = $2`,
          [totalMaxMarks, id]
        );
      } else {
        await client.query(`UPDATE cbt_tests SET revision = revision + 1, updated_at = NOW() WHERE id = $1`, [id]);
      }

      return { questionCount: items.length, totalMarks: totalMaxMarks };
    });

    if (!result) return res.status(404).json({ error: "Test not found" });
    res.json(result);
  } catch (e) {
    console.error("[cbtAdmin/tests/assemble]", e.message);
    res.status(400).json({ error: e.message || "Failed to assemble test questions" });
  }
});

// ── Helper: Re-evaluate Submitted Attempts After Live Fix ────────────────────
async function regradeSubmittedAttemptsForTest(testId) {
  return withTransaction(async (client) => {
    const qRes = await client.query(
      `SELECT tq.section_id, tq.qno,
              COALESCE(tq.marks_correct, q.marks_correct) AS marks_correct,
              COALESCE(tq.marks_wrong, q.marks_wrong) AS marks_wrong,
              COALESCE(tq.partial_marking, q.partial_marking) AS partial_marking,
              COALESCE(tq.ideal_time_seconds, q.ideal_time_seconds) AS ideal_time_seconds,
              q.id, q.subject_id, q.chapter_id, q.topic_id,
              q.subject, q.chapter, q.topic, q.difficulty, q.question_type, q.correct_answer
       FROM cbt_test_questions tq
       JOIN cbt_questions q ON q.id = tq.question_id
       WHERE tq.test_id = $1
       ORDER BY tq.qno ASC`,
      [testId]
    );
    if (!qRes.rows.length) return 0;

    const testMetaRes = await client.query(`SELECT category, exam_mode FROM cbt_tests WHERE id = $1`, [testId]);
    const testMeta = testMetaRes.rows[0] || {};
    const isFullSyllabusJee =
      testMeta.category === "full" &&
      (testMeta.exam_mode === "jee_main" || testMeta.exam_mode === "jee_advanced");

    const attRes = await client.query(
      `SELECT id, user_id FROM cbt_attempts WHERE test_id = $1 AND status = 'submitted' FOR UPDATE`,
      [testId]
    );
    if (!attRes.rows.length) return 0;

    for (const att of attRes.rows) {
      const ansRes = await client.query(`SELECT * FROM cbt_attempt_answers WHERE attempt_id = $1`, [att.id]);
      const evaluation = evaluateAttemptSnapshot({ questions: qRes.rows, answerRows: ansRes.rows });

      for (const ea of evaluation.evaluatedAnswers) {
        await client.query(
          `UPDATE cbt_attempt_answers SET
             awarded_marks = $3,
             outcome = $4,
             time_efficiency = $5,
             answer_switch_outcome = $6,
             updated_at = NOW()
           WHERE attempt_id = $1 AND question_id = $2`,
          [att.id, ea.question_id, ea.awarded_marks, ea.outcome, ea.time_efficiency, ea.answer_switch_outcome]
        );
      }

      let percentile = null;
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
      }

      await client.query(
        `UPDATE cbt_attempts SET
           score = $2, max_marks = $3, correct_count = $4, partial_count = $5,
           wrong_count = $6, skipped_count = $7, accuracy_pct = $8,
           percentile = $9,
           predicted_rank = $10::jsonb,
           subject_breakdown = $11::jsonb, chapter_breakdown = $12::jsonb,
           topic_breakdown = $13::jsonb, difficulty_breakdown = $14::jsonb,
           time_analytics = $15::jsonb, changed_answer_summary = $16::jsonb
         WHERE id = $1`,
        [
          att.id,
          evaluation.score,
          evaluation.max_marks,
          evaluation.correct_count,
          evaluation.partial_count,
          evaluation.wrong_count,
          evaluation.skipped_count,
          evaluation.accuracy_pct,
          percentile,
          predictedRank ? JSON.stringify(predictedRank) : null,
          JSON.stringify(evaluation.subject_breakdown),
          JSON.stringify(evaluation.chapter_breakdown),
          JSON.stringify(evaluation.topic_breakdown),
          JSON.stringify(evaluation.difficulty_breakdown),
          JSON.stringify(evaluation.time_analytics),
          JSON.stringify(evaluation.changed_answer_summary),
        ]
      );
    }

    if (isFullSyllabusJee) {
      await client.query(
        `UPDATE cbt_attempts a SET
           cohort_rank = (
             SELECT COUNT(*)::int + 1
             FROM (
               SELECT user_id, MAX(score) AS best_s
               FROM cbt_attempts
               WHERE test_id = $1 AND status = 'submitted' AND user_id <> a.user_id
               GROUP BY user_id
             ) peers
             WHERE peers.best_s > a.score
           )
         WHERE a.test_id = $1 AND a.status = 'submitted'`,
        [testId]
      );
    }

    await client.query(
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
           FROM cbt_attempts WHERE test_id = $1 AND status = 'submitted'
           GROUP BY user_id
         ) per_student
       ) sub
       WHERE t.id = $1`,
      [testId]
    );

    return attRes.rows.length;
  });
}

router.post("/tests/:id/approve", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid test id" });
    const approved = req.body?.approved !== false;
    const publish = req.body?.publish !== undefined ? Boolean(req.body.publish) : approved;
    const rejectionReason = String(req.body?.rejection_reason || "");

    const r = await query(
      `UPDATE cbt_tests SET
         approval_status = $1::varchar,
         is_published = $2,
         published_to_mentors = COALESCE($5::boolean, published_to_mentors),
         approved_by = 'admin',
         approved_at = CASE WHEN $1::varchar = 'approved' THEN NOW() ELSE approved_at END,
         rejection_reason = $3,
         revision = revision + 1,
         updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [
        approved ? "approved" : "rejected",
        publish,
        rejectionReason,
        id,
        req.body?.published_to_mentors !== undefined ? Boolean(req.body.published_to_mentors) : null,
      ]
    );
    if (!r.rows.length) return res.status(404).json({ error: "Test not found" });
    res.json({ test: r.rows[0] });
  } catch (e) {
    console.error("[cbtAdmin/tests/approve]", e.message);
    res.status(400).json({ error: "Failed to update test approval" });
  }
});

router.post("/tests/:id/regrade", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid test id" });
    const regradedCount = await regradeSubmittedAttemptsForTest(id);
    res.json({ ok: true, regradedCount });
  } catch (e) {
    console.error("[cbtAdmin/tests/regrade]", e.message);
    res.status(500).json({ error: "Failed to regrade submitted attempts" });
  }
});

// ── Direct Admin Upload & Assign Test to Selected Students ───────────────────
router.post("/tests/:id/assign-students", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid test id" });

    const requestedSids = Array.isArray(req.body?.student_ids)
      ? [...new Set(req.body.student_ids.map((s) => String(s || "").trim().toUpperCase()).filter(Boolean))]
      : [];
    const sync = req.body?.sync !== false;
    const note = String(req.body?.note || "Assigned directly by Campus Point Admin.").slice(0, 1000);

    const [testRes, qCountRes] = await Promise.all([
      query(`SELECT * FROM cbt_tests WHERE id = $1`, [id]),
      query(`SELECT COUNT(*)::int AS cnt FROM cbt_test_questions WHERE test_id = $1`, [id]),
    ]);
    if (!testRes.rows.length) return res.status(404).json({ error: "Test not found" });
    const testRow = testRes.rows[0];
    const qCount = Number(qCountRes.rows[0]?.cnt || 0);
    if (requestedSids.length > 0 && qCount === 0) {
      return res.status(400).json({ error: "Add at least 1 question to this test paper before uploading to students." });
    }

    const enrollments = requestedSids.length
      ? await Enrollment.find({
          status: "paid",
          studentId: { $in: requestedSids },
        })
          .select("studentId name email plan accessStatus createdAt")
          .sort({ createdAt: -1 })
          .lean()
      : [];

    const enrBySid = new Map();
    for (const e of enrollments) {
      const sid = String(e.studentId || "").trim().toUpperCase();
      if (sid && !enrBySid.has(sid)) enrBySid.set(sid, e);
    }

    const validStudents = [];
    const skippedRevoked = [];
    const skippedBatchMismatch = [];

    for (const sid of requestedSids) {
      const enr = enrBySid.get(sid);
      if (!enr) continue;
      if (enr.accessStatus === "revoked") {
        skippedRevoked.push(sid);
        continue;
      }
      if (testRow.batch_plan !== "all" && !areBatchPlansCompatible(testRow.batch_plan, enr.plan)) {
        skippedBatchMismatch.push(`${sid} (${enr.plan})`);
        continue;
      }
      validStudents.push({
        studentId: sid,
        email: String(enr.email || "").trim().toLowerCase(),
        plan: String(enr.plan || "").trim(),
      });
    }

    if (requestedSids.length > 0 && validStudents.length === 0) {
      const reasons = [];
      if (skippedRevoked.length) reasons.push(`revoked access: ${skippedRevoked.join(", ")}`);
      if (skippedBatchMismatch.length) reasons.push(`different batch from "${testRow.batch_plan}": ${skippedBatchMismatch.join(", ")}`);
      return res.status(400).json({
        error: `No eligible students selected (${reasons.join("; ") || "not found"}).`,
      });
    }

    const validSids = validStudents.map((s) => s.studentId);

    const out = await withTransaction(async (client) => {
      // Mark test published/approved & code-free once assigned/uploaded
      if (validStudents.length > 0) {
        await client.query(
          `UPDATE cbt_tests
           SET is_published = TRUE, approval_status = 'approved', require_access_code = FALSE, updated_at = NOW()
           WHERE id = $1`,
          [id]
        );
      }

      let assignedCount = 0;
      let alreadyAssignedCount = 0;
      for (const st of validStudents) {
        const existing = await client.query(
          `SELECT id FROM cbt_test_assignments WHERE test_id = $1 AND UPPER(student_id) = UPPER($2) LIMIT 1`,
          [id, st.studentId]
        );
        if (!existing.rows.length) {
          await client.query(
            `INSERT INTO cbt_test_assignments
               (test_id, mentor_id, mentor_name, student_id, student_email, batch_plan, status, note)
             VALUES ($1, '', 'Admin', $2, $3, $4, 'assigned', $5)`,
            [id, st.studentId, st.email, st.plan, note]
          );
          assignedCount += 1;
        } else {
          await client.query(
            `UPDATE cbt_test_assignments
             SET student_email = $2, batch_plan = $3, note = $4
             WHERE id = $1`,
            [existing.rows[0].id, st.email, st.plan, note]
          );
          alreadyAssignedCount += 1;
        }
      }

      let removedCount = 0;
      if (sync) {
        const delRes = validSids.length
          ? await client.query(
              `DELETE FROM cbt_test_assignments
               WHERE test_id = $1 AND status = 'assigned' AND NOT (UPPER(student_id) = ANY($2::text[]))`,
              [id, validSids]
            )
          : await client.query(
              `DELETE FROM cbt_test_assignments WHERE test_id = $1 AND status = 'assigned'`,
              [id]
            );
        removedCount = delRes.rowCount || 0;
      }

      const finalAssigns = await client.query(
        `SELECT DISTINCT UPPER(student_id) AS student_id FROM cbt_test_assignments WHERE test_id = $1`,
        [id]
      );
      return {
        assignedCount,
        alreadyAssignedCount,
        removedCount,
        assigned_student_ids: finalAssigns.rows.map((r) => r.student_id).filter(Boolean),
      };
    });

    res.json({
      ok: true,
      ...out,
      skippedRevoked,
      skippedBatchMismatch,
    });
  } catch (e) {
    console.error("[cbtAdmin/tests/assign-students]", e.message);
    res.status(400).json({ error: e.message || "Failed to assign test to students" });
  }
});

// ── Mentor Upload Approval Management ────────────────────────────────────────
router.get("/mentors", async (_req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    const [mentors, enrollments] = await Promise.all([
      Mentor.find()
        .select("name email phone college students active cbtUploadApproved cbtApprovedAt createdAt")
        .sort({ createdAt: -1 })
        .lean(),
      Enrollment.find({
        status: "paid",
        plan: { $regex: /^mentor-/ },
        studentId: { $nin: [null, ""] },
      })
        .select("studentId name email plan accessStatus revokedAt createdAt")
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const mentorNamesBySid = new Map();
    for (const m of mentors) {
      if (!m.active) continue;
      for (const rawSid of m.students || []) {
        const sid = String(rawSid || "").trim().toUpperCase();
        if (!sid) continue;
        if (!mentorNamesBySid.has(sid)) mentorNamesBySid.set(sid, []);
        mentorNamesBySid.get(sid).push(m.name);
      }
    }

    const enrBySid = new Map();
    const allStudents = [];
    for (const e of enrollments) {
      const sid = String(e.studentId || "").trim().toUpperCase();
      if (!sid || enrBySid.has(sid)) continue;
      const item = {
        studentId: sid,
        name: e.name || sid,
        email: (e.email || "").toLowerCase(),
        plan: e.plan || "",
        batchLabel: planLabel(e.plan),
        accessStatus: e.accessStatus === "revoked" ? "revoked" : "active",
        mentorNames: mentorNamesBySid.get(sid) || [],
      };
      enrBySid.set(sid, item);
      allStudents.push(item);
    }

    res.json({
      mentors: mentors.map((m) => {
        const sids = (m.students || []).map((s) => String(s || "").trim().toUpperCase()).filter(Boolean);
        return {
          id: String(m._id),
          name: m.name,
          email: m.email,
          college: m.college,
          active: m.active,
          studentsCount: sids.length,
          students: sids,
          studentsList: sids.map((sid) => enrBySid.get(sid) || { studentId: sid, name: sid, email: "", plan: "", accessStatus: "active" }),
          cbtUploadApproved: !!m.cbtUploadApproved,
          cbtApprovedAt: m.cbtApprovedAt || null,
        };
      }),
      students: allStudents,
    });
  } catch (e) {
    console.error("[cbtAdmin/mentors]", e.message);
    res.status(500).json({ error: "Failed to load mentors" });
  }
});

router.patch("/mentors/:mentorId/approval", async (req, res) => {
  try {
    const approved = Boolean(req.body?.approved);
    const mentor = await Mentor.findByIdAndUpdate(
      req.params.mentorId,
      { cbtUploadApproved: approved, cbtApprovedAt: approved ? new Date() : null },
      { new: true }
    )
      .select("name email active cbtUploadApproved cbtApprovedAt")
      .lean();
    if (!mentor) return res.status(404).json({ error: "Mentor not found" });
    res.json({
      mentor: {
        id: String(mentor._id),
        name: mentor.name,
        email: mentor.email,
        active: mentor.active,
        cbtUploadApproved: !!mentor.cbtUploadApproved,
        cbtApprovedAt: mentor.cbtApprovedAt,
      },
    });
  } catch (e) {
    console.error("[cbtAdmin/mentors/approval]", e.message);
    res.status(400).json({ error: "Failed to update mentor CBT approval" });
  }
});

// ── Admin Test Access Codes (Create, View All, Revoke) ───────────────────────
router.get("/codes", async (req, res) => {
  try {
    const testId = String(req.query.test_id || "").trim();
    const r = await query(
      `SELECT c.*, t.title AS test_title, t.batch_plan
       FROM cbt_test_codes c
       JOIN cbt_tests t ON t.id = c.test_id
       WHERE ($1 = '' OR c.test_id::text = $1)
       ORDER BY c.created_at DESC
       LIMIT 150`,
      [testId]
    );
    res.json({ codes: r.rows });
  } catch (e) {
    console.error("[cbtAdmin/codes/list]", e.message);
    res.status(500).json({ error: "Failed to load access codes" });
  }
});

router.post("/tests/:id/codes", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid test id" });
    const tCheck = await query(`SELECT id, title FROM cbt_tests WHERE id = $1`, [id]);
    if (!tCheck.rows.length) return res.status(404).json({ error: "Test not found" });

    const b = req.body || {};
    const codeStr = b.code
      ? String(b.code).trim().toUpperCase().replace(/[^A-Z0-9-]/g, "")
      : generateAccessCode(b.mentor_id ? "MN" : "AD");
    if (codeStr.length < 4) return res.status(400).json({ error: "Access code must be at least 4 characters" });

    let mentorId = String(b.mentor_id || "").trim();
    let mentorName = String(b.mentor_name || "").trim();
    if (mentorId && !mentorName) {
      const mDoc = await Mentor.findById(mentorId).select("name").lean().catch(() => null);
      if (mDoc) mentorName = mDoc.name;
    }

    const studentId = String(b.student_id || "").trim().toUpperCase();
    const studentEmail = String(b.student_email || "").trim().toLowerCase();
    const maxUses = Math.max(1, Number(b.max_uses || (studentId ? 1 : 25)));
    const expiresAt = b.expires_in_hours
      ? new Date(Date.now() + Number(b.expires_in_hours) * 3600 * 1000)
      : b.expires_at
        ? new Date(b.expires_at)
        : null;

    const r = await query(
      `INSERT INTO cbt_test_codes
         (test_id, code, created_by_role, created_by_id, created_by_name,
          mentor_id, mentor_name, student_id, student_email, max_uses, expires_at, note)
       VALUES ($1, $2, 'admin', 'admin', 'Campus Point Admin', $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        id,
        codeStr,
        mentorId,
        mentorName,
        studentId,
        studentEmail,
        maxUses,
        expiresAt,
        String(b.note || (mentorName ? `Assigned to Mentor ${mentorName}` : "Issued by Admin")),
      ]
    );
    res.status(201).json({ code: r.rows[0] });
  } catch (e) {
    console.error("[cbtAdmin/codes/create]", e.message);
    res.status(400).json({ error: e.message || "Failed to generate access code" });
  }
});

router.patch("/codes/:codeId", async (req, res) => {
  try {
    const { codeId } = req.params;
    if (!isUuid(codeId)) return res.status(400).json({ error: "Invalid code id" });
    const b = req.body || {};
    const curRes = await query(`SELECT * FROM cbt_test_codes WHERE id = $1`, [codeId]);
    if (!curRes.rows.length) return res.status(404).json({ error: "Access code not found" });
    const cur = curRes.rows[0];

    const r = await query(
      `UPDATE cbt_test_codes SET
         is_active = $1,
         max_uses = $2,
         expires_at = $3
       WHERE id = $4
       RETURNING *`,
      [
        b.is_active !== undefined ? Boolean(b.is_active) : cur.is_active,
        b.max_uses !== undefined ? Math.max(1, Number(b.max_uses)) : cur.max_uses,
        b.expires_at !== undefined ? (b.expires_at ? new Date(b.expires_at) : null) : cur.expires_at,
        codeId,
      ]
    );
    res.json({ code: r.rows[0] });
  } catch (e) {
    console.error("[cbtAdmin/codes/patch]", e.message);
    res.status(400).json({ error: "Failed to update access code" });
  }
});

// ── Question & Portal Issue Reports (Live Fix + Extra Timer Option) ──────────
router.get("/reports", async (req, res) => {
  try {
    const status = String(req.query.status || "open");
    const r = await query(
      `SELECT rep.*,
              q.subject, q.chapter, q.topic, q.prompt_latex, q.revision AS question_revision,
              t.title AS test_title
       FROM cbt_question_reports rep
       LEFT JOIN cbt_questions q ON q.id = rep.question_id
       LEFT JOIN cbt_tests t ON t.id = rep.test_id
       WHERE ($1 = 'all' OR rep.status = $1)
       ORDER BY rep.created_at DESC
       LIMIT 100`,
      [status]
    );
    res.json({ reports: r.rows });
  } catch (e) {
    console.error("[cbtAdmin/reports]", e.message);
    res.status(500).json({ error: "Failed to load reports" });
  }
});

router.patch("/reports/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid report id" });
    const {
      status = "resolved",
      resolved_note = "",
      live_fix_applied = false,
      grant_extra_minutes = 0,
    } = req.body || {};
    const validStatus = ["open", "reviewing", "resolved", "dismissed"].includes(status) ? status : "resolved";
    const extraSecs = Math.max(0, Math.round(Number(grant_extra_minutes || 0) * 60));

    const updated = await withTransaction(async (client) => {
      const r = await client.query(
        `UPDATE cbt_question_reports
         SET status = $1,
             resolved_note = $2,
             resolved_by = 'admin',
             live_fix_applied = $3,
             resolved_at = CASE WHEN $1 IN ('resolved', 'dismissed') THEN NOW() ELSE NULL END
         WHERE id = $4
         RETURNING *`,
        [validStatus, String(resolved_note), Boolean(live_fix_applied), id]
      );
      if (!r.rows.length) return null;
      const rep = r.rows[0];

      if (extraSecs > 0 && rep.attempt_id) {
        await client.query(
          `UPDATE cbt_attempts
           SET extra_seconds = extra_seconds + $1,
               ends_at = COALESCE(ends_at, started_at) + ($1 * INTERVAL '1 second')
           WHERE id = $2 AND status = 'in_progress'`,
          [extraSecs, rep.attempt_id]
        );
      }

      return rep;
    });

    if (!updated) return res.status(404).json({ error: "Report not found" });
    res.json({ report: updated, extraSecondsGranted: extraSecs });
  } catch (e) {
    console.error("[cbtAdmin/reports/patch]", e.message);
    res.status(400).json({ error: "Failed to update report" });
  }
});

// ── Re-Attempt Requests (After 3-Attempt Limit) ──────────────────────────────
router.get("/reattempt-requests", async (req, res) => {
  try {
    const status = String(req.query.status || "all");
    const r = await query(
      `SELECT rr.*,
              t.title AS test_title,
              t.exam_mode,
              t.category,
              (SELECT COUNT(*)::int
               FROM cbt_attempts a
               WHERE a.test_id = rr.test_id AND a.user_id = rr.user_id) AS current_attempts_used,
              (3 + COALESCE((SELECT SUM(r2.granted_attempts)::int
                             FROM cbt_reattempt_requests r2
                             WHERE r2.test_id = rr.test_id AND r2.user_id = rr.user_id AND r2.status = 'approved'), 0)) AS current_allowed_attempts
       FROM cbt_reattempt_requests rr
       JOIN cbt_tests t ON t.id = rr.test_id
       WHERE ($1 = 'all' OR rr.status = $1)
       ORDER BY CASE WHEN rr.status = 'pending' THEN 0 ELSE 1 END, rr.created_at DESC
       LIMIT 150`,
      [status]
    );
    res.json({ requests: r.rows });
  } catch (e) {
    console.error("[cbtAdmin/reattempt-requests]", e.message);
    res.status(500).json({ error: "Failed to load re-attempt requests" });
  }
});

router.patch("/reattempt-requests/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return res.status(400).json({ error: "Invalid request id" });

    const { status = "approved", granted_attempts = 1, admin_note = "" } = req.body || {};
    const validStatus = status === "rejected" ? "rejected" : "approved";
    const granted = validStatus === "approved"
      ? Math.max(1, Math.min(10, Math.round(Number(granted_attempts || 1))))
      : 0;

    const r = await query(
      `UPDATE cbt_reattempt_requests
       SET status = $1,
           granted_attempts = $2,
           admin_note = $3,
           resolved_by = 'admin',
           resolved_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [validStatus, granted, String(admin_note || "").slice(0, 500), id]
    );
    if (!r.rows.length) return res.status(404).json({ error: "Re-attempt request not found" });
    res.json({ request: r.rows[0] });
  } catch (e) {
    console.error("[cbtAdmin/reattempt-requests/patch]", e.message);
    res.status(400).json({ error: "Failed to resolve re-attempt request" });
  }
});

export default router;
