-- ============================================================================
-- SkillExchange — Migration 002: Assessment Engine, Credit Economy & Admin
-- ============================================================================

-- ============================================================================
-- 1. ENUMS & SCHEMA UPDATES
-- ============================================================================

DO $$ BEGIN
  CREATE TYPE public.video_kind AS ENUM ('lesson', 'explanation');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.attempt_status AS ENUM ('in_progress', 'pending_review', 'passed', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.credit_tx_type AS ENUM (
    'test_reward',
    'upload_reward',
    'unlock_spend',
    'uploader_earning',
    'purchase'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- videos.kind
ALTER TABLE public.videos
  ADD COLUMN IF NOT EXISTS kind public.video_kind NOT NULL DEFAULT 'lesson';

CREATE INDEX IF NOT EXISTS idx_videos_kind_status
  ON public.videos(kind, status, created_at DESC);

-- tests defaults & metadata
ALTER TABLE public.tests
  ALTER COLUMN pass_mark SET DEFAULT 60;

ALTER TABLE public.tests
  ADD COLUMN IF NOT EXISTS difficulty TEXT NOT NULL DEFAULT 'Intermediate',
  ADD COLUMN IF NOT EXISTS time_limit_min INTEGER NOT NULL DEFAULT 15 CHECK (time_limit_min > 0);

-- attempts lifecycle columns
ALTER TABLE public.attempts
  ADD COLUMN IF NOT EXISTS status public.attempt_status NOT NULL DEFAULT 'in_progress',
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS admin_note TEXT,
  ADD COLUMN IF NOT EXISTS answers JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_attempts_status_created
  ON public.attempts(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attempts_user_test
  ON public.attempts(user_id, test_id, created_at DESC);

-- credit_rules table
CREATE TABLE IF NOT EXISTS public.credit_rules (
  key TEXT PRIMARY KEY,
  value NUMERIC NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.credit_rules (key, value, description)
VALUES
  ('test_pass_reward',   50,  'Released credits awarded once when passing a skill test'),
  ('unlock_cost',        10,  'Credits charged to a learner to unlock a lesson video'),
  ('upload_held_reward', 30,  'Held credits granted when an uploaded lesson is approved'),
  ('release_min_avg',    3.5, 'Minimum weighted average rating to release held upload reward'),
  ('release_min_count',  5,   'Minimum total ratings required to release held upload reward'),
  ('uploader_share_pct', 70,  'Percentage of unlock_cost paid to the lesson uploader')
ON CONFLICT (key) DO NOTHING;

-- Migrate credit_transactions.type from TEXT to credit_tx_type enum safely
DO $$
DECLARE
  col_udt TEXT;
BEGIN
  SELECT udt_name INTO col_udt
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'credit_transactions'
    AND column_name = 'type';

  IF col_udt <> 'credit_tx_type' THEN
    ALTER TABLE public.credit_transactions
      ALTER COLUMN type TYPE public.credit_tx_type
      USING type::public.credit_tx_type;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_credit_tx_type_status
  ON public.credit_transactions(type, status);

CREATE INDEX IF NOT EXISTS idx_credit_tx_ref
  ON public.credit_transactions(ref_id);

-- Ensure credit_wallets.balance >= 0 constraint exists
DO $$ BEGIN
  ALTER TABLE public.credit_wallets
    ADD CONSTRAINT credit_wallets_balance_nonnegative CHECK (balance >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 2. WALLET SYNC & RATING RELEASE TRIGGERS
-- ============================================================================

-- Helper: read numeric credit rule with safe fallback
CREATE OR REPLACE FUNCTION public.get_credit_rule(p_key TEXT, p_default NUMERIC)
RETURNS NUMERIC
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT value FROM public.credit_rules WHERE key = p_key),
    p_default
  );
$$;

-- Sync credit_wallets.balance = SUM(amount) of status='released' rows
-- Fires after any INSERT/UPDATE/DELETE on credit_transactions.
-- If balance would become < 0, the CHECK constraint on credit_wallets aborts the tx!
CREATE OR REPLACE FUNCTION public.sync_credit_wallet_balance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_user UUID;
  new_bal INTEGER;
BEGIN
  target_user := COALESCE(NEW.user_id, OLD.user_id);

  SELECT COALESCE(SUM(amount), 0)::INTEGER INTO new_bal
  FROM public.credit_transactions
  WHERE user_id = target_user
    AND status = 'released';

  INSERT INTO public.credit_wallets (user_id, balance, updated_at)
  VALUES (target_user, new_bal, NOW())
  ON CONFLICT (user_id) DO UPDATE
    SET balance = EXCLUDED.balance,
        updated_at = NOW();

  -- If user_id changed on UPDATE (rare), also sync OLD.user_id
  IF TG_OP = 'UPDATE' AND OLD.user_id IS DISTINCT FROM NEW.user_id THEN
    SELECT COALESCE(SUM(amount), 0)::INTEGER INTO new_bal
    FROM public.credit_transactions
    WHERE user_id = OLD.user_id
      AND status = 'released';

    INSERT INTO public.credit_wallets (user_id, balance, updated_at)
    VALUES (OLD.user_id, new_bal, NOW())
    ON CONFLICT (user_id) DO UPDATE
      SET balance = EXCLUDED.balance,
          updated_at = NOW();
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_credit_wallet_balance ON public.credit_transactions;
CREATE TRIGGER trg_sync_credit_wallet_balance
  AFTER INSERT OR UPDATE OR DELETE ON public.credit_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_credit_wallet_balance();

-- Release held upload_reward once a video reaches release_min_avg and release_min_count
CREATE OR REPLACE FUNCTION public.maybe_release_upload_reward()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_min_avg NUMERIC;
  v_min_count INTEGER;
  v_avg NUMERIC;
  v_count INTEGER;
BEGIN
  v_min_avg := public.get_credit_rule('release_min_avg', 3.5);
  v_min_count := public.get_credit_rule('release_min_count', 5)::INTEGER;

  SELECT avg_rating, rating_count INTO v_avg, v_count
  FROM public.video_stats
  WHERE video_id = NEW.video_id;

  IF COALESCE(v_count, 0) >= v_min_count AND COALESCE(v_avg, 0) >= v_min_avg THEN
    UPDATE public.credit_transactions
    SET status = 'released'
    WHERE type = 'upload_reward'
      AND status = 'held'
      AND ref_id = NEW.video_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_maybe_release_upload_reward ON public.video_ratings;
CREATE TRIGGER trg_maybe_release_upload_reward
  AFTER INSERT OR UPDATE ON public.video_ratings
  FOR EACH ROW
  EXECUTE FUNCTION public.maybe_release_upload_reward();

-- ============================================================================
-- 3. UPDATED VIEWS (uploader_profiles lesson-only, user_credit_summary, leaderboard)
-- ============================================================================

CREATE OR REPLACE VIEW public.uploader_profiles AS
SELECT
  p.id,
  p.full_name,
  p.role,
  COUNT(v.id) FILTER (WHERE v.status = 'approved' AND v.kind = 'lesson')::INTEGER AS approved_video_count,
  COALESCE(
    ROUND(
      AVG(vs.credibility_score) FILTER (
        WHERE v.status = 'approved' AND v.kind = 'lesson' AND vs.credibility_score > 0
      )
    )::INTEGER,
    0
  ) AS uploader_credibility
FROM public.profiles p
LEFT JOIN public.videos v ON v.uploader_id = p.id
LEFT JOIN public.video_stats vs ON vs.video_id = v.id
GROUP BY p.id, p.full_name, p.role;

CREATE OR REPLACE VIEW public.user_credit_summary AS
SELECT
  p.id AS user_id,
  COALESCE(w.balance, 0)::INTEGER AS balance,
  COALESCE(SUM(t.amount) FILTER (WHERE t.status = 'held' AND t.amount > 0), 0)::INTEGER AS held,
  COALESCE(SUM(t.amount) FILTER (WHERE t.status = 'released' AND t.amount > 0), 0)::INTEGER AS total_earned,
  COALESCE(ABS(SUM(t.amount) FILTER (WHERE t.status = 'released' AND t.amount < 0)), 0)::INTEGER AS total_spent
FROM public.profiles p
LEFT JOIN public.credit_wallets w ON w.user_id = p.id
LEFT JOIN public.credit_transactions t ON t.user_id = p.id
GROUP BY p.id, w.balance;

CREATE OR REPLACE VIEW public.leaderboard AS
SELECT
  p.id AS user_id,
  p.full_name,
  p.role,
  COUNT(v.id) FILTER (WHERE v.status = 'approved' AND v.kind = 'lesson')::INTEGER AS approved_videos,
  COALESCE(
    ROUND(
      AVG(vs.credibility_score) FILTER (
        WHERE v.status = 'approved' AND v.kind = 'lesson' AND vs.credibility_score > 0
      )
    )::INTEGER,
    0
  ) AS avg_credibility,
  COALESCE(
    SUM(vs.rating_count) FILTER (WHERE v.status = 'approved' AND v.kind = 'lesson'),
    0
  )::INTEGER AS total_ratings
FROM public.profiles p
LEFT JOIN public.videos v ON v.uploader_id = p.id
LEFT JOIN public.video_stats vs ON vs.video_id = v.id
WHERE p.role IN ('contributor', 'admin')
GROUP BY p.id, p.full_name, p.role
ORDER BY avg_credibility DESC, approved_videos DESC, total_ratings DESC;

GRANT SELECT ON public.uploader_profiles TO authenticated, anon;
GRANT SELECT ON public.user_credit_summary TO authenticated;
GRANT SELECT ON public.leaderboard TO authenticated, anon;

-- ============================================================================
-- 4. RLS UPDATES (Strict Credit Security, Video Kind Isolation, Explanation Uploads)
-- ============================================================================

ALTER TABLE public.credit_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "credit_rules_select_auth" ON public.credit_rules;
CREATE POLICY "credit_rules_select_auth" ON public.credit_rules
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "credit_rules_admin_write" ON public.credit_rules;
CREATE POLICY "credit_rules_admin_write" ON public.credit_rules
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Enforce read-only RLS on credit_wallets & credit_transactions (all writes via SECURITY DEFINER RPCs)
DROP POLICY IF EXISTS "credit_wallets_admin_write" ON public.credit_wallets;
DROP POLICY IF EXISTS "credit_transactions_admin_write" ON public.credit_transactions;

DROP POLICY IF EXISTS "credit_wallets_select_own_or_admin" ON public.credit_wallets;
CREATE POLICY "credit_wallets_select_own_or_admin" ON public.credit_wallets
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "credit_transactions_select_own_or_admin" ON public.credit_transactions;
CREATE POLICY "credit_transactions_select_own_or_admin" ON public.credit_transactions
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- Videos RLS: lessons visible to all authenticated when approved; explanations ONLY to owner + admin
DROP POLICY IF EXISTS "videos_select_approved_or_own_or_admin" ON public.videos;
CREATE POLICY "videos_select_approved_or_own_or_admin" ON public.videos
  FOR SELECT USING (
    (status = 'approved' AND kind = 'lesson' AND auth.uid() IS NOT NULL)
    OR uploader_id = auth.uid()
    OR public.is_admin()
  );

-- Allow contributors/admins to insert lesson videos, AND any authenticated user to insert explanation videos
DROP POLICY IF EXISTS "videos_insert_contributor_pending_or_admin" ON public.videos;
CREATE POLICY "videos_insert_contributor_pending_or_admin" ON public.videos
  FOR INSERT WITH CHECK (
    public.is_admin()
    OR (
      uploader_id = auth.uid()
      AND status = 'pending'
      AND (
        (kind = 'lesson' AND public.is_contributor_or_admin())
        OR kind = 'explanation'
      )
    )
  );

-- Storage: allow authenticated learners to upload explanation videos to their own folder in 'videos' bucket
DROP POLICY IF EXISTS "videos_contributor_insert" ON storage.objects;
CREATE POLICY "videos_authenticated_insert_own" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'videos'
    AND (
      public.is_admin()
      OR (auth.uid() IS NOT NULL AND (storage.foldername(name))[1] = auth.uid()::TEXT)
    )
  );

-- Attempts RLS: users read own attempts; writes strictly through RPCs (plus admin read/manage)
DROP POLICY IF EXISTS "attempts_own_or_admin" ON public.attempts;
DROP POLICY IF EXISTS "attempts_select_own_or_admin" ON public.attempts;
CREATE POLICY "attempts_select_own_or_admin" ON public.attempts
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- ============================================================================
-- 5. SECURITY DEFINER FUNCTIONS (Assessment, Credits, Admin Actions)
-- ============================================================================

-- Fetch test questions WITHOUT correct_index (anti-cheat)
CREATE OR REPLACE FUNCTION public.get_test_questions(p_test_id UUID)
RETURNS TABLE (
  id UUID,
  test_id UUID,
  text TEXT,
  options JSONB
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT q.id, q.test_id, q.text, q.options
  FROM public.questions q
  WHERE q.test_id = p_test_id
  ORDER BY q.id;
END;
$$;

-- Fetch post-submission per-question review WITH correct_index (only after submit!)
CREATE OR REPLACE FUNCTION public.get_attempt_review(p_attempt_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempt public.attempts%ROWTYPE;
  v_items JSONB;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_attempt
  FROM public.attempts
  WHERE id = p_attempt_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attempt not found.';
  END IF;

  IF v_attempt.user_id <> auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not authorized to view this attempt.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_attempt.submitted_at IS NULL THEN
    RAISE EXCEPTION 'Attempt has not been submitted yet.';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'question_id', q.id,
        'text', q.text,
        'options', q.options,
        'correct_index', q.correct_index,
        'selected_index', CASE
          WHEN v_attempt.answers ? q.id::TEXT THEN (v_attempt.answers ->> q.id::TEXT)::INTEGER
          ELSE NULL
        END,
        'is_correct', (
          v_attempt.answers ? q.id::TEXT
          AND (v_attempt.answers ->> q.id::TEXT)::INTEGER = q.correct_index
        )
      )
      ORDER BY q.id
    ),
    '[]'::jsonb
  ) INTO v_items
  FROM public.questions q
  WHERE q.test_id = v_attempt.test_id;

  RETURN jsonb_build_object(
    'attempt_id', v_attempt.id,
    'mcq_score', v_attempt.mcq_score,
    'explanation_score', v_attempt.explanation_score,
    'total', v_attempt.total,
    'status', v_attempt.status,
    'passed', v_attempt.passed,
    'admin_note', v_attempt.admin_note,
    'items', v_items
  );
END;
$$;

-- 1) submit_mcq(test_id, answers jsonb)
CREATE OR REPLACE FUNCTION public.submit_mcq(
  p_test_id UUID,
  p_answers JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_total_q INTEGER;
  v_correct INTEGER := 0;
  v_mcq_score NUMERIC(5,2);
  v_attempt_id UUID;
  v_has_pending BOOLEAN;
  v_items JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tests WHERE id = p_test_id) THEN
    RAISE EXCEPTION 'Test not found.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.attempts
    WHERE user_id = v_uid
      AND test_id = p_test_id
      AND status = 'pending_review'
  ) INTO v_has_pending;

  IF v_has_pending THEN
    RAISE EXCEPTION 'You already have an attempt pending admin review for this test.';
  END IF;

  SELECT
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (
      WHERE p_answers ? q.id::TEXT
        AND (p_answers ->> q.id::TEXT)::INTEGER = q.correct_index
    )::INTEGER
  INTO v_total_q, v_correct
  FROM public.questions q
  WHERE q.test_id = p_test_id;

  IF v_total_q = 0 THEN
    RAISE EXCEPTION 'This test has no questions configured.';
  END IF;

  v_mcq_score := ROUND((v_correct::NUMERIC / v_total_q::NUMERIC) * 50.0, 2);

  INSERT INTO public.attempts (
    user_id,
    test_id,
    mcq_score,
    total,
    passed,
    status,
    started_at,
    submitted_at,
    answers
  )
  VALUES (
    v_uid,
    p_test_id,
    v_mcq_score,
    v_mcq_score,
    FALSE,
    'in_progress',
    NOW(),
    NOW(),
    COALESCE(p_answers, '{}'::jsonb)
  )
  RETURNING id INTO v_attempt_id;

  SELECT jsonb_agg(
    jsonb_build_object(
      'question_id', q.id,
      'text', q.text,
      'options', q.options,
      'correct_index', q.correct_index,
      'selected_index', CASE
        WHEN p_answers ? q.id::TEXT THEN (p_answers ->> q.id::TEXT)::INTEGER
        ELSE NULL
      END,
      'is_correct', (
        p_answers ? q.id::TEXT
        AND (p_answers ->> q.id::TEXT)::INTEGER = q.correct_index
      )
    )
    ORDER BY q.id
  ) INTO v_items
  FROM public.questions q
  WHERE q.test_id = p_test_id;

  RETURN jsonb_build_object(
    'attempt_id', v_attempt_id,
    'mcq_score', v_mcq_score,
    'correct_count', v_correct,
    'total_questions', v_total_q,
    'items', COALESCE(v_items, '[]'::jsonb)
  );
END;
$$;

-- 2) submit_explanation(attempt_id, video_id)
CREATE OR REPLACE FUNCTION public.submit_explanation(
  p_attempt_id UUID,
  p_video_id UUID
)
RETURNS public.attempts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_attempt public.attempts%ROWTYPE;
  v_video public.videos%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_attempt
  FROM public.attempts
  WHERE id = p_attempt_id AND user_id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attempt not found.';
  END IF;

  IF v_attempt.status <> 'in_progress' THEN
    RAISE EXCEPTION 'Explanation has already been submitted for this attempt.';
  END IF;

  SELECT * INTO v_video
  FROM public.videos
  WHERE id = p_video_id AND uploader_id = v_uid AND kind = 'explanation';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Explanation video not found or not owned by you.';
  END IF;

  UPDATE public.attempts
  SET explanation_video_id = p_video_id,
      status = 'pending_review',
      submitted_at = NOW()
  WHERE id = p_attempt_id
  RETURNING * INTO v_attempt;

  RETURN v_attempt;
END;
$$;

-- 3) score_explanation(attempt_id, score 0-50, note) [admin only]
CREATE OR REPLACE FUNCTION public.score_explanation(
  p_attempt_id UUID,
  p_score NUMERIC,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempt public.attempts%ROWTYPE;
  v_pass_mark INTEGER;
  v_total NUMERIC(5,2);
  v_passed BOOLEAN;
  v_user_role public.user_role;
  v_reward INTEGER;
  v_promoted BOOLEAN := FALSE;
  v_credits_awarded INTEGER := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_score < 0 OR p_score > 50 THEN
    RAISE EXCEPTION 'Explanation score must be between 0 and 50.';
  END IF;

  SELECT * INTO v_attempt
  FROM public.attempts
  WHERE id = p_attempt_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attempt not found.';
  END IF;

  SELECT pass_mark INTO v_pass_mark
  FROM public.tests
  WHERE id = v_attempt.test_id;

  v_total := ROUND(v_attempt.mcq_score + p_score, 2);
  v_passed := v_total >= COALESCE(v_pass_mark, 60);

  UPDATE public.attempts
  SET explanation_score = ROUND(p_score, 2),
      total = v_total,
      passed = v_passed,
      status = CASE WHEN v_passed THEN 'passed'::public.attempt_status ELSE 'failed'::public.attempt_status END,
      admin_note = p_note
  WHERE id = p_attempt_id;

  IF v_attempt.explanation_video_id IS NOT NULL THEN
    UPDATE public.videos
    SET status = CASE WHEN v_passed THEN 'approved'::public.video_status ELSE 'rejected'::public.video_status END
    WHERE id = v_attempt.explanation_video_id;
  END IF;

  IF v_passed THEN
    SELECT role INTO v_user_role
    FROM public.profiles
    WHERE id = v_attempt.user_id;

    IF v_user_role = 'learner' THEN
      UPDATE public.profiles
      SET role = 'contributor'
      WHERE id = v_attempt.user_id;
      v_promoted := TRUE;
    END IF;

    -- Award test_pass_reward once per (user_id, test_id)
    IF NOT EXISTS (
      SELECT 1 FROM public.credit_transactions
      WHERE user_id = v_attempt.user_id
        AND type = 'test_reward'
        AND ref_id = v_attempt.test_id
    ) THEN
      v_reward := public.get_credit_rule('test_pass_reward', 50)::INTEGER;
      INSERT INTO public.credit_transactions (user_id, amount, type, status, ref_id)
      VALUES (v_attempt.user_id, v_reward, 'test_reward', 'released', v_attempt.test_id);
      v_credits_awarded := v_reward;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'attempt_id', p_attempt_id,
    'mcq_score', v_attempt.mcq_score,
    'explanation_score', ROUND(p_score, 2),
    'total', v_total,
    'passed', v_passed,
    'promoted_to_contributor', v_promoted,
    'credits_awarded', v_credits_awarded
  );
END;
$$;

-- 4) approve_video(video_id, note) [admin only]
CREATE OR REPLACE FUNCTION public.approve_video(
  p_video_id UUID,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_video public.videos%ROWTYPE;
  v_held_reward INTEGER;
  v_reward_created BOOLEAN := FALSE;
BEGIN
  IF v_admin_id IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_video
  FROM public.videos
  WHERE id = p_video_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Video not found.';
  END IF;

  UPDATE public.videos
  SET status = 'approved'
  WHERE id = p_video_id;

  IF v_admin_id IS NOT NULL THEN
    INSERT INTO public.video_reviews (video_id, admin_id, decision, note)
    VALUES (p_video_id, v_admin_id, 'approved', p_note);
  END IF;

  -- Add held upload_reward once per lesson video
  IF v_video.kind = 'lesson' AND NOT EXISTS (
    SELECT 1 FROM public.credit_transactions
    WHERE type = 'upload_reward'
      AND ref_id = p_video_id
  ) THEN
    v_held_reward := public.get_credit_rule('upload_held_reward', 30)::INTEGER;
    INSERT INTO public.credit_transactions (user_id, amount, type, status, ref_id)
    VALUES (v_video.uploader_id, v_held_reward, 'upload_reward', 'held', p_video_id);
    v_reward_created := TRUE;
  END IF;

  RETURN jsonb_build_object(
    'video_id', p_video_id,
    'status', 'approved',
    'held_reward_added', v_reward_created,
    'held_amount', COALESCE(v_held_reward, 0)
  );
END;
$$;

-- 5) reject_video(video_id, note) [admin only]
CREATE OR REPLACE FUNCTION public.reject_video(
  p_video_id UUID,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
BEGIN
  IF v_admin_id IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.videos WHERE id = p_video_id) THEN
    RAISE EXCEPTION 'Video not found.';
  END IF;

  UPDATE public.videos
  SET status = 'rejected'
  WHERE id = p_video_id;

  IF v_admin_id IS NOT NULL THEN
    INSERT INTO public.video_reviews (video_id, admin_id, decision, note)
    VALUES (p_video_id, v_admin_id, 'rejected', p_note);
  END IF;

  RETURN jsonb_build_object(
    'video_id', p_video_id,
    'status', 'rejected'
  );
END;
$$;

-- 6) unlock_video(video_id) — atomic & idempotent
CREATE OR REPLACE FUNCTION public.unlock_video(p_video_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_video public.videos%ROWTYPE;
  v_balance INTEGER;
  v_cost INTEGER;
  v_share_pct NUMERIC;
  v_uploader_earning INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_video
  FROM public.videos
  WHERE id = p_video_id AND status = 'approved' AND kind = 'lesson';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Approved lesson video not found.';
  END IF;

  -- Ensure wallet row exists and lock it for atomic debit
  INSERT INTO public.credit_wallets (user_id, balance)
  VALUES (v_uid, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT balance INTO v_balance
  FROM public.credit_wallets
  WHERE user_id = v_uid
  FOR UPDATE;

  -- Idempotent: already unlocked or uploader
  IF v_video.uploader_id = v_uid OR EXISTS (
    SELECT 1 FROM public.video_access
    WHERE user_id = v_uid AND video_id = p_video_id
  ) THEN
    RETURN jsonb_build_object(
      'already_unlocked', TRUE,
      'cost', 0,
      'balance', v_balance
    );
  END IF;

  v_cost := public.get_credit_rule('unlock_cost', 10)::INTEGER;
  v_share_pct := public.get_credit_rule('uploader_share_pct', 70);
  v_uploader_earning := ROUND((v_cost * v_share_pct) / 100.0)::INTEGER;

  IF v_balance < v_cost THEN
    RAISE EXCEPTION 'Insufficient credits. You need % credits (current balance: %).', v_cost, v_balance
      USING ERRCODE = 'check_violation';
  END IF;

  -- Record access first (unique constraint also guards concurrency)
  INSERT INTO public.video_access (user_id, video_id, via)
  VALUES (v_uid, p_video_id, 'credits');

  -- Debit learner
  INSERT INTO public.credit_transactions (user_id, amount, type, status, ref_id)
  VALUES (v_uid, -v_cost, 'unlock_spend', 'released', p_video_id);

  -- Credit uploader
  IF v_uploader_earning > 0 THEN
    INSERT INTO public.credit_transactions (user_id, amount, type, status, ref_id)
    VALUES (v_video.uploader_id, v_uploader_earning, 'uploader_earning', 'released', p_video_id);
  END IF;

  SELECT balance INTO v_balance
  FROM public.credit_wallets
  WHERE user_id = v_uid;

  RETURN jsonb_build_object(
    'already_unlocked', FALSE,
    'cost', v_cost,
    'uploader_earning', v_uploader_earning,
    'balance', v_balance
  );
END;
$$;

-- 7) buy_credits(pack) — demo purchase for packs 50, 150, 500
CREATE OR REPLACE FUNCTION public.buy_credits(p_pack INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_balance INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_pack NOT IN (50, 150, 500) THEN
    RAISE EXCEPTION 'Invalid credit pack. Choose 50, 150, or 500 credits.';
  END IF;

  INSERT INTO public.credit_transactions (user_id, amount, type, status, ref_id)
  VALUES (v_uid, p_pack, 'purchase', 'released', NULL);

  SELECT balance INTO v_balance
  FROM public.credit_wallets
  WHERE user_id = v_uid;

  RETURN jsonb_build_object(
    'added', p_pack,
    'balance', COALESCE(v_balance, p_pack)
  );
END;
$$;

-- Admin helper: update user role cleanly
CREATE OR REPLACE FUNCTION public.admin_set_user_role(
  p_target_user_id UUID,
  p_new_role public.user_role
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.profiles
  SET role = p_new_role
  WHERE id = p_target_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_test_questions(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_attempt_review(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_mcq(UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_explanation(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.score_explanation(UUID, NUMERIC, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_video(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_video(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unlock_video(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.buy_credits(INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(UUID, public.user_role) TO authenticated;

-- ============================================================================
-- 6. SEED: 6 ORIGINAL TESTS (8 MCQs EACH) + DEMO CREDIT TRANSACTIONS
-- ============================================================================

WITH test_defs(id, topic_slug, title, pass_mark, difficulty, time_limit_min) AS (
  VALUES
    ('33333333-3333-4333-8333-333333333301'::uuid, 'eng-dsa-dp',           'Dynamic Programming Mastery Check',        60, 'Advanced',     15),
    ('33333333-3333-4333-8333-333333333302'::uuid, 'cbse-maths-quadratic', 'Quadratic Equations & Roots Assessment',   60, 'Beginner',     12),
    ('33333333-3333-4333-8333-333333333303'::uuid, 'law-const-rights',     'Fundamental Rights Case-Law Assessment',   60, 'Intermediate', 15),
    ('33333333-3333-4333-8333-333333333304'::uuid, 'bcom-tax-gst',         'GST Input Tax Credit Practical Check',     60, 'Intermediate', 15),
    ('33333333-3333-4333-8333-333333333305'::uuid, 'eng-dbms-indexing',    'SQL Joins & Query Indexing Challenge',     60, 'Intermediate', 15),
    ('33333333-3333-4333-8333-333333333306'::uuid, 'icse-comp-java-oop',   'Java OOP & Encapsulation Skill Check',     60, 'Beginner',     12)
)
INSERT INTO public.tests (id, category_id, title, pass_mark, difficulty, time_limit_min)
SELECT td.id, c.id, td.title, td.pass_mark, td.difficulty, td.time_limit_min
FROM test_defs td
JOIN public.categories c ON c.slug = td.topic_slug
ON CONFLICT (id) DO NOTHING;

-- 48 Original MCQs (8 per test)
WITH q_defs(id, test_id, text, options, correct_index) AS (
  VALUES
    -- Test 1: Dynamic Programming (8)
    ('44444444-4444-4444-8444-444444440101'::uuid, '33333333-3333-4333-8333-333333333301'::uuid,
     'Which two structural properties indicate that a problem can be solved efficiently with dynamic programming?',
     '["Greedy choice and sorting","Overlapping subproblems and optimal substructure","Divide-and-conquer and randomization","Backtracking and graph bipartiteness"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440102'::uuid, '33333333-3333-4333-8333-333333333301'::uuid,
     'What distinguishes bottom-up tabulation from top-down memoization?',
     '["Tabulation iteratively fills a table from base cases without recursion","Memoization never uses extra memory","Tabulation always runs in O(1) space","Memoization cannot handle 2D states"]'::jsonb, 0),
    ('44444444-4444-4444-8444-444444440103'::uuid, '33333333-3333-4333-8333-333333333301'::uuid,
     'For the 0/1 Knapsack problem with N items and capacity W, what is the standard DP time complexity?',
     '["O(N log W)","O(N + W)","O(N * W)","O(2^N)"]'::jsonb, 2),
    ('44444444-4444-4444-8444-444444440104'::uuid, '33333333-3333-4333-8333-333333333301'::uuid,
     'When optimizing 0/1 Knapsack to a single 1D array dp[0..W], in which direction must capacity w be iterated?',
     '["Left to right (0 to W)","Right to left (W down to weight[i])","From W/2 outward","Iteration order does not matter"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440105'::uuid, '33333333-3333-4333-8333-333333333301'::uuid,
     'In Longest Common Subsequence (LCS) of strings A and B, if A[i-1] equals B[j-1], what is dp[i][j]?',
     '["max(dp[i-1][j], dp[i][j-1])","dp[i-1][j-1] + 1","dp[i-1][j] + dp[i][j-1]","min(dp[i-1][j], dp[i][j-1]) + 1"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440106'::uuid, '33333333-3333-4333-8333-333333333301'::uuid,
     'Computing the Nth Fibonacci number with two rolling variables achieves which time and space complexity?',
     '["O(N) time and O(N) space","O(log N) time and O(N) space","O(N) time and O(1) space","O(N^2) time and O(1) space"]'::jsonb, 2),
    ('44444444-4444-4444-8444-444444440107'::uuid, '33333333-3333-4333-8333-333333333301'::uuid,
     'Why can a greedy coin-selection strategy fail for Coin Change on arbitrary coin denominations like {1, 3, 4} for target 6?',
     '["Greedy picks 4+1+1 (3 coins) instead of optimal 3+3 (2 coins)","Greedy loops infinitely on sorted coins","Greedy cannot represent amount 6","Coin Change lacks optimal substructure"]'::jsonb, 0),
    ('44444444-4444-4444-8444-444444440108'::uuid, '33333333-3333-4333-8333-333333333301'::uuid,
     'In a grid path DP where you may only move right or down, how many previous cells determine dp[r][c]?',
     '["1 cell","2 cells (top and left)","4 neighboring cells","All cells in row r"]'::jsonb, 1),

    -- Test 2: Quadratic Equations (8)
    ('44444444-4444-4444-8444-444444440201'::uuid, '33333333-3333-4333-8333-333333333302'::uuid,
     'For a quadratic equation ax^2 + bx + c = 0 (a ≠ 0), what does a discriminant D = b^2 - 4ac equal to zero signify?',
     '["Two distinct irrational roots","No real roots","Two real and equal roots","Exactly one zero root"]'::jsonb, 2),
    ('44444444-4444-4444-8444-444444440202'::uuid, '33333333-3333-4333-8333-333333333302'::uuid,
     'What is the sum of the roots of 2x^2 - 10x + 9 = 0?',
     '["-5","5","9/2","-9/2"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440203'::uuid, '33333333-3333-4333-8333-333333333302'::uuid,
     'What is the product of the roots of 3x^2 + 7x - 12 = 0?',
     '["-4","4","-7/3","12"]'::jsonb, 0),
    ('44444444-4444-4444-8444-444444440204'::uuid, '33333333-3333-4333-8333-333333333302'::uuid,
     'If one root of x^2 - kx + 16 = 0 is 4 and the roots are equal, what is the value of k?',
     '["4","8","12","16"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440205'::uuid, '33333333-3333-4333-8333-333333333302'::uuid,
     'Which of the following equations has no real roots?',
     '["x^2 - 5x + 6 = 0","x^2 + 4x + 4 = 0","x^2 + 2x + 5 = 0","2x^2 - 8 = 0"]'::jsonb, 2),
    ('44444444-4444-4444-8444-444444440206'::uuid, '33333333-3333-4333-8333-333333333302'::uuid,
     'Solve x^2 - 9x + 20 = 0 by factoring.',
     '["x = 4 or x = 5","x = -4 or x = -5","x = 2 or x = 10","x = 1 or x = 20"]'::jsonb, 0),
    ('44444444-4444-4444-8444-444444440207'::uuid, '33333333-3333-4333-8333-333333333302'::uuid,
     'When graphing y = ax^2 + bx + c, what happens if a < 0?',
     '["The parabola opens upward","The parabola opens downward","The graph becomes a straight line","The vertex must lie on the y-axis"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440208'::uuid, '33333333-3333-4333-8333-333333333302'::uuid,
     'What value must be added to both sides of x^2 + 6x = 7 to complete the square?',
     '["3","6","9","12"]'::jsonb, 2),

    -- Test 3: Fundamental Rights (8)
    ('44444444-4444-4444-8444-444444440301'::uuid, '33333333-3333-4333-8333-333333333303'::uuid,
     'Which Article of the Indian Constitution defines the term "State" for the purposes of Part III?',
     '["Article 12","Article 14","Article 19","Article 32"]'::jsonb, 0),
    ('44444444-4444-4444-8444-444444440302'::uuid, '33333333-3333-4333-8333-333333333303'::uuid,
     'Which Article guarantees equality before the law and equal protection of the laws to all persons within India?',
     '["Article 13","Article 14","Article 17","Article 21"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440303'::uuid, '33333333-3333-4333-8333-333333333303'::uuid,
     'In which landmark judgment did the Supreme Court recognize the Right to Privacy as intrinsic to Article 21?',
     '["A.K. Gopalan v. State of Madras","K.S. Puttaswamy v. Union of India","Shankari Prasad v. Union of India","Sajjan Singh v. State of Rajasthan"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440304'::uuid, '33333333-3333-4333-8333-333333333303'::uuid,
     'Which writ is issued by a court to secure the release of a person who has been unlawfully detained?',
     '["Mandamus","Certiorari","Habeas Corpus","Quo Warranto"]'::jsonb, 2),
    ('44444444-4444-4444-8444-444444440305'::uuid, '33333333-3333-4333-8333-333333333303'::uuid,
     'Article 32, empowering citizens to move the Supreme Court directly for enforcing Fundamental Rights, was called the "heart and soul" of the Constitution by whom?',
     '["Dr. B.R. Ambedkar","Jawaharlal Nehru","Sardar Patel","Dr. Rajendra Prasad"]'::jsonb, 0),
    ('44444444-4444-4444-8444-444444440306'::uuid, '33333333-3333-4333-8333-333333333303'::uuid,
     'Which decision expanded Article 21 by holding that "procedure established by law" must be fair, just, and reasonable?',
     '["Maneka Gandhi v. Union of India","Berubari Union Case","ADM Jabalpur Case","Champakam Dorairajan Case"]'::jsonb, 0),
    ('44444444-4444-4444-8444-444444440307'::uuid, '33333333-3333-4333-8333-333333333303'::uuid,
     'Under Article 19(1), the six fundamental freedoms (speech, assembly, association, movement, residence, profession) are available to:',
     '["All residents including foreign tourists","Only citizens of India","Only government employees","Only registered voters above 21"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440308'::uuid, '33333333-3333-4333-8333-333333333303'::uuid,
     'Which doctrine established in Kesavananda Bharati (1973) limits Parliament from altering core constitutional features?',
     '["Doctrine of Eclipse","Doctrine of Basic Structure","Doctrine of Severability","Doctrine of Pith and Substance"]'::jsonb, 1),

    -- Test 4: GST Input Tax Credit (8)
    ('44444444-4444-4444-8444-444444440401'::uuid, '33333333-3333-4333-8333-333333333304'::uuid,
     'Under GST set-off rules, which Input Tax Credit balance must be fully exhausted first before utilizing CGST or SGST credit?',
     '["CGST credit","SGST credit","IGST credit","Cess credit"]'::jsonb, 2),
    ('44444444-4444-4444-8444-444444440402'::uuid, '33333333-3333-4333-8333-333333333304'::uuid,
     'Can CGST Input Tax Credit be cross-utilized to pay SGST output tax liability?',
     '["Yes, without limit","Yes, up to 50%","No, cross-utilization between CGST and SGST is prohibited","Only for inter-state exports"]'::jsonb, 2),
    ('44444444-4444-4444-8444-444444440403'::uuid, '33333333-3333-4333-8333-333333333304'::uuid,
     'Which Section of the CGST Act lists "blocked credits" on which ITC is generally not allowed (such as personal motor vehicles or club memberships)?',
     '["Section 9","Section 16","Section 17(5)","Section 24"]'::jsonb, 2),
    ('44444444-4444-4444-8444-444444440404'::uuid, '33333333-3333-4333-8333-333333333304'::uuid,
     'Which of the following is a mandatory condition under Section 16(2) to claim Input Tax Credit?',
     '["Possession of a valid tax invoice and receipt of goods/services","Being registered under the Composition Scheme","Paying invoice in cash above ₹50,000","Exporting at least 20% of turnover"]'::jsonb, 0),
    ('44444444-4444-4444-8444-444444440405'::uuid, '33333333-3333-4333-8333-333333333304'::uuid,
     'If a recipient fails to pay the supplier value plus tax within 180 days from the invoice date, what happens to the ITC already availed?',
     '["Nothing changes","ITC must be reversed along with applicable interest","Supplier loses GST registration immediately","The tax converts into IGST"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440406'::uuid, '33333333-3333-4333-8333-333333333304'::uuid,
     'A registered business buys capital goods worth ₹1,00,000 + ₹18,000 GST and claims income-tax depreciation on ₹1,18,000. Can it also claim ₹18,000 ITC?',
     '["Yes, both depreciation and ITC are allowed","No, ITC is disallowed if depreciation is claimed on the tax component","Only 50% of ITC is allowed","Only if paid via IGST"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440407'::uuid, '33333333-3333-4333-8333-333333333304'::uuid,
     'Which auto-drafted monthly statement shows eligible and ineligible ITC reflected from suppliers'' GSTR-1 filings?',
     '["GSTR-2B","GSTR-4","GSTR-9C","E-Way Bill Part B"]'::jsonb, 0),
    ('44444444-4444-4444-8444-444444440408'::uuid, '33333333-3333-4333-8333-333333333304'::uuid,
     'Suppose IGST output is ₹12,000 and available credits are IGST ₹10,000 and CGST ₹5,000. After offsetting IGST, how much CGST credit covers the remaining IGST liability?',
     '["₹0","₹2,000","₹5,000","₹10,000"]'::jsonb, 1),

    -- Test 5: SQL Joins & Indexing (8)
    ('44444444-4444-4444-8444-444444440501'::uuid, '33333333-3333-4333-8333-333333333305'::uuid,
     'What does a LEFT JOIN between tables A and B return?',
     '["Only rows matching in both A and B","All rows from A, plus matched rows from B (NULLs when unmatched)","All rows from B, plus matched rows from A","The Cartesian product of A and B"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440502'::uuid, '33333333-3333-4333-8333-333333333305'::uuid,
     'Why are B+ Trees preferred over Hash indexes for SQL range queries like WHERE price BETWEEN 100 AND 500?',
     '["B+ Trees keep leaf keys in sorted order linked sequentially","Hash indexes cannot store integers","B+ Trees never require disk I/O","Hash indexes only support NULL checks"]'::jsonb, 0),
    ('44444444-4444-4444-8444-444444440503'::uuid, '33333333-3333-4333-8333-333333333305'::uuid,
     'Given a composite B-tree index on (status, created_at), which WHERE clause benefits most directly from the leftmost prefix rule?',
     '["WHERE created_at > NOW() - INTERVAL ''7 days''","WHERE status = ''approved'' AND created_at > NOW() - INTERVAL ''7 days''","WHERE LOWER(status) = ''approved''","WHERE title LIKE ''%SQL%''"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440504'::uuid, '33333333-3333-4333-8333-333333333305'::uuid,
     'What is a "covering index" (enabling an Index-Only Scan in PostgreSQL)?',
     '["An index that contains every column referenced by the query so heap fetches are avoided","An index created on every column of the table separately","A partial index with a WHERE clause","A foreign key constraint without an index"]'::jsonb, 0),
    ('44444444-4444-4444-8444-444444440505'::uuid, '33333333-3333-4333-8333-333333333305'::uuid,
     'What is the main trade-off of adding too many secondary indexes on a write-heavy table?',
     '["SELECT queries become inaccurate","INSERT, UPDATE, and DELETE become slower and storage grows","Foreign keys stop working","Transactions lose atomicity"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440506'::uuid, '33333333-3333-4333-8333-333333333305'::uuid,
     'In a LEFT JOIN query, why does placing a filter on the right table inside WHERE (e.g., WHERE b.active = true) behave differently from placing it in ON?',
     '["It silently turns the LEFT JOIN into an INNER JOIN by discarding NULL rows from B","It causes a syntax error","It duplicates rows from table A","It disables all indexes on table A"]'::jsonb, 0),
    ('44444444-4444-4444-8444-444444440507'::uuid, '33333333-3333-4333-8333-333333333305'::uuid,
     'Which PostgreSQL command displays both the planned query strategy and actual runtime execution timings?',
     '["SHOW PLAN","EXPLAIN ANALYZE","DESCRIBE QUERY","VACUUM FULL"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440508'::uuid, '33333333-3333-4333-8333-333333333305'::uuid,
     'Why might the query planner still choose a Sequential Scan even when an index exists on a column?',
     '["When the query fetches a large fraction of table rows or the table is very small","Indexes are ignored inside transactions","B-tree indexes only work with LIMIT 1","PostgreSQL never uses indexes on text columns"]'::jsonb, 0),

    -- Test 6: Java OOP Basics (8)
    ('44444444-4444-4444-8444-444444440601'::uuid, '33333333-3333-4333-8333-333333333306'::uuid,
     'How does encapsulation protect an object''s internal state in Java?',
     '["Making fields public so any class can modify them","Declaring fields private and exposing controlled getters/setters","Using only static methods without fields","Avoiding constructors altogether"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440602'::uuid, '33333333-3333-4333-8333-333333333306'::uuid,
     'Which statement is true about a Java constructor?',
     '["It must declare a void return type","It shares the exact class name and has no return type","It can only be called after object creation","A class can have at most one constructor"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440603'::uuid, '33333333-3333-4333-8333-333333333306'::uuid,
     'What is method overloading (compile-time polymorphism)?',
     '["Defining multiple methods with the same name but different parameter lists in the same class","Redefining a parent class method in a subclass with the same signature","Calling a private method from outside the package","Creating two classes with the same name"]'::jsonb, 0),
    ('44444444-4444-4444-8444-444444440604'::uuid, '33333333-3333-4333-8333-333333333306'::uuid,
     'What does the keyword "this" refer to inside an instance method or constructor?',
     '["The parent superclass","The current object instance being operated on","The static class loader","The first parameter passed to main()"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440605'::uuid, '33333333-3333-4333-8333-333333333306'::uuid,
     'Which access modifier makes a class member accessible within the same package and in subclasses in other packages?',
     '["private","default (package-private)","protected","final"]'::jsonb, 2),
    ('44444444-4444-4444-8444-444444440606'::uuid, '33333333-3333-4333-8333-333333333306'::uuid,
     'When a class defines a parameterized constructor explicitly, what happens to Java''s automatic default no-arg constructor?',
     '["Java still generates it automatically","Java no longer generates it unless you write one explicitly","It becomes private automatically","It causes a runtime NullPointerException"]'::jsonb, 1),
    ('44444444-4444-4444-8444-444444440607'::uuid, '33333333-3333-4333-8333-333333333306'::uuid,
     'How does a static field differ from an instance field in Java?',
     '["A static field is shared by all instances of the class; each object gets its own instance field","Static fields cannot be reassigned","Instance fields are initialized before the class loads","Static fields can only hold primitive types"]'::jsonb, 0),
    ('44444444-4444-4444-8444-444444440608'::uuid, '33333333-3333-4333-8333-333333333306'::uuid,
     'Which OOP principle allows a subclass reference stored in a superclass variable to execute the subclass''s overridden method at runtime?',
     '["Runtime polymorphism (dynamic dispatch)","Variable shadowing","Primitive widening","Package encapsulation"]'::jsonb, 0)
)
INSERT INTO public.questions (id, test_id, text, options, correct_index)
SELECT q.id, q.test_id, q.text, q.options, q.correct_index
FROM q_defs q
ON CONFLICT (id) DO NOTHING;

-- Demo credit transactions for realistic Admin analytics charts (idempotent via fixed UUIDs)
INSERT INTO public.credit_transactions (id, user_id, amount, type, status, ref_id, created_at)
VALUES
  ('55555555-5555-4555-8555-555555550001', '11111111-1111-4111-8111-111111111101', 50,  'test_reward',      'released', '33333333-3333-4333-8333-333333333301', NOW() - INTERVAL '25 days'),
  ('55555555-5555-4555-8555-555555550002', '11111111-1111-4111-8111-111111111102', 50,  'test_reward',      'released', '33333333-3333-4333-8333-333333333302', NOW() - INTERVAL '20 days'),
  ('55555555-5555-4555-8555-555555550003', '11111111-1111-4111-8111-111111111103', 50,  'test_reward',      'released', '33333333-3333-4333-8333-333333333303', NOW() - INTERVAL '18 days'),
  ('55555555-5555-4555-8555-555555550004', '11111111-1111-4111-8111-111111111101', 30,  'upload_reward',    'released', '22222222-2222-4222-8222-222222222201', NOW() - INTERVAL '14 days'),
  ('55555555-5555-4555-8555-555555550005', '11111111-1111-4111-8111-111111111103', 30,  'upload_reward',    'released', '22222222-2222-4222-8222-222222222205', NOW() - INTERVAL '10 days'),
  ('55555555-5555-4555-8555-555555550006', '11111111-1111-4111-8111-111111111102', 30,  'upload_reward',    'held',     '22222222-2222-4222-8222-222222222204', NOW() - INTERVAL '6 days'),
  ('55555555-5555-4555-8555-555555550007', '11111111-1111-4111-8111-111111111104', 50,  'purchase',         'released', NULL,                                   NOW() - INTERVAL '12 days'),
  ('55555555-5555-4555-8555-555555550008', '11111111-1111-4111-8111-111111111104', -10, 'unlock_spend',     'released', '22222222-2222-4222-8222-222222222201', NOW() - INTERVAL '11 days'),
  ('55555555-5555-4555-8555-555555550009', '11111111-1111-4111-8111-111111111101', 7,   'uploader_earning', 'released', '22222222-2222-4222-8222-222222222201', NOW() - INTERVAL '11 days'),
  ('55555555-5555-4555-8555-555555550010', '11111111-1111-4111-8111-111111111105', 150, 'purchase',         'released', NULL,                                   NOW() - INTERVAL '5 days'),
  ('55555555-5555-4555-8555-555555550011', '11111111-1111-4111-8111-111111111105', -10, 'unlock_spend',     'released', '22222222-2222-4222-8222-222222222205', NOW() - INTERVAL '4 days'),
  ('55555555-5555-4555-8555-555555550012', '11111111-1111-4111-8111-111111111103', 7,   'uploader_earning', 'released', '22222222-2222-4222-8222-222222222205', NOW() - INTERVAL '4 days')
ON CONFLICT (id) DO NOTHING;

-- Demo past test attempts so admin test pass-rate chart has data
INSERT INTO public.attempts (id, user_id, test_id, mcq_score, explanation_score, total, passed, status, started_at, submitted_at, admin_note, created_at)
VALUES
  ('66666666-6666-4666-8666-666666660001', '11111111-1111-4111-8111-111111111101', '33333333-3333-4333-8333-333333333301', 43.75, 44.00, 87.75, TRUE,  'passed', NOW() - INTERVAL '26 days', NOW() - INTERVAL '25 days', 'Clear DP transition walkthrough.', NOW() - INTERVAL '26 days'),
  ('66666666-6666-4666-8666-666666660002', '11111111-1111-4111-8111-111111111102', '33333333-3333-4333-8333-333333333302', 37.50, 40.00, 77.50, TRUE,  'passed', NOW() - INTERVAL '21 days', NOW() - INTERVAL '20 days', 'Well paced discriminant examples.', NOW() - INTERVAL '21 days'),
  ('66666666-6666-4666-8666-666666660003', '11111111-1111-4111-8111-111111111103', '33333333-3333-4333-8333-333333333303', 50.00, 45.00, 95.00, TRUE,  'passed', NOW() - INTERVAL '19 days', NOW() - INTERVAL '18 days', 'Strong landmark citations.', NOW() - INTERVAL '19 days'),
  ('66666666-6666-4666-8666-666666660004', '11111111-1111-4111-8111-111111111106', '33333333-3333-4333-8333-333333333305', 25.00, 28.00, 53.00, FALSE, 'failed', NOW() - INTERVAL '8 days',  NOW() - INTERVAL '7 days',  'Review composite index prefix order.', NOW() - INTERVAL '8 days')
ON CONFLICT (id) DO NOTHING;
