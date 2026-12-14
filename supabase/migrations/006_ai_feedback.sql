-- ============================================================================
-- SkillExchange — Migration 006: AI Feedback on Explanation Videos
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.explanation_ai_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL UNIQUE REFERENCES public.attempts(id) ON DELETE CASCADE,
  suggested_score INTEGER NOT NULL CHECK (suggested_score >= 0 AND suggested_score <= 50),
  rubric JSONB NOT NULL DEFAULT '{}'::jsonb,
  strengths TEXT[] NOT NULL DEFAULT '{}'::text[],
  improvements TEXT[] NOT NULL DEFAULT '{}'::text[],
  summary TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_explanation_ai_feedback_attempt
  ON public.explanation_ai_feedback(attempt_id);

ALTER TABLE public.explanation_ai_feedback ENABLE ROW LEVEL SECURITY;

-- Admin can read all AI feedback rows
DROP POLICY IF EXISTS "ai_feedback_select_admin" ON public.explanation_ai_feedback;
CREATE POLICY "ai_feedback_select_admin"
  ON public.explanation_ai_feedback FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- Learner can read feedback for their own attempt ONLY after final scoring (passed or failed)
DROP POLICY IF EXISTS "ai_feedback_select_learner_after_scoring" ON public.explanation_ai_feedback;
CREATE POLICY "ai_feedback_select_learner_after_scoring"
  ON public.explanation_ai_feedback FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.attempts a
      WHERE a.id = explanation_ai_feedback.attempt_id
        AND a.user_id = auth.uid()
        AND a.status IN ('passed', 'failed')
    )
  );

-- Only admins may insert/update/delete AI feedback rows (via server route with admin session)
DROP POLICY IF EXISTS "ai_feedback_admin_insert" ON public.explanation_ai_feedback;
CREATE POLICY "ai_feedback_admin_insert"
  ON public.explanation_ai_feedback FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "ai_feedback_admin_update" ON public.explanation_ai_feedback;
CREATE POLICY "ai_feedback_admin_update"
  ON public.explanation_ai_feedback FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "ai_feedback_admin_delete" ON public.explanation_ai_feedback;
CREATE POLICY "ai_feedback_admin_delete"
  ON public.explanation_ai_feedback FOR DELETE
  TO authenticated
  USING (public.is_admin());
