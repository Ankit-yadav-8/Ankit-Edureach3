import test from "node:test";
import assert from "node:assert/strict";
import {
  computeAnswerSwitchOutcome,
  computeTimeEfficiency,
  evaluateAttemptSnapshot,
  isAnswerProvided,
  scoreQuestion,
} from "../cbt/evaluator.js";
import { generateAccessCode, sendAdminIssueAlert } from "../cbt/alerts.js";

test("isAnswerProvided handles 0 for numerical and arrays for multi", () => {
  assert.equal(isAnswerProvided("numerical", 0), true);
  assert.equal(isAnswerProvided("numerical", "0"), true);
  assert.equal(isAnswerProvided("numerical", ""), false);
  assert.equal(isAnswerProvided("numerical", null), false);
  assert.equal(isAnswerProvided("multi", ["A"]), true);
  assert.equal(isAnswerProvided("multi", []), false);
  assert.equal(isAnswerProvided("single", "B"), true);
  assert.equal(isAnswerProvided("single", ""), false);
});

test("scoreQuestion evaluates single, numerical (with tolerance & range), and JEE Advanced partial multi", () => {
  // Single MCQ
  const qSingle = { question_type: "single", correct_answer: "B", marks_correct: 4, marks_wrong: -1 };
  assert.deepEqual(scoreQuestion(qSingle, "b"), { outcome: "correct", awardedMarks: 4 });
  assert.deepEqual(scoreQuestion(qSingle, "A"), { outcome: "wrong", awardedMarks: -1 });
  assert.deepEqual(scoreQuestion(qSingle, null), { outcome: "skipped", awardedMarks: 0 });

  // Multi MCQ with 3 correct options under 4-mark JEE Advanced partial marking
  const qMulti3 = {
    question_type: "multi",
    correct_answer: ["A", "C", "D"],
    marks_correct: 4,
    marks_wrong: -2,
    partial_marking: true,
  };
  assert.deepEqual(scoreQuestion(qMulti3, ["A", "C", "D"]), { outcome: "correct", awardedMarks: 4 });
  assert.deepEqual(scoreQuestion(qMulti3, ["A", "D"]), { outcome: "partial", awardedMarks: 2 });
  assert.deepEqual(scoreQuestion(qMulti3, ["A"]), { outcome: "partial", awardedMarks: 1 });
  assert.deepEqual(scoreQuestion(qMulti3, ["A", "B"]), { outcome: "wrong", awardedMarks: -2 });

  // Multi MCQ with 2 correct options -> +2 for 1 right option
  const qMulti2 = {
    question_type: "multi",
    correct_answer: ["B", "C"],
    marks_correct: 4,
    marks_wrong: -2,
    partial_marking: true,
  };
  assert.deepEqual(scoreQuestion(qMulti2, ["B"]), { outcome: "partial", awardedMarks: 2 });

  // Numerical exact zero & range
  const qNumZero = { question_type: "numerical", correct_answer: 0, marks_correct: 4, marks_wrong: 0 };
  assert.deepEqual(scoreQuestion(qNumZero, 0), { outcome: "correct", awardedMarks: 4 });

  const qNumRange = {
    question_type: "numerical",
    correct_answer: { min: 3.12, max: 3.16 },
    marks_correct: 4,
    marks_wrong: 0,
  };
  assert.deepEqual(scoreQuestion(qNumRange, "3.14"), { outcome: "correct", awardedMarks: 4 });
  assert.deepEqual(scoreQuestion(qNumRange, "3.20"), { outcome: "wrong", awardedMarks: 0 });
});

test("time efficiency and answer-switch outcomes classify accurately", () => {
  assert.equal(computeTimeEfficiency("correct", 30, 90), "fast_correct");
  assert.equal(computeTimeEfficiency("correct", 95, 90), "ideal_correct");
  assert.equal(computeTimeEfficiency("correct", 150, 90), "overtime_correct");
  assert.equal(computeTimeEfficiency("wrong", 20, 90), "rushed_wrong");
  assert.equal(computeTimeEfficiency("skipped", 75, 90), "wasted_skip");

  const q = { question_type: "single", correct_answer: "C", marks_correct: 4, marks_wrong: -1 };
  assert.equal(computeAnswerSwitchOutcome(q, "A", "C"), "wrong_to_right");
  assert.equal(computeAnswerSwitchOutcome(q, "C", "B"), "right_to_wrong");
  assert.equal(computeAnswerSwitchOutcome(q, "C", "C"), "none");
});

test("evaluateAttemptSnapshot builds full subject, chapter, topic, and timing analytics", () => {
  const questions = [
    {
      id: "q1",
      subject: "Physics",
      chapter: "Mechanics",
      topic: "Kinematics",
      difficulty: "easy",
      question_type: "single",
      correct_answer: "A",
      marks_correct: 4,
      marks_wrong: -1,
      ideal_time_seconds: 60,
    },
    {
      id: "q2",
      subject: "Physics",
      chapter: "Mechanics",
      topic: "Kinematics",
      difficulty: "hard",
      question_type: "multi",
      correct_answer: ["A", "B"],
      marks_correct: 4,
      marks_wrong: -2,
      partial_marking: true,
      ideal_time_seconds: 120,
    },
    {
      id: "q3",
      subject: "Chemistry",
      chapter: "Equilibrium",
      topic: "Ionic Equilibrium",
      difficulty: "moderate",
      question_type: "numerical",
      correct_answer: 0,
      marks_correct: 4,
      marks_wrong: 0,
      ideal_time_seconds: 90,
    },
  ];

  const answerRows = [
    { question_id: "q1", answer_payload: "A", first_answer: "B", time_spent_seconds: 40, mistake_tag: "" },
    { question_id: "q2", answer_payload: ["A"], first_answer: ["A"], time_spent_seconds: 160, mistake_tag: "partial_trap" },
    { question_id: "q3", answer_payload: "2", first_answer: "2", time_spent_seconds: 25, mistake_tag: "silly_error" },
  ];

  const snap = evaluateAttemptSnapshot({ questions, answerRows });
  assert.equal(snap.score, 6);
  assert.equal(snap.max_marks, 12);
  assert.equal(snap.correct_count, 1);
  assert.equal(snap.partial_count, 1);
  assert.equal(snap.wrong_count, 1);
  assert.equal(snap.changed_answer_summary.wrong_to_right, 1);
  assert.equal(snap.mistake_summary.silly_error, 1);
  assert.equal(snap.topicStatsRows.length, 2);
  assert.equal(snap.time_analytics.overtimeCount, 1);
  assert.equal(snap.time_analytics.rushedWrongCount, 1);
  assert.equal(snap.time_analytics.totalTime.formatted, "3m 45s");
  assert.equal(snap.time_analytics.attemptedTime.formatted, "3m 45s");
  assert.equal(snap.time_analytics.correctTime.formatted, "3m 20s");
  assert.equal(snap.time_analytics.wrongTime.formatted, "0m 25s");
  assert.equal(snap.time_analytics.skippedTime.formatted, "0m 0s");
  assert.equal(snap.evaluatedAnswers[1].time_formatted, "2m 40s");
});

test("generateAccessCode formats clean prefix codes and sendAdminIssueAlert handles dev mode", async () => {
  const c1 = generateAccessCode("mn");
  assert.match(c1, /^MN-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
  const c2 = generateAccessCode("AD");
  assert.match(c2, /^AD-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);

  const prevMode = process.env.OTP_DEV_MODE;
  process.env.OTP_DEV_MODE = "true";
  try {
    const res = await sendAdminIssueAlert({
      report: {
        id: "rep-test-1",
        report_category: "slow_loading",
        student_name: "Ankit",
        student_id: "CP-2026-00001",
        reported_by_email: "student@example.com",
        batch_plan: "mentor-jee-2027",
        reason: "slow_loading",
        details: "Portal took 12s to open Q4 diagram",
        created_at: new Date().toISOString(),
      },
      testTitle: "JEE Main Full Mock #1",
    });
    assert.equal(res.sent, true);
    assert.equal(res.dev, true);
  } finally {
    if (prevMode === undefined) delete process.env.OTP_DEV_MODE;
    else process.env.OTP_DEV_MODE = prevMode;
  }
});
