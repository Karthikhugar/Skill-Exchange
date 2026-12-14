-- ============================================================================
-- SkillExchange — Migration 005: Verifiable Certificates + Contributor Analytics
-- ============================================================================

-- ============================================================================
-- 1. VERIFIABLE CERTIFICATES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attempt_id UUID NOT NULL UNIQUE REFERENCES public.attempts(id) ON DELETE CASCADE,
  test_id UUID NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE CHECK (code ~ '^[A-HJ-KM-NP-Z2-9]{10}$'),
  score NUMERIC(5,2) NOT NULL CHECK (score >= 0 AND score <= 100),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  revoked_reason TEXT,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_certificates_user_issued
  ON public.certificates(user_id, issued_at DESC);

CREATE INDEX IF NOT EXISTS idx_certificates_revoked_issued
  ON public.certificates(revoked, issued_at DESC);

ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "certificates_select_own_or_admin" ON public.certificates;
CREATE POLICY "certificates_select_own_or_admin"
  ON public.certificates FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- No INSERT/UPDATE/DELETE policies for clients: all mutations go through SECURITY DEFINER RPCs.

-- Unambiguous 32-char alphabet (excludes 0, O, 1, I, L)
CREATE OR REPLACE FUNCTION public.generate_certificate_code()
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_alphabet CONSTANT TEXT := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_len CONSTANT INTEGER := length(v_alphabet);
  v_bytes BYTEA;
  v_code TEXT;
  v_idx INTEGER;
  v_attempt INTEGER := 0;
BEGIN
  LOOP
    v_attempt := v_attempt + 1;
    IF v_attempt > 50 THEN
      RAISE EXCEPTION 'Failed to generate unique certificate code';
    END IF;

    v_bytes := decode(replace(gen_random_uuid()::TEXT, '-', ''), 'hex');
    v_code := '';
    FOR v_idx IN 0..9 LOOP
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, v_idx) % v_len) + 1, 1);
    END LOOP;

    IF NOT EXISTS (SELECT 1 FROM public.certificates WHERE code = v_code) THEN
      RETURN v_code;
    END IF;
  END LOOP;
END;
$$;

-- Issue certificate for caller's own PASSED attempt (idempotent per attempt)
CREATE OR REPLACE FUNCTION public.issue_certificate(p_attempt_id UUID)
RETURNS public.certificates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_attempt RECORD;
  v_cert public.certificates;
  v_code TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id, user_id, test_id, total, passed, status
  INTO v_attempt
  FROM public.attempts
  WHERE id = p_attempt_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assessment attempt not found';
  END IF;

  IF v_attempt.user_id <> v_uid THEN
    RAISE EXCEPTION 'You can only issue a certificate for your own attempt';
  END IF;

  IF NOT (v_attempt.passed = TRUE AND v_attempt.status = 'passed') THEN
    RAISE EXCEPTION 'Certificates are only issued for passed attempts';
  END IF;

  SELECT * INTO v_cert
  FROM public.certificates
  WHERE attempt_id = p_attempt_id;

  IF FOUND THEN
    RETURN v_cert;
  END IF;

  v_code := public.generate_certificate_code();

  INSERT INTO public.certificates (user_id, attempt_id, test_id, code, score)
  VALUES (v_uid, p_attempt_id, v_attempt.test_id, v_code, ROUND(COALESCE(v_attempt.total, 0), 2))
  ON CONFLICT (attempt_id) DO NOTHING
  RETURNING * INTO v_cert;

  IF v_cert.id IS NULL THEN
    SELECT * INTO v_cert
    FROM public.certificates
    WHERE attempt_id = p_attempt_id;
  END IF;

  RETURN v_cert;
END;
$$;

-- Public verification RPC (anon + authenticated allowed)
-- Returns strictly public fields: status, code, recipient_name, skill_title, score, issued_at
CREATE OR REPLACE FUNCTION public.verify_certificate(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := UPPER(BTRIM(COALESCE(p_code, '')));
  v_row RECORD;
BEGIN
  IF v_clean = '' OR v_clean !~ '^[A-HJ-KM-NP-Z2-9]{10}$' THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT
    c.code,
    c.score,
    c.issued_at,
    c.revoked,
    COALESCE(NULLIF(BTRIM(p.full_name), ''), 'SkillExchange Learner') AS recipient_name,
    t.title AS skill_title
  INTO v_row
  FROM public.certificates c
  JOIN public.profiles p ON p.id = c.user_id
  JOIN public.tests t ON t.id = c.test_id
  WHERE c.code = v_clean;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  RETURN jsonb_build_object(
    'status', CASE WHEN v_row.revoked THEN 'revoked' ELSE 'valid' END,
    'code', v_row.code,
    'recipient_name', v_row.recipient_name,
    'skill_title', v_row.skill_title,
    'score', ROUND(v_row.score, 1),
    'issued_at', v_row.issued_at
  );
END;
$$;

-- Admin-only certificate revocation
CREATE OR REPLACE FUNCTION public.revoke_certificate(p_code TEXT, p_reason TEXT)
RETURNS public.certificates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := UPPER(BTRIM(COALESCE(p_code, '')));
  v_reason TEXT := BTRIM(COALESCE(p_reason, ''));
  v_cert public.certificates;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  IF v_reason = '' THEN
    RAISE EXCEPTION 'A revocation reason is required';
  END IF;

  UPDATE public.certificates
  SET
    revoked = TRUE,
    revoked_reason = v_reason,
    revoked_at = NOW(),
    revoked_by = auth.uid()
  WHERE code = v_clean
  RETURNING * INTO v_cert;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Certificate not found';
  END IF;

  RETURN v_cert;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_certificate_code() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.issue_certificate(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.issue_certificate(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.verify_certificate(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_certificate(TEXT) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_certificate(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_certificate(TEXT, TEXT) TO authenticated;

-- ============================================================================
-- 2. CONTRIBUTOR STUDIO ANALYTICS (video_views + contributor_analytics)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.video_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id UUID NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  viewer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  watched_seconds INTEGER NOT NULL DEFAULT 0 CHECK (watched_seconds >= 0),
  session_id TEXT NOT NULL CHECK (char_length(session_id) BETWEEN 8 AND 128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (video_id, viewer_id, session_id)
);

CREATE INDEX IF NOT EXISTS idx_video_views_video_created
  ON public.video_views(video_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_video_views_viewer_created
  ON public.video_views(viewer_id, created_at DESC);

ALTER TABLE public.video_views ENABLE ROW LEVEL SECURITY;

-- Contributors can read views ONLY for their own videos; admins can read all.
DROP POLICY IF EXISTS "video_views_select_owner_or_admin" ON public.video_views;
CREATE POLICY "video_views_select_owner_or_admin"
  ON public.video_views FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.videos v
      WHERE v.id = video_views.video_id
        AND v.uploader_id = auth.uid()
    )
  );

-- No direct INSERT/UPDATE/DELETE policies for clients: writes go through record_video_view().

CREATE OR REPLACE FUNCTION public.record_video_view(
  p_video_id UUID,
  p_session_id TEXT,
  p_watched_seconds INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_video RECORD;
  v_clean_session TEXT := BTRIM(COALESCE(p_session_id, ''));
  v_capped INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF char_length(v_clean_session) < 8 OR char_length(v_clean_session) > 128 THEN
    RAISE EXCEPTION 'Invalid playback session identifier';
  END IF;

  SELECT id, uploader_id, status, kind, duration_sec
  INTO v_video
  FROM public.videos
  WHERE id = p_video_id;

  IF NOT FOUND OR v_video.kind <> 'lesson' OR v_video.status <> 'approved' THEN
    RETURN jsonb_build_object('recorded', FALSE, 'reason', 'unavailable');
  END IF;

  -- Never count the uploader's own views
  IF v_video.uploader_id = v_uid THEN
    RETURN jsonb_build_object('recorded', FALSE, 'reason', 'self_view_ignored');
  END IF;

  -- Require valid video_access (or admin)
  IF NOT public.is_admin() AND NOT EXISTS (
    SELECT 1 FROM public.video_access va
    WHERE va.video_id = p_video_id AND va.user_id = v_uid
  ) THEN
    RETURN jsonb_build_object('recorded', FALSE, 'reason', 'no_access');
  END IF;

  v_capped := LEAST(
    GREATEST(COALESCE(p_watched_seconds, 0), 0),
    GREATEST(COALESCE(v_video.duration_sec, 0) * 3, 7200)
  );

  INSERT INTO public.video_views (video_id, viewer_id, session_id, watched_seconds, created_at, updated_at)
  VALUES (p_video_id, v_uid, v_clean_session, v_capped, NOW(), NOW())
  ON CONFLICT (video_id, viewer_id, session_id)
  DO UPDATE SET
    watched_seconds = GREATEST(public.video_views.watched_seconds, EXCLUDED.watched_seconds),
    updated_at = NOW();

  RETURN jsonb_build_object('recorded', TRUE, 'watched_seconds', v_capped);
END;
$$;

-- Contributor Studio aggregate analytics RPC
CREATE OR REPLACE FUNCTION public.contributor_analytics(
  p_user_id UUID DEFAULT auth.uid(),
  p_days INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_target UUID := COALESCE(p_user_id, auth.uid());
  v_days INTEGER := LEAST(GREATEST(COALESCE(p_days, 30), 7), 365);
  v_summary JSONB;
  v_views_by_day JSONB;
  v_rating_dist JSONB;
  v_earnings_by_week JSONB;
  v_videos JSONB;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF v_target <> v_caller AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not authorized to view another user''s analytics';
  END IF;

  -- Summary KPIs
  WITH my_videos AS (
    SELECT id, status
    FROM public.videos
    WHERE uploader_id = v_target
      AND kind = 'lesson'
  ),
  my_views AS (
    SELECT vv.video_id, vv.watched_seconds, vv.created_at
    FROM public.video_views vv
    JOIN my_videos mv ON mv.id = vv.video_id
    WHERE vv.viewer_id <> v_target
  ),
  my_ratings AS (
    SELECT r.rating
    FROM public.video_ratings r
    JOIN my_videos mv ON mv.id = r.video_id
    WHERE NOT EXISTS (
      SELECT 1 FROM public.fraud_flags ff
      WHERE ff.user_id = r.user_id AND ff.status = 'actioned'
    )
  ),
  my_credits AS (
    SELECT
      COALESCE(SUM(amount) FILTER (WHERE status = 'released'), 0)::INTEGER AS earned,
      COALESCE(SUM(amount) FILTER (WHERE status = 'held'), 0)::INTEGER AS held
    FROM public.credit_transactions
    WHERE user_id = v_target
      AND type IN ('uploader_earning', 'upload_reward')
  )
  SELECT jsonb_build_object(
    'total_views', (SELECT COUNT(*)::INTEGER FROM my_views),
    'period_views', (SELECT COUNT(*)::INTEGER FROM my_views WHERE created_at >= NOW() - make_interval(days => v_days)),
    'total_watch_seconds', (SELECT COALESCE(SUM(watched_seconds), 0)::INTEGER FROM my_views),
    'period_watch_seconds', (SELECT COALESCE(SUM(watched_seconds), 0)::INTEGER FROM my_views WHERE created_at >= NOW() - make_interval(days => v_days)),
    'avg_rating', (SELECT COALESCE(ROUND(AVG(rating)::NUMERIC, 2), 0) FROM my_ratings),
    'total_ratings', (SELECT COUNT(*)::INTEGER FROM my_ratings),
    'credits_earned', (SELECT earned FROM my_credits),
    'credits_held', (SELECT held FROM my_credits),
    'total_videos', (SELECT COUNT(*)::INTEGER FROM my_videos),
    'approved_videos', (SELECT COUNT(*)::INTEGER FROM my_videos WHERE status = 'approved')
  )
  INTO v_summary;

  -- Views per day (full date series)
  WITH days AS (
    SELECT generate_series(
      (CURRENT_DATE - (v_days - 1))::DATE,
      CURRENT_DATE,
      INTERVAL '1 day'
    )::DATE AS day
  ),
  agg AS (
    SELECT
      vv.created_at::DATE AS day,
      COUNT(*)::INTEGER AS views,
      COALESCE(SUM(vv.watched_seconds), 0)::INTEGER AS watch_seconds
    FROM public.video_views vv
    JOIN public.videos v ON v.id = vv.video_id
    WHERE v.uploader_id = v_target
      AND v.kind = 'lesson'
      AND vv.viewer_id <> v_target
      AND vv.created_at >= (CURRENT_DATE - (v_days - 1))
    GROUP BY 1
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'date', to_char(d.day, 'YYYY-MM-DD'),
        'views', COALESCE(a.views, 0),
        'watch_seconds', COALESCE(a.watch_seconds, 0)
      )
      ORDER BY d.day
    ),
    '[]'::jsonb
  )
  INTO v_views_by_day
  FROM days d
  LEFT JOIN agg a ON a.day = d.day;

  -- Rating distribution (1..5 stars, excluding actioned fraud raters)
  WITH stars AS (
    SELECT generate_series(1, 5) AS star
  ),
  agg AS (
    SELECT r.rating AS star, COUNT(*)::INTEGER AS cnt
    FROM public.video_ratings r
    JOIN public.videos v ON v.id = r.video_id
    WHERE v.uploader_id = v_target
      AND v.kind = 'lesson'
      AND NOT EXISTS (
        SELECT 1 FROM public.fraud_flags ff
        WHERE ff.user_id = r.user_id AND ff.status = 'actioned'
      )
    GROUP BY r.rating
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object('star', s.star, 'count', COALESCE(a.cnt, 0))
      ORDER BY s.star
    ),
    '[]'::jsonb
  )
  INTO v_rating_dist
  FROM stars s
  LEFT JOIN agg a ON a.star = s.star;

  -- Earnings per week (last 8 weeks)
  WITH weeks AS (
    SELECT generate_series(
      date_trunc('week', CURRENT_DATE) - INTERVAL '7 weeks',
      date_trunc('week', CURRENT_DATE),
      INTERVAL '1 week'
    )::DATE AS week_start
  ),
  agg AS (
    SELECT
      date_trunc('week', ct.created_at)::DATE AS week_start,
      COALESCE(SUM(ct.amount), 0)::INTEGER AS credits
    FROM public.credit_transactions ct
    WHERE ct.user_id = v_target
      AND ct.type IN ('uploader_earning', 'upload_reward')
      AND ct.status = 'released'
      AND ct.created_at >= date_trunc('week', CURRENT_DATE) - INTERVAL '7 weeks'
    GROUP BY 1
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'week', to_char(w.week_start, 'Mon DD'),
        'credits', COALESCE(a.credits, 0)
      )
      ORDER BY w.week_start
    ),
    '[]'::jsonb
  )
  INTO v_earnings_by_week
  FROM weeks w
  LEFT JOIN agg a ON a.week_start = w.week_start;

  -- Per-video breakdown with 14-day sparkline & rating breakdown for drill-down
  WITH my_videos AS (
    SELECT
      v.id,
      v.title,
      v.status,
      v.language,
      v.duration_sec,
      v.created_at,
      COALESCE(vs.avg_rating, 0) AS avg_rating,
      COALESCE(vs.rating_count, 0) AS rating_count,
      COALESCE(vs.credibility_score, 0) AS credibility_score
    FROM public.videos v
    LEFT JOIN public.video_stats vs ON vs.video_id = v.id
    WHERE v.uploader_id = v_target
      AND v.kind = 'lesson'
  ),
  view_agg AS (
    SELECT
      vv.video_id,
      COUNT(*)::INTEGER AS views,
      COUNT(*) FILTER (WHERE vv.created_at >= NOW() - make_interval(days => v_days))::INTEGER AS period_views,
      COALESCE(SUM(vv.watched_seconds), 0)::INTEGER AS watch_seconds,
      COALESCE(ROUND(AVG(vv.watched_seconds))::INTEGER, 0) AS avg_watch_seconds
    FROM public.video_views vv
    JOIN my_videos mv ON mv.id = vv.video_id
    WHERE vv.viewer_id <> v_target
    GROUP BY vv.video_id
  ),
  credit_agg AS (
    SELECT
      ct.ref_id AS video_id,
      COALESCE(SUM(ct.amount) FILTER (WHERE ct.status = 'released'), 0)::INTEGER AS credits_earned,
      COALESCE(SUM(ct.amount) FILTER (WHERE ct.status = 'held'), 0)::INTEGER AS credits_held
    FROM public.credit_transactions ct
    WHERE ct.user_id = v_target
      AND ct.type IN ('uploader_earning', 'upload_reward')
      AND ct.ref_id IS NOT NULL
    GROUP BY ct.ref_id
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', mv.id,
        'title', mv.title,
        'status', mv.status,
        'language', mv.language,
        'duration_sec', mv.duration_sec,
        'created_at', mv.created_at,
        'views', COALESCE(va.views, 0),
        'period_views', COALESCE(va.period_views, 0),
        'watch_seconds', COALESCE(va.watch_seconds, 0),
        'avg_watch_seconds', COALESCE(va.avg_watch_seconds, 0),
        'avg_rating', mv.avg_rating,
        'rating_count', mv.rating_count,
        'credibility_score', mv.credibility_score,
        'credits_earned', COALESCE(ca.credits_earned, 0),
        'credits_held', COALESCE(ca.credits_held, 0),
        'daily_views', (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'date', to_char(d.day, 'Mon DD'),
                'views', COALESCE(dv.cnt, 0)
              )
              ORDER BY d.day
            ),
            '[]'::jsonb
          )
          FROM generate_series((CURRENT_DATE - 13)::DATE, CURRENT_DATE, INTERVAL '1 day') AS d(day)
          LEFT JOIN (
            SELECT created_at::DATE AS day, COUNT(*)::INTEGER AS cnt
            FROM public.video_views
            WHERE video_id = mv.id
              AND viewer_id <> v_target
              AND created_at >= CURRENT_DATE - 13
            GROUP BY 1
          ) dv ON dv.day = d.day::DATE
        ),
        'rating_breakdown', (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object('star', s.star, 'count', COALESCE(rb.cnt, 0))
              ORDER BY s.star
            ),
            '[]'::jsonb
          )
          FROM generate_series(1, 5) AS s(star)
          LEFT JOIN (
            SELECT r.rating AS star, COUNT(*)::INTEGER AS cnt
            FROM public.video_ratings r
            WHERE r.video_id = mv.id
              AND NOT EXISTS (
                SELECT 1 FROM public.fraud_flags ff
                WHERE ff.user_id = r.user_id AND ff.status = 'actioned'
              )
            GROUP BY r.rating
          ) rb ON rb.star = s.star
        )
      )
      ORDER BY COALESCE(va.views, 0) DESC, mv.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_videos
  FROM my_videos mv
  LEFT JOIN view_agg va ON va.video_id = mv.id
  LEFT JOIN credit_agg ca ON ca.video_id = mv.id;

  RETURN jsonb_build_object(
    'days', v_days,
    'summary', v_summary,
    'views_by_day', v_views_by_day,
    'rating_distribution', v_rating_dist,
    'earnings_by_week', v_earnings_by_week,
    'videos', v_videos
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_video_view(UUID, TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_video_view(UUID, TEXT, INTEGER) TO authenticated;
REVOKE ALL ON FUNCTION public.contributor_analytics(UUID, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.contributor_analytics(UUID, INTEGER) TO authenticated;
