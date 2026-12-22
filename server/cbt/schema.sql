-- ============================================================================
-- Campus Point CBT Platform — Production PostgreSQL Schema
-- Supports:
--   • Subject → Chapter → Topic hierarchy (cbt_subjects/chapters/topics)
--   • Central reusable question bank (cbt_questions) + multi-test mapping (cbt_test_questions)
--   • Multi-diagram prompt/solution/option Supabase Storage paths (cbt_question_assets + JSONB)
--   • JEE Main, JEE Advanced (multi-correct partial + numerical) & Chapter/Custom tests
--   • Post-test subject/chapter/topic & time-efficiency analytics (cbt_attempt_topic_stats)
--   • Persistent Mistake Notebook, self-analysis tags & spaced-repetition queue (cbt_mistake_notebook)
--   • Cohort benchmarks, telemetry events, mentor assignments & error reports
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── 1. Curriculum Hierarchy (Subject → Chapter → Topic) ─────────────────────
CREATE TABLE IF NOT EXISTS cbt_subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(80) NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO cbt_subjects (name, sort_order)
VALUES ('Physics', 1), ('Chemistry', 2), ('Mathematics', 3)
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS cbt_chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES cbt_subjects(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  class_level VARCHAR(20) NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (subject_id, name)
);

CREATE INDEX IF NOT EXISTS idx_cbt_chapters_subject
  ON cbt_chapters (subject_id, sort_order, name);

CREATE TABLE IF NOT EXISTS cbt_topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chapter_id UUID NOT NULL REFERENCES cbt_chapters(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (chapter_id, name)
);

CREATE INDEX IF NOT EXISTS idx_cbt_topics_chapter
  ON cbt_topics (chapter_id, sort_order, name);

-- ── 2. Tests & Sections ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cbt_tests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(200) NOT NULL,
  batch_plan VARCHAR(80) NOT NULL DEFAULT 'mentor-jee-2027',
  category VARCHAR(32) NOT NULL DEFAULT 'full'
    CHECK (category IN ('daily', 'weekly', 'full', 'chapter')),
  exam_mode VARCHAR(32) NOT NULL DEFAULT 'jee_main'
    CHECK (exam_mode IN ('jee_main', 'jee_advanced', 'chapter', 'custom')),
  subject VARCHAR(60) NOT NULL DEFAULT '',
  chapter VARCHAR(120) NOT NULL DEFAULT '',
  duration_minutes INTEGER NOT NULL DEFAULT 180 CHECK (duration_minutes > 0 AND duration_minutes <= 600),
  total_marks NUMERIC(8,2) NOT NULL DEFAULT 300,
  instructions TEXT NOT NULL DEFAULT '',
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  published_to_mentors BOOLEAN NOT NULL DEFAULT FALSE,
  created_by_role VARCHAR(20) NOT NULL DEFAULT 'admin',
  created_by_id VARCHAR(80) NOT NULL DEFAULT '',
  created_by_name VARCHAR(120) NOT NULL DEFAULT 'Admin',
  approval_status VARCHAR(24) NOT NULL DEFAULT 'approved'
    CHECK (approval_status IN ('pending_approval', 'approved', 'rejected')),
  approved_by VARCHAR(80) NOT NULL DEFAULT '',
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT NOT NULL DEFAULT '',
  require_access_code BOOLEAN NOT NULL DEFAULT TRUE,
  revision INTEGER NOT NULL DEFAULT 1,
  avg_score NUMERIC(8,2),
  top_score NUMERIC(8,2),
  total_attempts_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE cbt_tests ADD COLUMN IF NOT EXISTS published_to_mentors BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE cbt_tests ADD COLUMN IF NOT EXISTS created_by_role VARCHAR(20) NOT NULL DEFAULT 'admin';
ALTER TABLE cbt_tests ADD COLUMN IF NOT EXISTS created_by_id VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE cbt_tests ADD COLUMN IF NOT EXISTS created_by_name VARCHAR(120) NOT NULL DEFAULT 'Admin';
ALTER TABLE cbt_tests ADD COLUMN IF NOT EXISTS approval_status VARCHAR(24) NOT NULL DEFAULT 'approved'
  CHECK (approval_status IN ('pending_approval', 'approved', 'rejected'));
ALTER TABLE cbt_tests ADD COLUMN IF NOT EXISTS approved_by VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE cbt_tests ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE cbt_tests ADD COLUMN IF NOT EXISTS rejection_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE cbt_tests ADD COLUMN IF NOT EXISTS require_access_code BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE cbt_tests ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE cbt_tests ADD COLUMN IF NOT EXISTS avg_score NUMERIC(8,2);
ALTER TABLE cbt_tests ADD COLUMN IF NOT EXISTS top_score NUMERIC(8,2);
ALTER TABLE cbt_tests ADD COLUMN IF NOT EXISTS total_attempts_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_cbt_tests_batch_pub
  ON cbt_tests (batch_plan, is_published, created_at DESC);

CREATE TABLE IF NOT EXISTS cbt_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id UUID NOT NULL REFERENCES cbt_tests(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  subject_id UUID REFERENCES cbt_subjects(id) ON DELETE SET NULL,
  sort_order INTEGER NOT NULL DEFAULT 1,
  marks_correct NUMERIC(6,2) NOT NULL DEFAULT 4,
  marks_wrong NUMERIC(6,2) NOT NULL DEFAULT -1,
  partial_marking BOOLEAN NOT NULL DEFAULT FALSE
);

ALTER TABLE cbt_sections
  ADD COLUMN IF NOT EXISTS subject_id UUID REFERENCES cbt_subjects(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_cbt_sections_test
  ON cbt_sections (test_id, sort_order);

-- ── 3. Central Reusable Question Bank ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS cbt_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Legacy/optional direct link for single-test imports; central bank questions leave these NULL
  test_id UUID REFERENCES cbt_tests(id) ON DELETE SET NULL,
  section_id UUID REFERENCES cbt_sections(id) ON DELETE SET NULL,
  qno INTEGER CHECK (qno IS NULL OR qno > 0),

  -- Normalized hierarchy + quick text labels
  subject_id UUID REFERENCES cbt_subjects(id) ON DELETE SET NULL,
  chapter_id UUID REFERENCES cbt_chapters(id) ON DELETE SET NULL,
  topic_id UUID REFERENCES cbt_topics(id) ON DELETE SET NULL,
  subject VARCHAR(60) NOT NULL DEFAULT 'Physics',
  chapter VARCHAR(120) NOT NULL DEFAULT '',
  topic VARCHAR(120) NOT NULL DEFAULT '',
  difficulty VARCHAR(24) NOT NULL DEFAULT 'moderate'
    CHECK (difficulty IN ('easy', 'moderate', 'hard')),
  question_type VARCHAR(24) NOT NULL DEFAULT 'single'
    CHECK (question_type IN ('single', 'multi', 'numerical', 'custom')),

  -- Content & Multi-image Supabase Storage support
  prompt_latex TEXT NOT NULL DEFAULT '',
  prompt_image_url TEXT NOT NULL DEFAULT '',
  prompt_images JSONB NOT NULL DEFAULT '[]'::jsonb,
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  correct_answer JSONB NOT NULL,

  -- Default scoring & timing benchmark (overridable per test in cbt_test_questions)
  marks_correct NUMERIC(6,2) NOT NULL DEFAULT 4,
  marks_wrong NUMERIC(6,2) NOT NULL DEFAULT -1,
  partial_marking BOOLEAN NOT NULL DEFAULT FALSE,
  ideal_time_seconds INTEGER NOT NULL DEFAULT 90 CHECK (ideal_time_seconds > 0),
  expected_accuracy_pct NUMERIC(5,2),

  -- Explanations & metadata
  solution_latex TEXT NOT NULL DEFAULT '',
  solution_image_url TEXT NOT NULL DEFAULT '',
  solution_images JSONB NOT NULL DEFAULT '[]'::jsonb,
  wrong_answer_explanations JSONB NOT NULL DEFAULT '{}'::jsonb,
  question_source VARCHAR(100) NOT NULL DEFAULT '',
  source_year INTEGER,
  language VARCHAR(20) NOT NULL DEFAULT 'english',
  created_by_role VARCHAR(20) NOT NULL DEFAULT 'admin',
  created_by_id VARCHAR(80) NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade existing cbt_questions safely if already created from v1
ALTER TABLE cbt_questions ALTER COLUMN test_id DROP NOT NULL;
ALTER TABLE cbt_questions ALTER COLUMN qno DROP NOT NULL;
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS subject_id UUID REFERENCES cbt_subjects(id) ON DELETE SET NULL;
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS chapter_id UUID REFERENCES cbt_chapters(id) ON DELETE SET NULL;
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS topic_id UUID REFERENCES cbt_topics(id) ON DELETE SET NULL;
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS chapter VARCHAR(120) NOT NULL DEFAULT '';
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS prompt_images JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS solution_images JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS wrong_answer_explanations JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS question_source VARCHAR(100) NOT NULL DEFAULT '';
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS source_year INTEGER;
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS language VARCHAR(20) NOT NULL DEFAULT 'english';
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS ideal_time_seconds INTEGER NOT NULL DEFAULT 90 CHECK (ideal_time_seconds > 0);
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS expected_accuracy_pct NUMERIC(5,2);
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS created_by_role VARCHAR(20) NOT NULL DEFAULT 'admin';
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS created_by_id VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE cbt_questions ADD COLUMN IF NOT EXISTS bank_qno INTEGER;

CREATE SEQUENCE IF NOT EXISTS cbt_questions_bank_qno_seq START 1;
ALTER TABLE cbt_questions ALTER COLUMN bank_qno SET DEFAULT nextval('cbt_questions_bank_qno_seq');

WITH numbered AS (
  SELECT id,
         COALESCE((SELECT MAX(bank_qno) FROM cbt_questions WHERE bank_qno IS NOT NULL), 0)
         + ROW_NUMBER() OVER (ORDER BY created_at ASC, id ASC) AS rn
  FROM cbt_questions
  WHERE bank_qno IS NULL
)
UPDATE cbt_questions q
SET bank_qno = numbered.rn
FROM numbered
WHERE q.id = numbered.id;

SELECT setval(
  'cbt_questions_bank_qno_seq',
  GREATEST(COALESCE((SELECT MAX(bank_qno) FROM cbt_questions), 0), 1),
  COALESCE((SELECT MAX(bank_qno) FROM cbt_questions), 0) > 0
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cbt_questions_bank_qno
  ON cbt_questions (bank_qno)
  WHERE bank_qno IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cbt_questions_hierarchy
  ON cbt_questions (subject_id, chapter_id, topic_id, difficulty, is_active);

CREATE INDEX IF NOT EXISTS idx_cbt_questions_subject_text
  ON cbt_questions (subject, chapter, topic, difficulty);

-- ── 4. Reusable Test ↔ Question Mapping ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS cbt_test_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id UUID NOT NULL REFERENCES cbt_tests(id) ON DELETE CASCADE,
  section_id UUID REFERENCES cbt_sections(id) ON DELETE SET NULL,
  question_id UUID NOT NULL REFERENCES cbt_questions(id) ON DELETE CASCADE,
  qno INTEGER NOT NULL CHECK (qno > 0),
  marks_correct NUMERIC(6,2),
  marks_wrong NUMERIC(6,2),
  partial_marking BOOLEAN,
  ideal_time_seconds INTEGER CHECK (ideal_time_seconds IS NULL OR ideal_time_seconds > 0),
  cohort_attempt_count INTEGER NOT NULL DEFAULT 0,
  cohort_correct_count INTEGER NOT NULL DEFAULT 0,
  cohort_avg_time_seconds NUMERIC(7,2),
  topper_avg_time_seconds NUMERIC(7,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (test_id, qno),
  UNIQUE (test_id, question_id)
);

ALTER TABLE cbt_test_questions ADD COLUMN IF NOT EXISTS ideal_time_seconds INTEGER CHECK (ideal_time_seconds IS NULL OR ideal_time_seconds > 0);
ALTER TABLE cbt_test_questions ADD COLUMN IF NOT EXISTS cohort_attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cbt_test_questions ADD COLUMN IF NOT EXISTS cohort_correct_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cbt_test_questions ADD COLUMN IF NOT EXISTS cohort_avg_time_seconds NUMERIC(7,2);
ALTER TABLE cbt_test_questions ADD COLUMN IF NOT EXISTS topper_avg_time_seconds NUMERIC(7,2);

CREATE INDEX IF NOT EXISTS idx_cbt_test_questions_order
  ON cbt_test_questions (test_id, qno);

CREATE INDEX IF NOT EXISTS idx_cbt_test_questions_qid
  ON cbt_test_questions (question_id);

-- ── 5. Normalized Supabase Storage Image Assets ─────────────────────────────
CREATE TABLE IF NOT EXISTS cbt_question_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES cbt_questions(id) ON DELETE CASCADE,
  asset_role VARCHAR(24) NOT NULL CHECK (asset_role IN ('prompt', 'solution', 'option')),
  option_key VARCHAR(8) NOT NULL DEFAULT '',
  storage_bucket VARCHAR(80) NOT NULL DEFAULT 'cbt-assets',
  storage_path TEXT NOT NULL,
  alt_text VARCHAR(240) NOT NULL DEFAULT '',
  caption VARCHAR(240) NOT NULL DEFAULT '',
  mime_type VARCHAR(60) NOT NULL DEFAULT 'image/webp',
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cbt_assets_question
  ON cbt_question_assets (question_id, asset_role, sort_order);

-- ── 5b. Test Access Codes (Created by Approved Mentors or Admin) ────────────
CREATE TABLE IF NOT EXISTS cbt_test_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id UUID NOT NULL REFERENCES cbt_tests(id) ON DELETE CASCADE,
  code VARCHAR(24) NOT NULL,
  created_by_role VARCHAR(20) NOT NULL CHECK (created_by_role IN ('mentor', 'admin')),
  created_by_id VARCHAR(80) NOT NULL DEFAULT '',
  created_by_name VARCHAR(120) NOT NULL DEFAULT '',
  mentor_id VARCHAR(80) NOT NULL DEFAULT '',
  mentor_name VARCHAR(120) NOT NULL DEFAULT '',
  mentor_uploaded_at TIMESTAMPTZ,
  student_id VARCHAR(60) NOT NULL DEFAULT '',
  student_email VARCHAR(160) NOT NULL DEFAULT '',
  max_uses INTEGER NOT NULL DEFAULT 1 CHECK (max_uses > 0),
  used_count INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (test_id, code)
);

ALTER TABLE cbt_test_codes ADD COLUMN IF NOT EXISTS mentor_id VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE cbt_test_codes ADD COLUMN IF NOT EXISTS mentor_name VARCHAR(120) NOT NULL DEFAULT '';
ALTER TABLE cbt_test_codes ADD COLUMN IF NOT EXISTS mentor_uploaded_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_cbt_test_codes_lookup
  ON cbt_test_codes (test_id, code, is_active);

CREATE INDEX IF NOT EXISTS idx_cbt_test_codes_student
  ON cbt_test_codes (student_id, test_id, is_active);

-- ── 6. Student Attempts & Evaluation Snapshots ──────────────────────────────
CREATE TABLE IF NOT EXISTS cbt_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id UUID NOT NULL REFERENCES cbt_tests(id) ON DELETE CASCADE,
  user_id VARCHAR(80) NOT NULL,
  student_id VARCHAR(60) NOT NULL DEFAULT '',
  student_email VARCHAR(160) NOT NULL,
  student_name VARCHAR(120) NOT NULL DEFAULT 'Student',
  batch_plan VARCHAR(80) NOT NULL,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  access_code_id UUID REFERENCES cbt_test_codes(id) ON DELETE SET NULL,
  access_code_used VARCHAR(24) NOT NULL DEFAULT '',
  status VARCHAR(24) NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'submitted')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ,
  extra_seconds INTEGER NOT NULL DEFAULT 0,
  last_question_id UUID,
  tab_switch_count INTEGER NOT NULL DEFAULT 0,
  auto_submit_reason VARCHAR(64) NOT NULL DEFAULT '',
  submitted_at TIMESTAMPTZ,
  last_saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  time_spent_seconds INTEGER NOT NULL DEFAULT 0,
  score NUMERIC(8,2) NOT NULL DEFAULT 0,
  max_marks NUMERIC(8,2) NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  partial_count INTEGER NOT NULL DEFAULT 0,
  wrong_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  accuracy_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  percentile NUMERIC(5,2),
  cohort_rank INTEGER,
  subject_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  chapter_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  topic_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  difficulty_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  time_analytics JSONB NOT NULL DEFAULT '{}'::jsonb,
  mistake_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  changed_answer_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  attempt_strategy JSONB NOT NULL DEFAULT '{}'::jsonb,
  self_reflection TEXT NOT NULL DEFAULT '',
  self_rated_confidence SMALLINT CHECK (self_rated_confidence IS NULL OR (self_rated_confidence BETWEEN 1 AND 5)),
  mentor_feedback TEXT NOT NULL DEFAULT '',
  reviewed_by_mentor_id VARCHAR(80) NOT NULL DEFAULT '',
  reviewed_at TIMESTAMPTZ,
  predicted_rank JSONB,
  UNIQUE (test_id, user_id, attempt_number)
);

ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS last_saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS access_code_id UUID REFERENCES cbt_test_codes(id) ON DELETE SET NULL;
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS access_code_used VARCHAR(24) NOT NULL DEFAULT '';
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS ends_at TIMESTAMPTZ;
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS extra_seconds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS last_question_id UUID;
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS tab_switch_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS auto_submit_reason VARCHAR(64) NOT NULL DEFAULT '';
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS percentile NUMERIC(5,2);
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS cohort_rank INTEGER;
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS chapter_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS topic_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS difficulty_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS time_analytics JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS mistake_summary JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS changed_answer_summary JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS attempt_strategy JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS self_reflection TEXT NOT NULL DEFAULT '';
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS self_rated_confidence SMALLINT CHECK (self_rated_confidence IS NULL OR (self_rated_confidence BETWEEN 1 AND 5));
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS mentor_feedback TEXT NOT NULL DEFAULT '';
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS reviewed_by_mentor_id VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE cbt_attempts ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_cbt_attempts_student
  ON cbt_attempts (user_id, batch_plan, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_cbt_attempts_test_status
  ON cbt_attempts (test_id, status);

-- ── 7. Per-Question Answers & Timing ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cbt_attempt_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES cbt_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES cbt_questions(id) ON DELETE CASCADE,
  answer_payload JSONB,
  palette_state VARCHAR(24) NOT NULL DEFAULT 'not_visited'
    CHECK (palette_state IN ('not_visited', 'not_answered', 'answered', 'marked', 'answered_marked')),
  time_spent_seconds INTEGER NOT NULL DEFAULT 0,
  ideal_time_seconds INTEGER NOT NULL DEFAULT 90,
  time_efficiency VARCHAR(24) NOT NULL DEFAULT 'unclassified'
    CHECK (time_efficiency IN ('unclassified', 'fast_correct', 'ideal_correct', 'overtime_correct', 'rushed_wrong', 'overtime_wrong', 'quick_skip', 'wasted_skip')),
  visit_count INTEGER NOT NULL DEFAULT 0,
  answer_change_count INTEGER NOT NULL DEFAULT 0,
  first_answer JSONB,
  answer_switch_outcome VARCHAR(24) NOT NULL DEFAULT 'none'
    CHECK (answer_switch_outcome IN ('none', 'right_to_wrong', 'wrong_to_right', 'wrong_to_wrong', 'right_to_right')),
  awarded_marks NUMERIC(6,2) NOT NULL DEFAULT 0,
  outcome VARCHAR(24) NOT NULL DEFAULT 'skipped'
    CHECK (outcome IN ('correct', 'partial', 'wrong', 'skipped')),
  mistake_tag VARCHAR(32) NOT NULL DEFAULT ''
    CHECK (mistake_tag IN ('', 'conceptual_gap', 'silly_error', 'formula_memory', 'misread_question', 'time_pressure', 'wild_guess', 'partial_trap', 'overtime_skip')),
  is_bookmarked BOOLEAN NOT NULL DEFAULT FALSE,
  student_note TEXT NOT NULL DEFAULT '',
  mentor_remark TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (attempt_id, question_id)
);

ALTER TABLE cbt_attempt_answers ADD COLUMN IF NOT EXISTS ideal_time_seconds INTEGER NOT NULL DEFAULT 90;
ALTER TABLE cbt_attempt_answers ADD COLUMN IF NOT EXISTS time_efficiency VARCHAR(24) NOT NULL DEFAULT 'unclassified'
  CHECK (time_efficiency IN ('unclassified', 'fast_correct', 'ideal_correct', 'overtime_correct', 'rushed_wrong', 'overtime_wrong', 'quick_skip', 'wasted_skip'));
ALTER TABLE cbt_attempt_answers ADD COLUMN IF NOT EXISTS visit_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cbt_attempt_answers ADD COLUMN IF NOT EXISTS answer_change_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cbt_attempt_answers ADD COLUMN IF NOT EXISTS first_answer JSONB;
ALTER TABLE cbt_attempt_answers ADD COLUMN IF NOT EXISTS answer_switch_outcome VARCHAR(24) NOT NULL DEFAULT 'none'
  CHECK (answer_switch_outcome IN ('none', 'right_to_wrong', 'wrong_to_right', 'wrong_to_wrong', 'right_to_right'));
ALTER TABLE cbt_attempt_answers ADD COLUMN IF NOT EXISTS mistake_tag VARCHAR(32) NOT NULL DEFAULT ''
  CHECK (mistake_tag IN ('', 'conceptual_gap', 'silly_error', 'formula_memory', 'misread_question', 'time_pressure', 'wild_guess', 'partial_trap', 'overtime_skip'));
ALTER TABLE cbt_attempt_answers ADD COLUMN IF NOT EXISTS is_bookmarked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE cbt_attempt_answers ADD COLUMN IF NOT EXISTS student_note TEXT NOT NULL DEFAULT '';
ALTER TABLE cbt_attempt_answers ADD COLUMN IF NOT EXISTS mentor_remark TEXT NOT NULL DEFAULT '';
ALTER TABLE cbt_attempt_answers ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_cbt_answers_attempt
  ON cbt_attempt_answers (attempt_id);

CREATE INDEX IF NOT EXISTS idx_cbt_answers_mistake_review
  ON cbt_attempt_answers (attempt_id, outcome, mistake_tag, time_efficiency);

-- ── 8. Attempt Navigation & Answer-Change Telemetry ─────────────────────────
CREATE TABLE IF NOT EXISTS cbt_attempt_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES cbt_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES cbt_questions(id) ON DELETE CASCADE,
  event_type VARCHAR(32) NOT NULL
    CHECK (event_type IN ('visit', 'save_answer', 'clear_answer', 'mark_review', 'unmark_review')),
  previous_answer JSONB,
  next_answer JSONB,
  elapsed_seconds INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cbt_events_attempt
  ON cbt_attempt_events (attempt_id, created_at);

-- ── 9. Long-Term Student Topic Mastery Cache ────────────────────────────────
CREATE TABLE IF NOT EXISTS cbt_student_topic_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id VARCHAR(80) NOT NULL,
  student_id VARCHAR(60) NOT NULL DEFAULT '',
  subject_id UUID REFERENCES cbt_subjects(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES cbt_chapters(id) ON DELETE CASCADE,
  topic_id UUID REFERENCES cbt_topics(id) ON DELETE CASCADE,
  subject VARCHAR(60) NOT NULL DEFAULT '',
  chapter VARCHAR(120) NOT NULL DEFAULT '',
  topic VARCHAR(120) NOT NULL DEFAULT '',
  total_questions INTEGER NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  partial_count INTEGER NOT NULL DEFAULT 0,
  wrong_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  total_time_seconds INTEGER NOT NULL DEFAULT 0,
  avg_time_seconds NUMERIC(7,2) NOT NULL DEFAULT 0,
  overtime_count INTEGER NOT NULL DEFAULT 0,
  silly_error_count INTEGER NOT NULL DEFAULT 0,
  conceptual_gap_count INTEGER NOT NULL DEFAULT 0,
  accuracy_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  mastery_status VARCHAR(20) NOT NULL DEFAULT 'average'
    CHECK (mastery_status IN ('strong', 'average', 'weak')),
  last_attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, subject, chapter, topic)
);

ALTER TABLE cbt_student_topic_stats ADD COLUMN IF NOT EXISTS avg_time_seconds NUMERIC(7,2) NOT NULL DEFAULT 0;
ALTER TABLE cbt_student_topic_stats ADD COLUMN IF NOT EXISTS overtime_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cbt_student_topic_stats ADD COLUMN IF NOT EXISTS silly_error_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cbt_student_topic_stats ADD COLUMN IF NOT EXISTS conceptual_gap_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_cbt_topic_stats_user
  ON cbt_student_topic_stats (user_id, accuracy_pct ASC);

-- ── 9b. Per-Attempt Post-Test Topic & Time Analysis Rows ──────────────────
CREATE TABLE IF NOT EXISTS cbt_attempt_topic_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES cbt_attempts(id) ON DELETE CASCADE,
  test_id UUID NOT NULL REFERENCES cbt_tests(id) ON DELETE CASCADE,
  user_id VARCHAR(80) NOT NULL,
  subject_id UUID REFERENCES cbt_subjects(id) ON DELETE SET NULL,
  chapter_id UUID REFERENCES cbt_chapters(id) ON DELETE SET NULL,
  topic_id UUID REFERENCES cbt_topics(id) ON DELETE SET NULL,
  subject VARCHAR(60) NOT NULL DEFAULT '',
  chapter VARCHAR(120) NOT NULL DEFAULT '',
  topic VARCHAR(120) NOT NULL DEFAULT '',
  total_questions INTEGER NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  partial_count INTEGER NOT NULL DEFAULT 0,
  wrong_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  marks_obtained NUMERIC(8,2) NOT NULL DEFAULT 0,
  max_marks NUMERIC(8,2) NOT NULL DEFAULT 0,
  accuracy_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  total_time_seconds INTEGER NOT NULL DEFAULT 0,
  avg_time_seconds NUMERIC(7,2) NOT NULL DEFAULT 0,
  ideal_time_seconds INTEGER NOT NULL DEFAULT 0,
  overtime_count INTEGER NOT NULL DEFAULT 0,
  silly_error_count INTEGER NOT NULL DEFAULT 0,
  conceptual_gap_count INTEGER NOT NULL DEFAULT 0,
  topic_status VARCHAR(20) NOT NULL DEFAULT 'average'
    CHECK (topic_status IN ('strong', 'average', 'weak')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (attempt_id, subject, chapter, topic)
);

CREATE INDEX IF NOT EXISTS idx_cbt_attempt_topic_stats_attempt
  ON cbt_attempt_topic_stats (attempt_id, subject, accuracy_pct ASC);

CREATE INDEX IF NOT EXISTS idx_cbt_attempt_topic_stats_trend
  ON cbt_attempt_topic_stats (user_id, topic_id, created_at DESC);

-- ── 9c. Persistent Mistake Notebook & Self-Analysis Error Log ───────────────
CREATE TABLE IF NOT EXISTS cbt_mistake_notebook (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id VARCHAR(80) NOT NULL,
  student_id VARCHAR(60) NOT NULL DEFAULT '',
  question_id UUID NOT NULL REFERENCES cbt_questions(id) ON DELETE CASCADE,
  source_attempt_id UUID REFERENCES cbt_attempts(id) ON DELETE SET NULL,
  source_test_id UUID REFERENCES cbt_tests(id) ON DELETE SET NULL,
  subject_id UUID REFERENCES cbt_subjects(id) ON DELETE SET NULL,
  chapter_id UUID REFERENCES cbt_chapters(id) ON DELETE SET NULL,
  topic_id UUID REFERENCES cbt_topics(id) ON DELETE SET NULL,
  subject VARCHAR(60) NOT NULL DEFAULT '',
  chapter VARCHAR(120) NOT NULL DEFAULT '',
  topic VARCHAR(120) NOT NULL DEFAULT '',
  entry_reason VARCHAR(32) NOT NULL DEFAULT 'wrong'
    CHECK (entry_reason IN ('wrong', 'partial', 'overtime_correct', 'wasted_skip', 'bookmarked', 'mentor_flagged')),
  mistake_tag VARCHAR(32) NOT NULL DEFAULT ''
    CHECK (mistake_tag IN ('', 'conceptual_gap', 'silly_error', 'formula_memory', 'misread_question', 'time_pressure', 'wild_guess', 'partial_trap', 'overtime_skip')),
  student_note TEXT NOT NULL DEFAULT '',
  takeaway_rule TEXT NOT NULL DEFAULT '',
  mentor_remark TEXT NOT NULL DEFAULT '',
  severity VARCHAR(16) NOT NULL DEFAULT 'medium'
    CHECK (severity IN ('low', 'medium', 'high')),
  review_status VARCHAR(24) NOT NULL DEFAULT 'pending'
    CHECK (review_status IN ('pending', 'retrying', 'mastered')),
  repeat_mistake_count INTEGER NOT NULL DEFAULT 1,
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_retried_at TIMESTAMPTZ,
  next_review_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  mastered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_cbt_mistake_notebook_queue
  ON cbt_mistake_notebook (user_id, review_status, next_review_at ASC, severity DESC);

CREATE INDEX IF NOT EXISTS idx_cbt_mistake_notebook_topic
  ON cbt_mistake_notebook (user_id, subject, mistake_tag, review_status);

-- ── 10. Mentor Test Assignments & Deadlines ─────────────────────────────────
CREATE TABLE IF NOT EXISTS cbt_test_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id UUID NOT NULL REFERENCES cbt_tests(id) ON DELETE CASCADE,
  mentor_id VARCHAR(80) NOT NULL DEFAULT '',
  mentor_name VARCHAR(120) NOT NULL DEFAULT '',
  student_id VARCHAR(60) NOT NULL DEFAULT '',
  student_email VARCHAR(160) NOT NULL DEFAULT '',
  batch_plan VARCHAR(80) NOT NULL DEFAULT '',
  due_at TIMESTAMPTZ,
  status VARCHAR(24) NOT NULL DEFAULT 'assigned'
    CHECK (status IN ('assigned', 'started', 'completed')),
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cbt_assignments_student
  ON cbt_test_assignments (student_id, student_email, status, due_at);

-- ── 11. Question & Portal Issue Reports (Instant Admin Email Alerts) ────────
CREATE TABLE IF NOT EXISTS cbt_question_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID REFERENCES cbt_questions(id) ON DELETE CASCADE,
  test_id UUID REFERENCES cbt_tests(id) ON DELETE SET NULL,
  attempt_id UUID REFERENCES cbt_attempts(id) ON DELETE SET NULL,
  report_category VARCHAR(32) NOT NULL DEFAULT 'question_issue'
    CHECK (report_category IN ('question_issue', 'diagram_not_loading', 'timer_sync', 'portal_crash', 'slow_loading', 'other')),
  qno INTEGER,
  reported_by_role VARCHAR(20) NOT NULL CHECK (reported_by_role IN ('student', 'mentor', 'admin')),
  reported_by_id VARCHAR(80) NOT NULL DEFAULT '',
  reported_by_email VARCHAR(160) NOT NULL DEFAULT '',
  student_name VARCHAR(120) NOT NULL DEFAULT '',
  student_id VARCHAR(60) NOT NULL DEFAULT '',
  batch_plan VARCHAR(80) NOT NULL DEFAULT '',
  reason VARCHAR(80) NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  browser_info JSONB NOT NULL DEFAULT '{}'::jsonb,
  admin_email_sent BOOLEAN NOT NULL DEFAULT FALSE,
  admin_email_error TEXT NOT NULL DEFAULT '',
  status VARCHAR(24) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  resolved_by VARCHAR(80) NOT NULL DEFAULT '',
  resolved_note TEXT NOT NULL DEFAULT '',
  live_fix_applied BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

ALTER TABLE cbt_question_reports ALTER COLUMN question_id DROP NOT NULL;
ALTER TABLE cbt_question_reports ADD COLUMN IF NOT EXISTS report_category VARCHAR(32) NOT NULL DEFAULT 'question_issue'
  CHECK (report_category IN ('question_issue', 'diagram_not_loading', 'timer_sync', 'portal_crash', 'slow_loading', 'other'));
ALTER TABLE cbt_question_reports ADD COLUMN IF NOT EXISTS qno INTEGER;
ALTER TABLE cbt_question_reports ADD COLUMN IF NOT EXISTS student_name VARCHAR(120) NOT NULL DEFAULT '';
ALTER TABLE cbt_question_reports ADD COLUMN IF NOT EXISTS student_id VARCHAR(60) NOT NULL DEFAULT '';
ALTER TABLE cbt_question_reports ADD COLUMN IF NOT EXISTS batch_plan VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE cbt_question_reports ADD COLUMN IF NOT EXISTS browser_info JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE cbt_question_reports ADD COLUMN IF NOT EXISTS admin_email_sent BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE cbt_question_reports ADD COLUMN IF NOT EXISTS admin_email_error TEXT NOT NULL DEFAULT '';
ALTER TABLE cbt_question_reports ADD COLUMN IF NOT EXISTS resolved_by VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE cbt_question_reports ADD COLUMN IF NOT EXISTS live_fix_applied BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_cbt_reports_status
  ON cbt_question_reports (status, created_at DESC);

-- ── 12. Student Re-Attempt Requests (After 3rd Attempt Limit) ───────────────
CREATE TABLE IF NOT EXISTS cbt_reattempt_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id UUID NOT NULL REFERENCES cbt_tests(id) ON DELETE CASCADE,
  user_id VARCHAR(80) NOT NULL,
  student_id VARCHAR(60) NOT NULL DEFAULT '',
  student_name VARCHAR(120) NOT NULL DEFAULT '',
  student_email VARCHAR(160) NOT NULL DEFAULT '',
  batch_plan VARCHAR(80) NOT NULL DEFAULT '',
  attempts_used INTEGER NOT NULL DEFAULT 3,
  reason TEXT NOT NULL DEFAULT '',
  status VARCHAR(24) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  granted_attempts INTEGER NOT NULL DEFAULT 1,
  admin_note TEXT NOT NULL DEFAULT '',
  resolved_by VARCHAR(80) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_cbt_reattempt_requests_status
  ON cbt_reattempt_requests (status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cbt_reattempt_pending_unique
  ON cbt_reattempt_requests (test_id, user_id)
  WHERE status = 'pending';
