-- ============================================================================
-- SkillExchange v2 — Stage 8: Progress Report + Shareable Read-Only Links
-- Migration: 014_progress_report.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.report_share_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE CHECK (char_length(token) >= 24),
  period TEXT NOT NULL DEFAULT '30d' CHECK (period IN ('30d', '90d', 'all')),
  name_mode TEXT NOT NULL DEFAULT 'first_name'
    CHECK (name_mode IN ('full', 'first_name', 'hidden')),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_report_share_tokens_user ON public.report_share_tokens(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_report_share_tokens_token ON public.report_share_tokens(token);

ALTER TABLE public.report_share_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Report share tokens read own or admin" ON public.report_share_tokens;
CREATE POLICY "Report share tokens read own or admin"
  ON public.report_share_tokens FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

-- Internal report builder (revoked from client roles)
CREATE OR REPLACE FUNCTION public.build_progress_report_json(
  p_user_id UUID,
  p_period TEXT DEFAULT '30d',
  p_name_mode TEXT DEFAULT 'full'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_since TIMESTAMPTZ;
  v_prof RECORD;
  v_display_name TEXT;
  v_stats RECORD;
  v_wallet_bal INTEGER := 0;
  v_lessons_unlocked INTEGER := 0;
  v_lessons_watched INTEGER := 0;
  v_watch_minutes INTEGER := 0;
  v_ratings_given INTEGER := 0;
  v_credits_earned INTEGER := 0;
  v_credits_spent INTEGER := 0;
  v_sessions_attended INTEGER := 0;
  v_doubts_asked INTEGER := 0;
  v_doubts_answered INTEGER := 0;
  v_badges_count INTEGER := 0;
  v_certs_count INTEGER := 0;
  v_topics JSONB := '[]'::jsonb;
  v_attempts JSONB := '[]'::jsonb;
  v_cat_perf JSONB := '[]'::jsonb;
  v_strengths JSONB := '[]'::jsonb;
  v_weaknesses JSONB := '[]'::jsonb;
  v_contrib JSONB := NULL;
  v_up_total INTEGER := 0;
  v_up_approved INTEGER := 0;
  v_up_pending INTEGER := 0;
  v_up_avg NUMERIC := 0;
  v_up_ratings INTEGER := 0;
  v_up_earnings INTEGER := 0;
  v_sessions_taught INTEGER := 0;
BEGIN
  v_since := CASE p_period
    WHEN '30d' THEN NOW() - INTERVAL '30 days'
    WHEN '90d' THEN NOW() - INTERVAL '90 days'
    ELSE '1970-01-01'::TIMESTAMPTZ
  END;

  SELECT full_name, role, education_level, language_pref, created_at
  INTO v_prof
  FROM public.profiles
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_display_name := CASE p_name_mode
    WHEN 'hidden' THEN 'SkillExchange Learner'
    WHEN 'first_name' THEN COALESCE(NULLIF(split_part(trim(COALESCE(v_prof.full_name, '')), ' ', 1), ''), 'Learner')
    ELSE COALESCE(NULLIF(trim(COALESCE(v_prof.full_name, '')), ''), 'Learner')
  END;

  SELECT COALESCE(balance, 0) INTO v_wallet_bal FROM public.credit_wallets WHERE user_id = p_user_id;
  SELECT xp, level, current_streak, longest_streak INTO v_stats FROM public.user_stats WHERE user_id = p_user_id;

  SELECT COUNT(*)::INTEGER INTO v_lessons_unlocked
  FROM public.video_access WHERE user_id = p_user_id AND created_at >= v_since;

  SELECT COUNT(DISTINCT video_id)::INTEGER, COALESCE(SUM(watched_seconds) / 60, 0)::INTEGER
  INTO v_lessons_watched, v_watch_minutes
  FROM public.video_views WHERE viewer_id = p_user_id AND created_at >= v_since;

  SELECT COUNT(*)::INTEGER INTO v_ratings_given
  FROM public.video_ratings WHERE user_id = p_user_id AND created_at >= v_since;

  SELECT
    COALESCE(SUM(amount) FILTER (WHERE amount > 0 AND status = 'released'), 0)::INTEGER,
    COALESCE(SUM(ABS(amount)) FILTER (WHERE amount < 0 AND status = 'released'), 0)::INTEGER
  INTO v_credits_earned, v_credits_spent
  FROM public.credit_transactions
  WHERE user_id = p_user_id AND created_at >= v_since;

  SELECT COUNT(*)::INTEGER INTO v_sessions_attended
  FROM public.session_bookings
  WHERE learner_id = p_user_id AND status IN ('booked', 'completed') AND created_at >= v_since;

  SELECT COUNT(*)::INTEGER INTO v_doubts_asked
  FROM public.doubts WHERE asker_id = p_user_id AND created_at >= v_since;

  SELECT COUNT(*)::INTEGER INTO v_doubts_answered
  FROM public.doubt_answers WHERE author_id = p_user_id AND created_at >= v_since;

  SELECT COUNT(*)::INTEGER INTO v_badges_count
  FROM public.user_badges WHERE user_id = p_user_id;

  SELECT COUNT(*)::INTEGER INTO v_certs_count
  FROM public.certificates WHERE user_id = p_user_id AND NOT revoked;

  -- Selected topics + unlocked count per topic
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'name', c.name,
    'subject_code', c.subject_code,
    'unlocked_lessons', (
      SELECT COUNT(*)::INTEGER
      FROM public.video_access va
      JOIN public.videos v ON v.id = va.video_id
      JOIN public.categories vc ON vc.id = v.category_id
      WHERE va.user_id = p_user_id
        AND (vc.id = c.id OR c.id = ANY(vc.ancestors))
    )
  )), '[]'::jsonb) INTO v_topics
  FROM public.user_topics ut
  JOIN public.categories c ON c.id = ut.category_id
  WHERE ut.user_id = p_user_id;

  -- Test attempts in period
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'test_title', t.title,
    'category_name', COALESCE(c.name, 'General'),
    'mcq_score', a.mcq_score,
    'explanation_score', a.explanation_score,
    'total', a.total,
    'passed', a.passed,
    'status', a.status,
    'created_at', a.created_at
  ) ORDER BY a.created_at DESC), '[]'::jsonb) INTO v_attempts
  FROM public.attempts a
  JOIN public.tests t ON t.id = a.test_id
  LEFT JOIN public.categories c ON c.id = t.category_id
  WHERE a.user_id = p_user_id AND a.created_at >= v_since;

  -- Category performance (strengths >= 70 vs weak topics < 70)
  WITH perf AS (
    SELECT
      COALESCE(c.name, t.title) AS topic_name,
      ROUND(AVG(a.total)::NUMERIC, 1) AS avg_score,
      COUNT(*)::INTEGER AS attempt_count
    FROM public.attempts a
    JOIN public.tests t ON t.id = a.test_id
    LEFT JOIN public.categories c ON c.id = t.category_id
    WHERE a.user_id = p_user_id AND a.created_at >= v_since
    GROUP BY COALESCE(c.name, t.title)
  )
  SELECT
    COALESCE(jsonb_agg(jsonb_build_object('topic', topic_name, 'avg_score', avg_score, 'attempts', attempt_count) ORDER BY avg_score DESC), '[]'::jsonb),
    COALESCE(jsonb_agg(jsonb_build_object('topic', topic_name, 'avg_score', avg_score, 'attempts', attempt_count) ORDER BY avg_score DESC) FILTER (WHERE avg_score >= 70), '[]'::jsonb),
    COALESCE(jsonb_agg(jsonb_build_object('topic', topic_name, 'avg_score', avg_score, 'attempts', attempt_count) ORDER BY avg_score ASC) FILTER (WHERE avg_score < 70), '[]'::jsonb)
  INTO v_cat_perf, v_strengths, v_weaknesses
  FROM perf;

  -- Contributor section (only if contributor/admin)
  IF v_prof.role IN ('contributor', 'admin') THEN
    SELECT
      COUNT(*)::INTEGER,
      COUNT(*) FILTER (WHERE status = 'approved')::INTEGER,
      COUNT(*) FILTER (WHERE status = 'pending')::INTEGER
    INTO v_up_total, v_up_approved, v_up_pending
    FROM public.videos
    WHERE uploader_id = p_user_id AND kind = 'lesson' AND created_at >= v_since;

    SELECT COALESCE(ROUND(AVG(vs.avg_rating)::NUMERIC, 2), 0), COALESCE(SUM(vs.rating_count), 0)::INTEGER
    INTO v_up_avg, v_up_ratings
    FROM public.videos v
    JOIN public.video_stats vs ON vs.video_id = v.id
    WHERE v.uploader_id = p_user_id AND v.kind = 'lesson' AND v.status = 'approved';

    SELECT COALESCE(SUM(amount), 0)::INTEGER INTO v_up_earnings
    FROM public.credit_transactions
    WHERE user_id = p_user_id
      AND status = 'released'
      AND amount > 0
      AND type IN ('upload_reward', 'uploader_earning', 'bounty_payout', 'session_payout', 'chat_payout')
      AND created_at >= v_since;

    SELECT COUNT(*)::INTEGER INTO v_sessions_taught
    FROM public.session_bookings sb
    JOIN public.session_slots s ON s.id = sb.slot_id
    WHERE s.contributor_id = p_user_id AND sb.status = 'completed' AND sb.created_at >= v_since;

    v_contrib := jsonb_build_object(
      'uploads_total', v_up_total,
      'uploads_approved', v_up_approved,
      'uploads_pending', v_up_pending,
      'avg_rating', v_up_avg,
      'total_ratings', v_up_ratings,
      'earnings_credits', v_up_earnings,
      'sessions_taught', v_sessions_taught
    );
  END IF;

  RETURN jsonb_build_object(
    'period', p_period,
    'generated_at', NOW(),
    'profile', jsonb_build_object(
      'display_name', v_display_name,
      'role', v_prof.role,
      'education_level', v_prof.education_level,
      'language_pref', v_prof.language_pref,
      'member_since', v_prof.created_at
    ),
    'learner', jsonb_build_object(
      'topics', v_topics,
      'lessons_unlocked', v_lessons_unlocked,
      'lessons_watched', v_lessons_watched,
      'watch_minutes', v_watch_minutes,
      'ratings_given', v_ratings_given,
      'credits_earned', v_credits_earned,
      'credits_spent', v_credits_spent,
      'current_balance', v_wallet_bal,
      'sessions_attended', v_sessions_attended,
      'doubts_asked', v_doubts_asked,
      'doubts_answered', v_doubts_answered,
      'test_attempts', v_attempts,
      'category_performance', v_cat_perf,
      'strengths', v_strengths,
      'weak_topics', v_weaknesses,
      'gamification', jsonb_build_object(
        'xp', COALESCE(v_stats.xp, 0),
        'level', COALESCE(v_stats.level, 1),
        'current_streak', COALESCE(v_stats.current_streak, 0),
        'longest_streak', COALESCE(v_stats.longest_streak, 0),
        'badges_count', v_badges_count,
        'certificates_count', v_certs_count
      )
    ),
    'contributor', v_contrib
  );
END;
$$;
REVOKE ALL ON FUNCTION public.build_progress_report_json(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- Authenticated own report RPC
CREATE OR REPLACE FUNCTION public.get_my_progress_report(p_period TEXT DEFAULT '30d')
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_period NOT IN ('30d', '90d', 'all') THEN
    RAISE EXCEPTION 'Invalid period.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN public.build_progress_report_json(auth.uid(), p_period, 'full');
END;
$$;

-- Create shareable token link
CREATE OR REPLACE FUNCTION public.create_report_share_link(
  p_period TEXT DEFAULT '30d',
  p_expiry_days INTEGER DEFAULT 7,
  p_name_mode TEXT DEFAULT 'first_name'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_days INTEGER := CASE WHEN p_expiry_days = 30 THEN 30 ELSE 7 END;
  v_token TEXT;
  v_row RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_period NOT IN ('30d', '90d', 'all') THEN
    RAISE EXCEPTION 'Invalid period.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_name_mode NOT IN ('full', 'first_name', 'hidden') THEN
    RAISE EXCEPTION 'Invalid privacy mode.' USING ERRCODE = 'check_violation';
  END IF;

  v_token := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');

  INSERT INTO public.report_share_tokens (user_id, token, period, name_mode, expires_at)
  VALUES (v_uid, v_token, p_period, p_name_mode, NOW() + make_interval(days => v_days))
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'token', v_row.token,
    'period', v_row.period,
    'name_mode', v_row.name_mode,
    'expires_at', v_row.expires_at
  );
END;
$$;

-- Revoke own share link
CREATE OR REPLACE FUNCTION public.revoke_report_share_link(p_token_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.report_share_tokens
  SET revoked = TRUE
  WHERE id = p_token_id AND (user_id = auth.uid() OR public.is_admin());

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Share link not found.' USING ERRCODE = 'no_data_found';
  END IF;

  RETURN jsonb_build_object('id', p_token_id, 'revoked', TRUE);
END;
$$;

-- Public anon-safe shared report fetcher (returns ONLY sanitized report fields)
CREATE OR REPLACE FUNCTION public.get_shared_progress_report(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tok RECORD;
  v_report JSONB;
BEGIN
  IF p_token IS NULL OR char_length(trim(p_token)) < 24 THEN
    RETURN jsonb_build_object('valid', FALSE, 'reason', 'not_found');
  END IF;

  SELECT * INTO v_tok
  FROM public.report_share_tokens
  WHERE token = trim(p_token);

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', FALSE, 'reason', 'not_found');
  END IF;

  IF v_tok.revoked THEN
    RETURN jsonb_build_object('valid', FALSE, 'reason', 'revoked');
  END IF;

  IF v_tok.expires_at <= NOW() THEN
    RETURN jsonb_build_object('valid', FALSE, 'reason', 'expired');
  END IF;

  v_report := public.build_progress_report_json(v_tok.user_id, v_tok.period, v_tok.name_mode);

  RETURN jsonb_build_object(
    'valid', TRUE,
    'period', v_tok.period,
    'name_mode', v_tok.name_mode,
    'expires_at', v_tok.expires_at,
    'report', v_report
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_progress_report(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_report_share_link(TEXT, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_report_share_link(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_shared_progress_report(TEXT) TO anon, authenticated;
