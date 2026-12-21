function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function formatDurationParts(totalSeconds) {
  const s = Math.max(0, Math.round(Number(totalSeconds || 0)));
  const minutes = Math.floor(s / 60);
  const seconds = s % 60;
  return {
    totalSeconds: s,
    totalMinutes: round2(s / 60),
    minutes,
    seconds,
    formatted: `${minutes}m ${seconds}s`,
  };
}

export function normalizeScalarAnswer(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === "object" && !Array.isArray(val)) {
    if (val.value !== undefined) return val.value;
    if (val.key !== undefined) return val.key;
    if (val.answer !== undefined) return val.answer;
    return null;
  }
  return val;
}

export function isAnswerProvided(questionType, answerPayload) {
  if (answerPayload === null || answerPayload === undefined) return false;
  if (questionType === "multi") {
    const arr = Array.isArray(answerPayload)
      ? answerPayload
      : Array.isArray(answerPayload?.keys)
        ? answerPayload.keys
        : [];
    return arr.map((x) => String(x || "").trim()).filter(Boolean).length > 0;
  }
  const scalar = normalizeScalarAnswer(answerPayload);
  if (scalar === null || scalar === undefined) return false;
  return String(scalar).trim() !== "";
}

function normalizeMultiSet(val) {
  const arr = Array.isArray(val)
    ? val
    : Array.isArray(val?.keys)
      ? val.keys
      : Array.isArray(val?.answers)
        ? val.answers
        : typeof val === "string"
          ? val.split(",")
          : [];
  return new Set(
    arr
      .map((x) => String(x || "").trim().toUpperCase())
      .filter(Boolean)
  );
}

function sameNormalizedAnswer(questionType, a, b) {
  if (questionType === "multi") {
    const sa = normalizeMultiSet(a);
    const sb = normalizeMultiSet(b);
    if (sa.size !== sb.size) return false;
    for (const k of sa) if (!sb.has(k)) return false;
    return true;
  }
  const va = String(normalizeScalarAnswer(a) ?? "").trim().toUpperCase();
  const vb = String(normalizeScalarAnswer(b) ?? "").trim().toUpperCase();
  return va === vb;
}

export function scoreQuestion(question, answerPayload) {
  const qType = question.question_type || "single";
  const marksCorrect = Number(question.marks_correct ?? 4);
  const marksWrong = Number(question.marks_wrong ?? -1);
  const partialMarking = Boolean(question.partial_marking);

  if (!isAnswerProvided(qType, answerPayload)) {
    return { outcome: "skipped", awardedMarks: 0 };
  }

  const expected = question.correct_answer;

  if (qType === "multi") {
    const correctSet = normalizeMultiSet(expected);
    const chosenSet = normalizeMultiSet(answerPayload);
    if (chosenSet.size === 0) return { outcome: "skipped", awardedMarks: 0 };

    for (const opt of chosenSet) {
      if (!correctSet.has(opt)) {
        return { outcome: "wrong", awardedMarks: round2(marksWrong) };
      }
    }

    if (chosenSet.size === correctSet.size && correctSet.size > 0) {
      return { outcome: "correct", awardedMarks: round2(marksCorrect) };
    }

    if (partialMarking && correctSet.size > 0) {
      // Official JEE Advanced pattern: +1 per right option when 4-mark question has 3 correct options
      const partialMarks =
        marksCorrect === 4 && correctSet.size === 3
          ? chosenSet.size
          : round2(marksCorrect * (chosenSet.size / correctSet.size));
      return { outcome: "partial", awardedMarks: round2(partialMarks) };
    }

    return { outcome: "wrong", awardedMarks: round2(marksWrong) };
  }

  if (qType === "numerical") {
    const raw = normalizeScalarAnswer(answerPayload);
    const num = Number(String(raw).trim());
    if (!Number.isFinite(num)) {
      return { outcome: "wrong", awardedMarks: round2(marksWrong) };
    }

    let isMatch = false;
    if (expected && typeof expected === "object" && expected.min !== undefined && expected.max !== undefined) {
      isMatch = num >= Number(expected.min) && num <= Number(expected.max);
    } else {
      const targetVal = Number(
        typeof expected === "object" && expected !== null
          ? expected.value ?? expected.answer ?? expected.exact
          : expected
      );
      const tolerance =
        typeof expected === "object" && expected !== null && expected.tolerance !== undefined
          ? Number(expected.tolerance)
          : 0.01;
      isMatch = Number.isFinite(targetVal) && Math.abs(num - targetVal) <= Math.max(0, tolerance);
    }

    return isMatch
      ? { outcome: "correct", awardedMarks: round2(marksCorrect) }
      : { outcome: "wrong", awardedMarks: round2(marksWrong) };
  }

  // 'single' / 'custom'
  const expectedScalar =
    typeof expected === "object" && expected !== null
      ? expected.key ?? expected.value ?? expected.answer ?? ""
      : expected;
  const givenScalar = normalizeScalarAnswer(answerPayload);
  const match =
    String(givenScalar ?? "").trim().toUpperCase() ===
    String(expectedScalar ?? "").trim().toUpperCase();

  return match
    ? { outcome: "correct", awardedMarks: round2(marksCorrect) }
    : { outcome: "wrong", awardedMarks: round2(marksWrong) };
}

export function computeTimeEfficiency(outcome, timeSpentSeconds, idealTimeSeconds = 90) {
  const spent = Math.max(0, Number(timeSpentSeconds || 0));
  const ideal = Math.max(15, Number(idealTimeSeconds || 90));

  if (outcome === "correct" || outcome === "partial") {
    if (spent <= ideal * 0.7) return "fast_correct";
    if (spent <= ideal * 1.25) return "ideal_correct";
    return "overtime_correct";
  }

  if (outcome === "wrong") {
    return spent > ideal * 1.1 ? "overtime_wrong" : "rushed_wrong";
  }

  // Skipped
  return spent >= Math.max(45, ideal * 0.7) ? "wasted_skip" : "quick_skip";
}

export function computeAnswerSwitchOutcome(question, firstAnswer, finalAnswer) {
  const qType = question.question_type || "single";
  if (!isAnswerProvided(qType, firstAnswer) || !isAnswerProvided(qType, finalAnswer)) {
    return "none";
  }
  if (sameNormalizedAnswer(qType, firstAnswer, finalAnswer)) {
    return "none";
  }
  const firstEval = scoreQuestion(question, firstAnswer);
  const finalEval = scoreQuestion(question, finalAnswer);
  const firstRight = firstEval.outcome === "correct";
  const finalRight = finalEval.outcome === "correct";

  if (firstRight && !finalRight) return "right_to_wrong";
  if (!firstRight && finalRight) return "wrong_to_right";
  if (firstRight && finalRight) return "right_to_right";
  return "wrong_to_wrong";
}

export function classifyMasteryStatus(accuracyPct, attemptedCount) {
  if (attemptedCount === 0) return "average";
  if (accuracyPct >= 75) return "strong";
  if (accuracyPct >= 45) return "average";
  return "weak";
}

function finalizeBucketMap(map) {
  return Array.from(map.values()).map((b) => {
    const attempted = b.correct + b.partial + b.wrong;
    const accuracyPct = attempted > 0 ? round2((b.correct / attempted) * 100) : 0;
    const avgTimeSeconds = b.total > 0 ? round2(b.timeSeconds / b.total) : 0;
    return {
      ...b,
      marks: round2(b.marks),
      maxMarks: round2(b.maxMarks),
      accuracyPct,
      avgTimeSeconds,
      timeFormatted: formatDurationParts(b.timeSeconds).formatted,
      avgTimeFormatted: formatDurationParts(avgTimeSeconds).formatted,
      timeParts: formatDurationParts(b.timeSeconds),
      status: classifyMasteryStatus(accuracyPct, attempted),
    };
  });
}

export function evaluateAttemptSnapshot({ questions = [], answerRows = [] }) {
  const ansByQid = new Map(answerRows.map((a) => [String(a.question_id), a]));

  let score = 0;
  let maxMarks = 0;
  let correctCount = 0;
  let partialCount = 0;
  let wrongCount = 0;
  let skippedCount = 0;
  let totalTimeSeconds = 0;

  let correctTime = 0;
  let wrongTime = 0;
  let skippedTime = 0;
  let overtimeCount = 0;
  let wastedSkipCount = 0;
  let rushedWrongCount = 0;
  let fastCorrectCount = 0;

  const changedSummary = {
    totalChanged: 0,
    right_to_wrong: 0,
    wrong_to_right: 0,
    wrong_to_wrong: 0,
    right_to_right: 0,
  };
  const mistakeSummary = {};

  const subjectMap = new Map();
  const chapterMap = new Map();
  const topicMap = new Map();
  const difficultyMap = new Map();

  const evaluatedAnswers = [];

  const bumpBucket = (map, key, meta, evalItem) => {
    if (!map.has(key)) {
      map.set(key, {
        ...meta,
        total: 0,
        correct: 0,
        partial: 0,
        wrong: 0,
        skipped: 0,
        marks: 0,
        maxMarks: 0,
        timeSeconds: 0,
        idealTimeSeconds: 0,
        overtimeCount: 0,
        sillyErrorCount: 0,
        conceptualGapCount: 0,
      });
    }
    const b = map.get(key);
    b.total += 1;
    b[evalItem.outcome] += 1;
    b.marks += evalItem.awarded_marks;
    b.maxMarks += evalItem.max_question_marks;
    b.timeSeconds += evalItem.time_spent_seconds;
    b.idealTimeSeconds += evalItem.ideal_time_seconds;
    if (
      evalItem.time_efficiency === "overtime_correct" ||
      evalItem.time_efficiency === "overtime_wrong"
    ) {
      b.overtimeCount += 1;
    }
    if (evalItem.mistake_tag === "silly_error") b.sillyErrorCount += 1;
    if (evalItem.mistake_tag === "conceptual_gap") b.conceptualGapCount += 1;
  };

  for (const q of questions) {
    const qid = String(q.id);
    const ansRow = ansByQid.get(qid) || {};
    const answerPayload = ansRow.answer_payload ?? null;
    const firstAnswer = ansRow.first_answer ?? null;
    const timeSpent = Math.max(0, Number(ansRow.time_spent_seconds || 0));
    const idealTime = Math.max(15, Number(q.ideal_time_seconds || 90));
    const maxQMarks = Number(q.marks_correct ?? 4);
    const mistakeTag = String(ansRow.mistake_tag || "");

    const { outcome, awardedMarks } = scoreQuestion(q, answerPayload);
    const timeEfficiency = computeTimeEfficiency(outcome, timeSpent, idealTime);
    const switchOutcome = computeAnswerSwitchOutcome(q, firstAnswer, answerPayload);

    score += awardedMarks;
    maxMarks += maxQMarks;
    totalTimeSeconds += timeSpent;

    if (outcome === "correct") {
      correctCount += 1;
      correctTime += timeSpent;
    } else if (outcome === "partial") {
      partialCount += 1;
      correctTime += timeSpent;
    } else if (outcome === "wrong") {
      wrongCount += 1;
      wrongTime += timeSpent;
    } else {
      skippedCount += 1;
      skippedTime += timeSpent;
    }

    if (timeEfficiency === "overtime_correct" || timeEfficiency === "overtime_wrong") overtimeCount += 1;
    if (timeEfficiency === "wasted_skip") wastedSkipCount += 1;
    if (timeEfficiency === "rushed_wrong") rushedWrongCount += 1;
    if (timeEfficiency === "fast_correct") fastCorrectCount += 1;

    if (switchOutcome !== "none") {
      changedSummary.totalChanged += 1;
      changedSummary[switchOutcome] += 1;
    }
    if (mistakeTag) {
      mistakeSummary[mistakeTag] = (mistakeSummary[mistakeTag] || 0) + 1;
    }

    const evalItem = {
      question_id: q.id,
      subject_id: q.subject_id || null,
      chapter_id: q.chapter_id || null,
      topic_id: q.topic_id || null,
      subject: q.subject || "General",
      chapter: q.chapter || "",
      topic: q.topic || "",
      difficulty: q.difficulty || "moderate",
      answer_payload: answerPayload,
      palette_state: ansRow.palette_state || (outcome === "skipped" ? "not_answered" : "answered"),
      time_spent_seconds: timeSpent,
      time_formatted: formatDurationParts(timeSpent).formatted,
      time_parts: formatDurationParts(timeSpent),
      ideal_time_seconds: idealTime,
      ideal_time_formatted: formatDurationParts(idealTime).formatted,
      time_efficiency: timeEfficiency,
      visit_count: Number(ansRow.visit_count || 0),
      answer_change_count: Number(ansRow.answer_change_count || 0),
      first_answer: firstAnswer,
      answer_switch_outcome: switchOutcome,
      awarded_marks: awardedMarks,
      max_question_marks: maxQMarks,
      outcome,
      mistake_tag: mistakeTag,
      is_bookmarked: Boolean(ansRow.is_bookmarked),
      student_note: String(ansRow.student_note || ""),
      mentor_remark: String(ansRow.mentor_remark || ""),
    };
    evaluatedAnswers.push(evalItem);

    bumpBucket(subjectMap, evalItem.subject, { subject: evalItem.subject, subject_id: evalItem.subject_id }, evalItem);
    bumpBucket(
      chapterMap,
      `${evalItem.subject}::${evalItem.chapter || "General"}`,
      { subject: evalItem.subject, chapter: evalItem.chapter || "General", chapter_id: evalItem.chapter_id },
      evalItem
    );
    bumpBucket(
      topicMap,
      `${evalItem.subject}::${evalItem.chapter}::${evalItem.topic || "General"}`,
      {
        subject_id: evalItem.subject_id,
        chapter_id: evalItem.chapter_id,
        topic_id: evalItem.topic_id,
        subject: evalItem.subject,
        chapter: evalItem.chapter,
        topic: evalItem.topic || "General",
      },
      evalItem
    );
    bumpBucket(difficultyMap, evalItem.difficulty, { difficulty: evalItem.difficulty }, evalItem);
  }

  const totalQ = questions.length;
  const attemptedTotal = correctCount + partialCount + wrongCount;
  const accuracyPct = attemptedTotal > 0 ? round2((correctCount / attemptedTotal) * 100) : 0;

  const topicBreakdown = finalizeBucketMap(topicMap);
  const subjectBreakdown = finalizeBucketMap(subjectMap);

  const attemptedTime = correctTime + wrongTime;
  const avgPerQ = totalQ > 0 ? round2(totalTimeSeconds / totalQ) : 0;
  const avgAttempted = attemptedTotal > 0 ? round2(attemptedTime / attemptedTotal) : 0;
  const avgCorrect = correctCount + partialCount > 0 ? round2(correctTime / (correctCount + partialCount)) : 0;
  const avgWrong = wrongCount > 0 ? round2(wrongTime / wrongCount) : 0;
  const avgSkipped = skippedCount > 0 ? round2(skippedTime / skippedCount) : 0;

  const timeAnalytics = {
    totalTimeSeconds,
    totalTime: formatDurationParts(totalTimeSeconds),
    attemptedTime: formatDurationParts(attemptedTime),
    correctTime: formatDurationParts(correctTime),
    wrongTime: formatDurationParts(wrongTime),
    skippedTime: formatDurationParts(skippedTime),
    avgTimePerQuestion: avgPerQ,
    avgTimePerQuestionFormatted: formatDurationParts(avgPerQ).formatted,
    avgAttemptedTime: avgAttempted,
    avgAttemptedTimeFormatted: formatDurationParts(avgAttempted).formatted,
    avgCorrectTime: avgCorrect,
    avgCorrectTimeFormatted: formatDurationParts(avgCorrect).formatted,
    avgWrongTime: avgWrong,
    avgWrongTimeFormatted: formatDurationParts(avgWrong).formatted,
    avgSkippedTime: avgSkipped,
    avgSkippedTimeFormatted: formatDurationParts(avgSkipped).formatted,
    fastCorrectCount,
    overtimeCount,
    rushedWrongCount,
    wastedSkipCount,
    bySubject: subjectBreakdown.map((s) => ({
      subject: s.subject,
      timeSeconds: s.timeSeconds,
      timeFormatted: s.timeFormatted,
      timeParts: s.timeParts,
      avgTimeSeconds: s.avgTimeSeconds,
      avgTimeFormatted: s.avgTimeFormatted,
      overtimeCount: s.overtimeCount,
    })),
  };

  const attemptStrategy = {
    totalQuestions: totalQ,
    attemptedCount: attemptedTotal,
    attemptRatePct: totalQ > 0 ? round2((attemptedTotal / totalQ) * 100) : 0,
    netNegativeMarksLost: round2(
      evaluatedAnswers
        .filter((a) => a.awarded_marks < 0)
        .reduce((acc, a) => acc + Math.abs(a.awarded_marks), 0)
    ),
    marksRecoveredBySwitch: changedSummary.wrong_to_right,
    marksLostBySwitch: changedSummary.right_to_wrong,
  };

  return {
    score: round2(score),
    max_marks: round2(maxMarks),
    correct_count: correctCount,
    partial_count: partialCount,
    wrong_count: wrongCount,
    skipped_count: skippedCount,
    accuracy_pct: accuracyPct,
    time_spent_seconds: totalTimeSeconds,
    subject_breakdown: subjectBreakdown,
    chapter_breakdown: finalizeBucketMap(chapterMap),
    topic_breakdown: topicBreakdown,
    difficulty_breakdown: finalizeBucketMap(difficultyMap),
    time_analytics: timeAnalytics,
    changed_answer_summary: changedSummary,
    mistake_summary: mistakeSummary,
    attempt_strategy: attemptStrategy,
    evaluatedAnswers,
    topicStatsRows: topicBreakdown.map((t) => ({
      subject_id: t.subject_id || null,
      chapter_id: t.chapter_id || null,
      topic_id: t.topic_id || null,
      subject: t.subject,
      chapter: t.chapter || "",
      topic: t.topic || "General",
      total_questions: t.total,
      correct_count: t.correct,
      partial_count: t.partial,
      wrong_count: t.wrong,
      skipped_count: t.skipped,
      marks_obtained: t.marks,
      max_marks: t.maxMarks,
      accuracy_pct: t.accuracyPct,
      total_time_seconds: t.timeSeconds,
      avg_time_seconds: t.avgTimeSeconds,
      ideal_time_seconds: t.idealTimeSeconds,
      overtime_count: t.overtimeCount,
      silly_error_count: t.sillyErrorCount,
      conceptual_gap_count: t.conceptualGapCount,
      topic_status: t.status,
    })),
  };
}

export function nextReviewSchedule(retryCount = 0, solvedCorrectly = false) {
  if (!solvedCorrectly) {
    // Review tomorrow
    return {
      reviewStatus: "pending",
      nextReviewAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      masteredAt: null,
    };
  }
  const days = retryCount >= 2 ? 14 : retryCount === 1 ? 7 : 3;
  const isMastered = retryCount >= 2;
  return {
    reviewStatus: isMastered ? "mastered" : "retrying",
    nextReviewAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
    masteredAt: isMastered ? new Date() : null,
  };
}
