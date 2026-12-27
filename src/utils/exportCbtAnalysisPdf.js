import { predictRank } from "./rankPredictor.js";

function fmtTime(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem}s`;
}

function getOutcome(q) {
  const ans = q?.attempt_answer || {};
  if (ans.outcome === "correct" || ans.outcome === "wrong" || ans.outcome === "skipped") {
    return ans.outcome;
  }
  const payload = ans.answer_payload;
  const attempted = !(
    payload === null ||
    payload === undefined ||
    payload === "" ||
    (Array.isArray(payload) && payload.length === 0)
  );
  if (!attempted) return "skipped";
  if (ans.is_correct || ans.is_partially_correct) return "correct";
  return "wrong";
}

function renderDonutCanvasDataUrl(segments, centerTop, centerSub) {
  const scale = 3;
  const size = 180;
  const canvas = document.createElement("canvas");
  canvas.width = size * scale;
  canvas.height = size * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  const cx = size / 2;
  const cy = size / 2;
  const r = 64;
  const lw = 22;

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = "#f1f5f9";
  ctx.lineWidth = lw;
  ctx.stroke();

  const total = segments.reduce((s, seg) => s + Math.max(0, Number(seg.value) || 0), 0);
  if (total > 0) {
    let start = -Math.PI / 2;
    for (const seg of segments) {
      const val = Math.max(0, Number(seg.value) || 0);
      if (!val) continue;
      const angle = (val / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, start, start + angle);
      ctx.strokeStyle = seg.color;
      ctx.lineWidth = lw;
      ctx.lineCap = "butt";
      ctx.stroke();
      start += angle;
    }
  }

  ctx.fillStyle = "#0f172a";
  ctx.font = "800 18px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(centerTop), cx, cy - 7);

  ctx.fillStyle = "#64748b";
  ctx.font = "600 11px sans-serif";
  ctx.fillText(String(centerSub), cx, cy + 12);

  return canvas.toDataURL("image/png");
}

function buildChapterRows(attempt, topicStats, review) {
  if (Array.isArray(attempt.chapter_breakdown) && attempt.chapter_breakdown.length > 0) {
    return attempt.chapter_breakdown.map((c) => {
      const totalQ = Number(c.total_questions ?? c.total ?? 0);
      const correct = Number(c.correct_count ?? c.correct ?? 0);
      const wrong = Number(c.wrong_count ?? c.wrong ?? 0);
      const skipped = Number(c.skipped_count ?? c.skipped ?? Math.max(0, totalQ - correct - wrong));
      const att = correct + wrong;
      const acc = c.accuracy_pct != null ? Math.round(Number(c.accuracy_pct)) : (att > 0 ? Math.round((correct / att) * 100) : 0);
      const status = att === 0 ? "Unattempted" : acc >= 75 ? "Strong" : acc >= 45 ? "Medium" : "Weak";
      return {
        subject: c.subject || "General",
        chapter: c.chapter || c.topic || "General",
        totalQ,
        correct,
        wrong,
        skipped,
        marks: Number(c.marks_obtained ?? c.marks ?? 0),
        maxMarks: Number(c.max_marks ?? c.maxMarks ?? totalQ * 4),
        acc,
        timeSec: Number(c.total_time_seconds ?? c.timeSeconds ?? 0),
        status,
      };
    });
  }

  const map = new Map();
  const source = review.length > 0 ? review : (topicStats || []);
  for (const item of source) {
    const sub = item.subject || "General";
    const chap = item.chapter || item.topic || "General";
    const key = `${sub}||${chap}`;
    if (!map.has(key)) {
      map.set(key, {
        subject: sub,
        chapter: chap,
        totalQ: 0,
        correct: 0,
        wrong: 0,
        skipped: 0,
        marks: 0,
        maxMarks: 0,
        timeSec: 0,
      });
    }
    const row = map.get(key);
    if (review.length > 0) {
      const out = getOutcome(item);
      row.totalQ += 1;
      row.maxMarks += Number(item.marks_correct || 4);
      row.marks += Number(item.attempt_answer?.awarded_marks ?? item.attempt_answer?.marks_awarded ?? 0);
      row.timeSec += Number(item.attempt_answer?.time_spent_seconds || 0);
      if (out === "correct") row.correct += 1;
      else if (out === "wrong") row.wrong += 1;
      else row.skipped += 1;
    } else {
      const tq = Number(item.total_questions || 0);
      const c = Number(item.correct_count || 0);
      const w = Number(item.wrong_count || 0);
      const sk = Number(item.skipped_count ?? Math.max(0, tq - c - w));
      row.totalQ += tq;
      row.correct += c;
      row.wrong += w;
      row.skipped += sk;
      row.marks += Number(item.marks_obtained || 0);
      row.maxMarks += Number(item.max_marks || tq * 4);
      row.timeSec += Number(item.total_time_seconds || 0);
    }
  }

  return Array.from(map.values())
    .map((r) => {
      const att = r.correct + r.wrong;
      const acc = att > 0 ? Math.round((r.correct / att) * 100) : 0;
      const status = att === 0 ? "Unattempted" : acc >= 75 ? "Strong" : acc >= 45 ? "Medium" : "Weak";
      return { ...r, acc, status };
    })
    .sort((a, b) => {
      const rank = { Weak: 0, Medium: 1, Strong: 2, Unattempted: 3 };
      return rank[a.status] - rank[b.status] || a.subject.localeCompare(b.subject) || a.chapter.localeCompare(b.chapter);
    });
}

function buildSubjectRows(attempt, review) {
  if (Array.isArray(attempt.subject_breakdown) && attempt.subject_breakdown.length > 0) {
    return attempt.subject_breakdown.map((s) => {
      const correct = Number(s.correct_count ?? s.correct ?? 0);
      const wrong = Number(s.wrong_count ?? s.wrong ?? 0);
      const skipped = Number(s.skipped_count ?? s.skipped ?? 0);
      const att = correct + wrong;
      const acc = s.accuracyPct != null
        ? Math.round(Number(s.accuracyPct))
        : (s.accuracy_pct != null ? Math.round(Number(s.accuracy_pct)) : (att > 0 ? Math.round((correct / att) * 100) : 0));
      return {
        subject: s.subject || "General",
        marks: Number(s.marks_obtained ?? s.marks ?? 0),
        maxMarks: Number(s.max_marks ?? s.maxMarks ?? 0),
        correct,
        wrong,
        skipped,
        attempted: att,
        acc,
        timeSec: Number(s.timeSeconds ?? s.total_time_seconds ?? 0),
      };
    });
  }

  const map = new Map();
  for (const q of review) {
    const sub = q.subject || "General";
    if (!map.has(sub)) {
      map.set(sub, { subject: sub, marks: 0, maxMarks: 0, correct: 0, wrong: 0, skipped: 0, timeSec: 0 });
    }
    const r = map.get(sub);
    const out = getOutcome(q);
    r.maxMarks += Number(q.marks_correct || 4);
    r.marks += Number(q.attempt_answer?.awarded_marks ?? q.attempt_answer?.marks_awarded ?? 0);
    r.timeSec += Number(q.attempt_answer?.time_spent_seconds || 0);
    if (out === "correct") r.correct += 1;
    else if (out === "wrong") r.wrong += 1;
    else r.skipped += 1;
  }
  return Array.from(map.values()).map((r) => {
    const att = r.correct + r.wrong;
    return { ...r, attempted: att, acc: att > 0 ? Math.round((r.correct / att) * 100) : 0 };
  });
}

/**
 * Generates and downloads a concise, Q&A-free PDF report for a CBT attempt:
 * scores, rank/percentile, subjects, chapter-wise strength, time distribution,
 * accuracy, and a numbered question status grid (Green ✓ / Red ✗ / Blue Skipped).
 */
export async function exportCbtAnalysisPdf(analysis, studentInfo = {}) {
  const { jsPDF } = await import("jspdf");
  const { attempt = {}, topicStats = [], review = [] } = analysis || {};

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 13;
  const contentW = pageW - margin * 2;
  let y = 14;

  const ensureSpace = (needed = 16) => {
    if (y + needed > pageH - 14) {
      doc.addPage();
      y = 14;
    }
  };

  // Compute totals cleanly
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  let cSec = 0;
  let wSec = 0;
  let sSec = 0;
  const orderedQuestions = review.map((q, idx) => {
    const outcome = getOutcome(q);
    const sec = Number(q.attempt_answer?.time_spent_seconds || 0);
    if (outcome === "correct") { correct++; cSec += sec; }
    else if (outcome === "wrong") { wrong++; wSec += sec; }
    else { skipped++; sSec += sec; }
    return { qno: q.qno || idx + 1, subject: q.subject || "General", outcome };
  });

  if (orderedQuestions.length === 0) {
    correct = Number(attempt.correct_count || 0);
    wrong = Number(attempt.wrong_count || 0);
    skipped = Number(attempt.skipped_count || 0);
  }
  const ta = attempt.time_analytics || {};
  cSec = Number(ta.correctTime?.seconds ?? cSec);
  wSec = Number(ta.wrongTime?.seconds ?? wSec);
  sSec = Number(ta.skippedTime?.seconds ?? sSec);
  const totalSec = Number(ta.totalTime?.seconds ?? attempt.time_spent_seconds ?? (cSec + wSec + sSec));

  const totalQs = Math.max(1, orderedQuestions.length || (correct + wrong + skipped));
  const attempted = correct + wrong;
  const accuracyPct = attempted > 0 ? Math.round((correct / attempted) * 100) : Math.round(Number(attempt.accuracy_pct || 0));
  const scorePct = Number(attempt.max_marks || 0) > 0
    ? Math.max(0, Math.min(100, Math.round((Number(attempt.score || 0) / Number(attempt.max_marks)) * 100)))
    : 0;

  const subjectRows = buildSubjectRows(attempt, review);
  const chapterRows = buildChapterRows(attempt, topicStats, review);

  const showRank = attempt.category === "full" && (attempt.exam_mode === "jee_main" || attempt.exam_mode === "jee_advanced");
  let rankText = "Practice Mode";
  let percentileText = "Rank on JEE Full Tests";
  if (showRank) {
    const rawCrl = typeof attempt.predicted_rank === "object" ? attempt.predicted_rank?.crl : attempt.predicted_rank;
    if (attempt.percentile != null) {
      percentileText = `${Number(attempt.percentile).toFixed(2)}%ile`;
      rankText = rawCrl ? `AIR ~${Number(rawCrl).toLocaleString("en-IN")}` : percentileText;
    } else {
      const subScore = (k) => {
        const m = subjectRows.find((r) => String(r.subject).toLowerCase().includes(k));
        return m ? m.marks : Number(attempt.score || 0) / 3;
      };
      const pr = predictRank({
        physics: subScore("phys"),
        chemistry: subScore("chem"),
        maths: subScore("math"),
        advanced: attempt.exam_mode === "jee_advanced",
      });
      if (pr?.percentile != null) {
        percentileText = `${Number(pr.percentile).toFixed(2)}%ile`;
        rankText = pr.crl ? `AIR ~${Number(pr.crl).toLocaleString("en-IN")}` : percentileText;
      }
    }
  }

  // ── 1. HEADER BANNER ──
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(margin, y, contentW, 25, 3, 3, "F");
  doc.setFillColor(255, 105, 61);
  doc.rect(margin, y, 3, 25, "F");

  doc.setTextColor(255, 155, 123);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("CAMPUS POINT  |  CBT PERFORMANCE ANALYSIS REPORT", margin + 7, y + 6.5);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13.5);
  doc.text(String(attempt.test_title || "CBT Mock Test").slice(0, 62), margin + 7, y + 13.5);

  doc.setTextColor(203, 213, 225);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  const subDate = attempt.submitted_at
    ? new Date(attempt.submitted_at).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : new Date().toLocaleDateString("en-IN");
  const studentLine = [
    studentInfo.studentName ? `Student: ${studentInfo.studentName}` : "",
    studentInfo.studentId ? `ID: ${studentInfo.studentId}` : "",
    `Attempt #${attempt.attempt_number || 1}`,
    `Submitted: ${subDate}`,
  ].filter(Boolean).join("   ·   ");
  doc.text(studentLine, margin + 7, y + 20.2);
  y += 30;

  // ── 2. 4 KPI CARDS ──
  const gap = 3;
  const boxW = (contentW - gap * 3) / 4;
  const kpis = [
    { label: "TOTAL SCORE", val: `${Number(attempt.score || 0).toFixed(0)} / ${attempt.max_marks || 0}`, sub: `${scorePct}% Score`, accent: [255, 105, 61] },
    { label: "ACCURACY", val: `${accuracyPct}%`, sub: `${correct} Correct · ${wrong} Wrong`, accent: [22, 163, 74] },
    { label: "TIME TAKEN", val: fmtTime(totalSec), sub: `of ${attempt.duration_minutes || 180} min limit`, accent: [37, 99, 235] },
    { label: showRank ? "PREDICTED RANK" : "TEST MODE", val: rankText, sub: showRank ? `${percentileText} (Predictor)` : `${attempted}/${totalQs} Attempted`, accent: [124, 58, 237] },
  ];

  kpis.forEach((k, idx) => {
    const bx = margin + idx * (boxW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(bx, y, boxW, 20, 2.5, 2.5, "FD");
    doc.setFillColor(...k.accent);
    doc.rect(bx, y, boxW, 1.4, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(k.label, bx + 3.5, y + 6);

    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(String(k.val).slice(0, 18), bx + 3.5, y + 12.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(String(k.sub).slice(0, 24), bx + 3.5, y + 17.5);
  });
  y += 25;

  // ── 3. QUESTION BREAKDOWN + TIME DISTRIBUTION CHARTS ──
  ensureSpace(46);
  const cardW = (contentW - 4) / 2;
  const chartCardH = 42;

  const qDonutImg = renderDonutCanvasDataUrl(
    [
      { value: correct, color: "#16a34a" },
      { value: wrong, color: "#dc2626" },
      { value: skipped, color: "#2563eb" },
    ],
    `${attempted}/${totalQs}`,
    "Attempted"
  );
  const tDonutImg = renderDonutCanvasDataUrl(
    [
      { value: cSec, color: "#16a34a" },
      { value: wSec, color: "#dc2626" },
      { value: sSec, color: "#2563eb" },
    ],
    fmtTime(totalSec),
    "Total Time"
  );

  // Left Card: Question Breakdown
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, cardW, chartCardH, 2.5, 2.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text("Question Attempt Breakdown", margin + 4, y + 6.5);
  doc.addImage(qDonutImg, "PNG", margin + 3, y + 9.5, 29, 29);

  const qStats = [
    { label: "Correct", val: `${correct} (${Math.round((correct / totalQs) * 100)}%)`, color: [22, 163, 74] },
    { label: "Wrong", val: `${wrong} (${Math.round((wrong / totalQs) * 100)}%)`, color: [220, 38, 38] },
    { label: "Skipped", val: `${skipped} (${Math.round((skipped / totalQs) * 100)}%)`, color: [37, 99, 235] },
  ];
  qStats.forEach((st, idx) => {
    const sy = y + 16 + idx * 7.5;
    doc.setFillColor(...st.color);
    doc.circle(margin + 36, sy - 1, 1.3, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    doc.text(st.label, margin + 39.5, sy);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text(st.val, margin + cardW - 4, sy, { align: "right" });
  });

  // Right Card: Time Distribution
  const rx = margin + cardW + 4;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(rx, y, cardW, chartCardH, 2.5, 2.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text("Time Distribution Breakdown", rx + 4, y + 6.5);
  doc.addImage(tDonutImg, "PNG", rx + 3, y + 9.5, 29, 29);

  const tDenom = Math.max(1, cSec + wSec + sSec);
  const tStats = [
    { label: "On Correct", val: `${fmtTime(cSec)} (${Math.round((cSec / tDenom) * 100)}%)`, color: [22, 163, 74] },
    { label: "On Wrong", val: `${fmtTime(wSec)} (${Math.round((wSec / tDenom) * 100)}%)`, color: [220, 38, 38] },
    { label: "On Skipped", val: `${fmtTime(sSec)} (${Math.round((sSec / tDenom) * 100)}%)`, color: [37, 99, 235] },
  ];
  tStats.forEach((st, idx) => {
    const sy = y + 16 + idx * 7.5;
    doc.setFillColor(...st.color);
    doc.circle(rx + 36, sy - 1, 1.3, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    doc.text(st.label, rx + 39.5, sy);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text(st.val, rx + cardW - 4, sy, { align: "right" });
  });
  y += chartCardH + 6;

  // ── 4. SUBJECT-WISE PERFORMANCE TABLE ──
  if (subjectRows.length > 0) {
    ensureSpace(20 + subjectRows.length * 7);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text("Subject-Wise Performance", margin, y + 3);
    y += 5.5;

    doc.setFillColor(15, 23, 42);
    doc.roundedRect(margin, y, contentW, 7, 1.5, 1.5, "F");
    doc.setFontSize(7.8);
    doc.setTextColor(255, 255, 255);
    const sCols = [margin + 3, margin + 54, margin + 84, margin + 104, margin + 122, margin + 140, margin + 160];
    doc.text("Subject", sCols[0], y + 4.8);
    doc.text("Marks", sCols[1], y + 4.8);
    doc.text("Correct", sCols[2], y + 4.8);
    doc.text("Wrong", sCols[3], y + 4.8);
    doc.text("Skipped", sCols[4], y + 4.8);
    doc.text("Accuracy", sCols[5], y + 4.8);
    doc.text("Time", sCols[6], y + 4.8);
    y += 7;

    subjectRows.forEach((r, idx) => {
      ensureSpace(8);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentW, 6.8, "F");
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 6.8, margin + contentW, y + 6.8);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(String(r.subject).slice(0, 24), sCols[0], y + 4.6);

      doc.setFont("helvetica", "bold");
      doc.setTextColor(255, 105, 61);
      doc.text(`${r.marks} / ${r.maxMarks}`, sCols[1], y + 4.6);

      doc.setFont("helvetica", "normal");
      doc.setTextColor(22, 163, 74);
      doc.text(String(r.correct), sCols[2] + 3, y + 4.6);
      doc.setTextColor(220, 38, 38);
      doc.text(String(r.wrong), sCols[3] + 2, y + 4.6);
      doc.setTextColor(37, 99, 235);
      doc.text(String(r.skipped), sCols[4] + 3, y + 4.6);

      doc.setFont("helvetica", "bold");
      doc.setTextColor(15, 23, 42);
      doc.text(`${r.acc}%`, sCols[5] + 2, y + 4.6);
      doc.setFont("helvetica", "normal");
      doc.text(fmtTime(r.timeSec), sCols[6], y + 4.6);
      y += 6.8;
    });
    y += 6;
  }

  // ── 5. CHAPTER-WISE STRENGTH ANALYSIS ──
  if (chapterRows.length > 0) {
    ensureSpace(22);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(`Chapter-Wise Strength Analysis (${chapterRows.length} Chapters)`, margin, y + 3);
    y += 5.5;

    const drawChapterHeader = () => {
      doc.setFillColor(255, 105, 61);
      doc.roundedRect(margin, y, contentW, 6.8, 1.5, 1.5, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      doc.text("Chapter", margin + 3, y + 4.6);
      doc.text("Subject", margin + 62, y + 4.6);
      doc.text("Qs", margin + 92, y + 4.6);
      doc.text("Marks", margin + 104, y + 4.6);
      doc.text("C / W / S", margin + 122, y + 4.6);
      doc.text("Acc", margin + 144, y + 4.6);
      doc.text("Time", margin + 156, y + 4.6);
      doc.text("Strength", margin + 170, y + 4.6);
      y += 6.8;
    };

    drawChapterHeader();

    chapterRows.forEach((c, idx) => {
      if (y + 7.2 > pageH - 15) {
        doc.addPage();
        y = 14;
        drawChapterHeader();
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentW, 6.5, "F");
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 6.5, margin + contentW, y + 6.5);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.6);
      doc.setTextColor(15, 23, 42);
      doc.text(String(c.chapter).slice(0, 32), margin + 3, y + 4.4);

      doc.setFont("helvetica", "normal");
      doc.setTextColor(71, 85, 105);
      doc.text(String(c.subject).slice(0, 14), margin + 62, y + 4.4);
      doc.text(String(c.totalQ), margin + 93, y + 4.4);
      doc.text(`${c.marks}/${c.maxMarks}`, margin + 104, y + 4.4);
      doc.text(`${c.correct}/${c.wrong}/${c.skipped}`, margin + 122, y + 4.4);
      doc.text(`${c.acc}%`, margin + 144, y + 4.4);
      doc.text(fmtTime(c.timeSec), margin + 156, y + 4.4);

      const badge =
        c.status === "Strong"
          ? { fill: [220, 252, 231], txt: [21, 128, 61] }
          : c.status === "Medium"
            ? { fill: [219, 234, 254], txt: [29, 78, 216] }
            : c.status === "Weak"
              ? { fill: [254, 226, 226], txt: [185, 28, 28] }
              : { fill: [241, 245, 249], txt: [71, 85, 105] };

      doc.setFillColor(...badge.fill);
      doc.roundedRect(margin + 169, y + 1.1, 15, 4.3, 1.2, 1.2, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.6);
      doc.setTextColor(...badge.txt);
      doc.text(c.status === "Unattempted" ? "Skipped" : c.status, margin + 176.5, y + 4.1, { align: "center" });

      y += 6.5;
    });
    y += 7;
  }

  // ── 6. QUESTION STATUS CHART (GREEN TICK / RED CROSS / BLUE SKIP — NO Q&A TEXT) ──
  if (orderedQuestions.length > 0) {
    ensureSpace(26);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(`Question Status Chart (${orderedQuestions.length} Questions · No Q&A)`, margin, y + 3);

    // Inline Legend (Green Tick, Red Cross, Blue Skip)
    const legendX = margin + 96;
    doc.setFontSize(7.5);
    // Green legend
    doc.setFillColor(220, 252, 231);
    doc.roundedRect(legendX, y - 0.5, 4.2, 4.2, 0.8, 0.8, "F");
    doc.setDrawColor(22, 163, 74);
    doc.setLineWidth(0.5);
    doc.line(legendX + 1.0, y + 1.8, legendX + 1.8, y + 2.7);
    doc.line(legendX + 1.8, y + 2.7, legendX + 3.2, y + 0.6);
    doc.setTextColor(21, 128, 61);
    doc.text(`Correct (${correct})`, legendX + 5.5, y + 2.8);

    // Red legend
    const rlx = legendX + 30;
    doc.setFillColor(254, 226, 226);
    doc.roundedRect(rlx, y - 0.5, 4.2, 4.2, 0.8, 0.8, "F");
    doc.setDrawColor(220, 38, 38);
    doc.line(rlx + 1.1, y + 0.5, rlx + 3.1, y + 2.7);
    doc.line(rlx + 3.1, y + 0.5, rlx + 1.1, y + 2.7);
    doc.setTextColor(185, 28, 28);
    doc.text(`Wrong (${wrong})`, rlx + 5.5, y + 2.8);

    // Blue legend
    const blx = rlx + 27;
    doc.setFillColor(219, 234, 254);
    doc.roundedRect(blx, y - 0.5, 4.2, 4.2, 0.8, 0.8, "F");
    doc.setDrawColor(37, 99, 235);
    doc.line(blx + 1.0, y + 1.6, blx + 3.2, y + 1.6);
    doc.setTextColor(29, 78, 216);
    doc.text(`Skipped (${skipped})`, blx + 5.5, y + 2.8);
    y += 7;

    const cols = 10;
    const cellGap = 2;
    const cellW = (contentW - cellGap * (cols - 1)) / cols;
    const cellH = 10.5;

    for (let i = 0; i < orderedQuestions.length; i++) {
      const colIdx = i % cols;
      if (colIdx === 0 && y + cellH > pageH - 15) {
        doc.addPage();
        y = 14;
      }
      const q = orderedQuestions[i];
      const cx = margin + colIdx * (cellW + cellGap);
      const cy = y;

      const styles =
        q.outcome === "correct"
          ? { fill: [220, 252, 231], border: [22, 163, 74], txt: [20, 83, 45] }
          : q.outcome === "wrong"
            ? { fill: [254, 226, 226], border: [220, 38, 38], txt: [127, 29, 29] }
            : { fill: [219, 234, 254], border: [59, 130, 246], txt: [30, 58, 138] };

      doc.setFillColor(...styles.fill);
      doc.setDrawColor(...styles.border);
      doc.setLineWidth(0.35);
      doc.roundedRect(cx, cy, cellW, cellH, 1.5, 1.5, "FD");

      // Question number at top
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(...styles.txt);
      doc.text(`Q${q.qno}`, cx + cellW / 2, cy + 4.2, { align: "center" });

      // Vector symbol below question number (Green Check / Red X / Blue Dash-Dot)
      const ix = cx + cellW / 2;
      const iy = cy + 7.6;
      doc.setDrawColor(...styles.border);
      doc.setLineWidth(0.6);
      if (q.outcome === "correct") {
        doc.line(ix - 1.6, iy, ix - 0.3, iy + 1.3);
        doc.line(ix - 0.3, iy + 1.3, ix + 1.9, iy - 1.2);
      } else if (q.outcome === "wrong") {
        doc.line(ix - 1.3, iy - 1.1, ix + 1.3, iy + 1.1);
        doc.line(ix + 1.3, iy - 1.1, ix - 1.3, iy + 1.1);
      } else {
        doc.line(ix - 1.5, iy, ix + 1.5, iy);
      }

      if (colIdx === cols - 1 || i === orderedQuestions.length - 1) {
        y += cellH + 2;
      }
    }
  }

  // ── 7. FOOTER ON ALL PAGES ──
  const pageCount = doc.internal.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(margin, pageH - 10, pageW - margin, pageH - 10);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text("Campus Point CBT Analysis Summary  ·  Questions & solutions omitted for concise review", margin, pageH - 5.8);
    doc.text(`Page ${p} of ${pageCount}`, pageW - margin, pageH - 5.8, { align: "right" });
  }

  const safeTitle = String(attempt.test_title || "CBT_Report")
    .replace(/[^a-z0-9]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  doc.save(`CampusPoint_${safeTitle}_Attempt${attempt.attempt_number || 1}_Analysis.pdf`);
}
