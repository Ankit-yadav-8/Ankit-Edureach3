import { ensureCbtDatabase, getCbtDbStatus, query, withTransaction, closeCbtPool } from "./db.js";

async function runCheck() {
  const start = Date.now();
  const ok = await ensureCbtDatabase();
  const status = getCbtDbStatus();
  if (!ok) {
    console.error("CBT DB CHECK FAILED:", status);
    process.exitCode = 1;
    await closeCbtPool();
    return;
  }

  const infoRes = await query(`
    SELECT current_database() AS db,
           inet_server_addr() AS host,
           version() AS pg_version
  `);
  const tablesRes = await query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name LIKE 'cbt_%'
    ORDER BY table_name
  `);

  // Verify full upgraded relational flow inside a rolled-back transaction:
  // hierarchy → central bank question + asset → test + mapping → attempt + answer + analytics
  let roundtripOk = false;
  let analyticsSample = null;
  try {
    await withTransaction(async (client) => {
      const sub = await client.query(
        `INSERT INTO cbt_subjects (name) VALUES ('Physics')
         ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`
      );
      const ch = await client.query(
        `INSERT INTO cbt_chapters (subject_id, name) VALUES ($1, '__probe_ch__')
         ON CONFLICT (subject_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        [sub.rows[0].id]
      );
      const tp = await client.query(
        `INSERT INTO cbt_topics (chapter_id, name) VALUES ($1, '__probe_topic__')
         ON CONFLICT (chapter_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        [ch.rows[0].id]
      );
      const q = await client.query(
        `INSERT INTO cbt_questions
           (subject_id, chapter_id, topic_id, subject, chapter, topic, difficulty, question_type,
            prompt_latex, prompt_images, options, correct_answer, solution_images)
         VALUES ($1, $2, $3, 'Physics', '__probe_ch__', '__probe_topic__', 'hard', 'multi',
                 '$F = ma$', $4::jsonb, $5::jsonb, '["A","C"]'::jsonb, '[]'::jsonb)
         RETURNING id`,
        [
          sub.rows[0].id,
          ch.rows[0].id,
          tp.rows[0].id,
          JSON.stringify([{ path: "physics/probe.webp", alt: "Probe diagram", sort_order: 1 }]),
          JSON.stringify([{ key: "A", text: "10 N", image_path: null }, { key: "B", text: "", image_path: "physics/opt_b.webp" }]),
        ]
      );
      await client.query(
        `INSERT INTO cbt_question_assets (question_id, asset_role, storage_path, alt_text, sort_order)
         VALUES ($1, 'prompt', 'physics/probe.webp', 'Probe diagram', 1)`,
        [q.rows[0].id]
      );
      const t = await client.query(
        `INSERT INTO cbt_tests (title, batch_plan, category, exam_mode)
         VALUES ('__health_probe__', 'mentor-jee-2027', 'full', 'jee_advanced') RETURNING id`
      );
      const sec = await client.query(
        `INSERT INTO cbt_sections (test_id, name, subject_id, sort_order, partial_marking)
         VALUES ($1, 'Physics', $2, 1, TRUE) RETURNING id`,
        [t.rows[0].id, sub.rows[0].id]
      );
      await client.query(
        `INSERT INTO cbt_test_questions (test_id, section_id, question_id, qno, marks_correct, marks_wrong, partial_marking)
         VALUES ($1, $2, $3, 1, 4, -2, TRUE)`,
        [t.rows[0].id, sec.rows[0].id, q.rows[0].id]
      );
      const codeRow = await client.query(
        `INSERT INTO cbt_test_codes (test_id, code, created_by_role, created_by_id, max_uses)
         VALUES ($1, 'CP-PROBE9', 'mentor', 'm_probe', 5) RETURNING id`,
        [t.rows[0].id]
      );
      const att = await client.query(
        `INSERT INTO cbt_attempts
           (test_id, user_id, student_email, batch_plan, status, access_code_id, access_code_used, ends_at)
         VALUES ($1, 'u_probe', 'probe@example.com', 'mentor-jee-2027', 'submitted', $2, 'CP-PROBE9', NOW() + INTERVAL '3 hours')
         RETURNING id`,
        [t.rows[0].id, codeRow.rows[0].id]
      );
      await client.query(
        `INSERT INTO cbt_question_reports
           (question_id, test_id, attempt_id, report_category, reported_by_role, reported_by_id, reported_by_email, reason, details)
         VALUES (NULL, $1, $2, 'slow_loading', 'student', 'u_probe', 'probe@example.com', 'slow_loading', 'Probe portal check')`,
        [t.rows[0].id, att.rows[0].id]
      );
      await client.query(
        `INSERT INTO cbt_attempt_answers
           (attempt_id, question_id, answer_payload, palette_state, time_spent_seconds,
            ideal_time_seconds, time_efficiency, first_answer, answer_switch_outcome,
            awarded_marks, outcome, mistake_tag, is_bookmarked, student_note)
         VALUES ($1, $2, '["A","C"]'::jsonb, 'answered', 45, 90, 'fast_correct',
                 '["A"]'::jsonb, 'wrong_to_right', 4, 'correct', '', TRUE, 'Good key concept')`,
        [att.rows[0].id, q.rows[0].id]
      );
      await client.query(
        `INSERT INTO cbt_attempt_topic_stats
           (attempt_id, test_id, user_id, subject_id, chapter_id, topic_id,
            subject, chapter, topic, total_questions, correct_count, marks_obtained,
            max_marks, accuracy_pct, total_time_seconds, avg_time_seconds,
            ideal_time_seconds, topic_status)
         VALUES ($1, $2, 'u_probe', $3, $4, $5, 'Physics', '__probe_ch__', '__probe_topic__',
                 1, 1, 4, 4, 100.00, 45, 45.00, 90, 'strong')`,
        [att.rows[0].id, t.rows[0].id, sub.rows[0].id, ch.rows[0].id, tp.rows[0].id]
      );
      const nb = await client.query(
        `INSERT INTO cbt_mistake_notebook
           (user_id, question_id, source_attempt_id, source_test_id, subject_id, chapter_id, topic_id,
            subject, chapter, topic, entry_reason, mistake_tag, takeaway_rule, severity, review_status)
         VALUES ('u_probe', $1, $2, $3, $4, $5, $6, 'Physics', '__probe_ch__', '__probe_topic__',
                 'bookmarked', 'formula_memory', 'Check FBD signs before integrating', 'medium', 'pending')
         RETURNING id`,
        [q.rows[0].id, att.rows[0].id, t.rows[0].id, sub.rows[0].id, ch.rows[0].id, tp.rows[0].id]
      );
      const ana = await client.query(
        `SELECT q.subject, q.chapter, q.topic, q.difficulty,
                COUNT(*)::int AS total_questions,
                COUNT(*) FILTER (WHERE a.outcome = 'correct')::int AS correct,
                ROUND(AVG(a.time_spent_seconds), 2) AS avg_time_seconds
         FROM cbt_attempt_answers a
         JOIN cbt_questions q ON q.id = a.question_id
         WHERE a.attempt_id = $1
         GROUP BY q.subject, q.chapter, q.topic, q.difficulty`,
        [att.rows[0].id]
      );
      analyticsSample = ana.rows[0];
      roundtripOk = Boolean(analyticsSample?.correct === 1 && t.rows[0]?.id && q.rows[0]?.id && nb.rows[0]?.id);
      throw new Error("__INTENTIONAL_ROLLBACK__");
    });
  } catch (e) {
    if (e.message !== "__INTENTIONAL_ROLLBACK__") throw e;
  }

  const countAfterRollback = await query(`SELECT count(*)::int AS cnt FROM cbt_tests WHERE title = '__health_probe__'`);

  console.log(JSON.stringify({
    ok: true,
    latencyMs: Date.now() - start,
    database: infoRes.rows[0]?.db,
    host: infoRes.rows[0]?.host || "localhost",
    pgVersion: infoRes.rows[0]?.pg_version?.split(",")[0],
    tableCount: tablesRes.rows.length,
    tables: tablesRes.rows.map((r) => r.table_name),
    analyticsSample,
    transactionalRoundtrip: roundtripOk,
    rollbackClean: countAfterRollback.rows[0]?.cnt === 0,
  }, null, 2));

  await closeCbtPool();
}

runCheck().catch(async (err) => {
  console.error("CBT DB CHECK ERROR:", err.message);
  await closeCbtPool();
  process.exit(1);
});
