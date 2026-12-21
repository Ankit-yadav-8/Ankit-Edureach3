-- Fresh PostgreSQL Schema for Campus Point CBT Test Platform
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cbt_tests_batch_pub
  ON cbt_tests (batch_plan, is_published, created_at DESC);

CREATE TABLE IF NOT EXISTS cbt_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id UUID NOT NULL REFERENCES cbt_tests(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 1,
  marks_correct NUMERIC(6,2) NOT NULL DEFAULT 4,
  marks_wrong NUMERIC(6,2) NOT NULL DEFAULT -1,
  partial_marking BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_cbt_sections_test
  ON cbt_sections (test_id, sort_order);

CREATE TABLE IF NOT EXISTS cbt_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id UUID NOT NULL REFERENCES cbt_tests(id) ON DELETE CASCADE,
  section_id UUID REFERENCES cbt_sections(id) ON DELETE SET NULL,
  qno INTEGER NOT NULL CHECK (qno > 0),
  question_type VARCHAR(24) NOT NULL DEFAULT 'single'
    CHECK (question_type IN ('single', 'multi', 'numerical', 'custom')),
  subject VARCHAR(60) NOT NULL DEFAULT 'Physics',
  topic VARCHAR(120) NOT NULL DEFAULT '',
  difficulty VARCHAR(24) NOT NULL DEFAULT 'moderate'
    CHECK (difficulty IN ('easy', 'moderate', 'hard')),
  prompt_latex TEXT NOT NULL DEFAULT '',
  prompt_image_url TEXT NOT NULL DEFAULT '',
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  correct_answer JSONB NOT NULL,
  marks_correct NUMERIC(6,2) NOT NULL DEFAULT 4,
  marks_wrong NUMERIC(6,2) NOT NULL DEFAULT -1,
  partial_marking BOOLEAN NOT NULL DEFAULT FALSE,
  solution_latex TEXT NOT NULL DEFAULT '',
  solution_image_url TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (test_id, qno)
);

CREATE INDEX IF NOT EXISTS idx_cbt_questions_test_qno
  ON cbt_questions (test_id, qno);

CREATE TABLE IF NOT EXISTS cbt_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id UUID NOT NULL REFERENCES cbt_tests(id) ON DELETE CASCADE,
  user_id VARCHAR(80) NOT NULL,
  student_id VARCHAR(60) NOT NULL DEFAULT '',
  student_email VARCHAR(160) NOT NULL,
  student_name VARCHAR(120) NOT NULL DEFAULT 'Student',
  batch_plan VARCHAR(80) NOT NULL,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  status VARCHAR(24) NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'submitted')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submitted_at TIMESTAMPTZ,
  time_spent_seconds INTEGER NOT NULL DEFAULT 0,
  score NUMERIC(8,2) NOT NULL DEFAULT 0,
  max_marks NUMERIC(8,2) NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  partial_count INTEGER NOT NULL DEFAULT 0,
  wrong_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  accuracy_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  subject_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  predicted_rank JSONB,
  UNIQUE (test_id, user_id, attempt_number)
);

CREATE INDEX IF NOT EXISTS idx_cbt_attempts_student
  ON cbt_attempts (user_id, batch_plan, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_cbt_attempts_test_status
  ON cbt_attempts (test_id, status);

CREATE TABLE IF NOT EXISTS cbt_attempt_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES cbt_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES cbt_questions(id) ON DELETE CASCADE,
  answer_payload JSONB,
  palette_state VARCHAR(24) NOT NULL DEFAULT 'not_visited'
    CHECK (palette_state IN ('not_visited', 'not_answered', 'answered', 'marked', 'answered_marked')),
  time_spent_seconds INTEGER NOT NULL DEFAULT 0,
  awarded_marks NUMERIC(6,2) NOT NULL DEFAULT 0,
  outcome VARCHAR(24) NOT NULL DEFAULT 'skipped'
    CHECK (outcome IN ('correct', 'partial', 'wrong', 'skipped')),
  UNIQUE (attempt_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_cbt_answers_attempt
  ON cbt_attempt_answers (attempt_id);
