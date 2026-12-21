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

  // Verify transactional write + read + cascade + clean rollback (leaves zero test rows behind)
  let roundtripOk = false;
  try {
    await withTransaction(async (client) => {
      const t = await client.query(
        `INSERT INTO cbt_tests (title, batch_plan, category, exam_mode)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        ["__health_probe__", "mentor-jee-2027", "chapter", "jee_main"]
      );
      const q = await client.query(
        `INSERT INTO cbt_questions (test_id, qno, question_type, subject, prompt_latex, correct_answer)
         VALUES ($1, 1, 'single', 'Physics', '$F = ma$', '"A"'::jsonb) RETURNING id`,
        [t.rows[0].id]
      );
      roundtripOk = Boolean(t.rows[0]?.id && q.rows[0]?.id);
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
    tables: tablesRes.rows.map((r) => r.table_name),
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
