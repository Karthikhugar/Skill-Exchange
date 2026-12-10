-- ============================================================================
-- SkillExchange — Migration 003: AI Learning Assistant, Usage Rate Limit & Recommendations
-- ============================================================================

-- ============================================================================
-- 1. TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.chat_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New conversation',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.chat_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  video_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.assistant_usage (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  window_start TIMESTAMPTZ NOT NULL,
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (user_id, window_start)
);

-- Indexes for fast lookup & pagination
CREATE INDEX IF NOT EXISTS idx_chat_conversations_user_created
  ON public.chat_conversations(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_messages_conv_created
  ON public.chat_messages(conversation_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_assistant_usage_user_window
  ON public.assistant_usage(user_id, window_start DESC);

-- ============================================================================
-- 2. ROW LEVEL SECURITY (Strict Own-Rows-Only)
-- ============================================================================

ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chat_conversations_own_all" ON public.chat_conversations;
CREATE POLICY "chat_conversations_own_all" ON public.chat_conversations
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "chat_messages_own_all" ON public.chat_messages;
CREATE POLICY "chat_messages_own_all" ON public.chat_messages
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.chat_conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.chat_conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  );

-- assistant_usage: read-own only; mutations go strictly through rate-limit RPC
DROP POLICY IF EXISTS "assistant_usage_select_own" ON public.assistant_usage;
CREATE POLICY "assistant_usage_select_own" ON public.assistant_usage
  FOR SELECT
  USING (auth.uid() = user_id);

-- ============================================================================
-- 3. RATE LIMIT RPC (Max 20 messages / hour per user)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.check_and_increment_assistant_usage(
  p_max_per_hour INTEGER DEFAULT 20
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_window TIMESTAMPTZ := date_trunc('hour', NOW());
  v_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  INSERT INTO public.assistant_usage (user_id, window_start, count)
  VALUES (v_uid, v_window, 0)
  ON CONFLICT (user_id, window_start) DO NOTHING;

  SELECT count INTO v_count
  FROM public.assistant_usage
  WHERE user_id = v_uid AND window_start = v_window
  FOR UPDATE;

  IF v_count >= p_max_per_hour THEN
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'used', v_count,
      'limit', p_max_per_hour,
      'remaining', 0,
      'reset_at', v_window + INTERVAL '1 hour'
    );
  END IF;

  UPDATE public.assistant_usage
  SET count = count + 1
  WHERE user_id = v_uid AND window_start = v_window
  RETURNING count INTO v_count;

  RETURN jsonb_build_object(
    'allowed', TRUE,
    'used', v_count,
    'limit', p_max_per_hour,
    'remaining', GREATEST(0, p_max_per_hour - v_count),
    'reset_at', v_window + INTERVAL '1 hour'
  );
END;
$$;

-- ============================================================================
-- 4. RULE-BASED VIDEO RECOMMENDATIONS RPC: recommend_videos(user_id, n)
-- Scores approved lessons by:
--   +50 exact topic match in user_topics (+25 subject match, +15 root/level match)
--   +20 language match with profiles.language_pref
--   +0..35 credibility_score weighted + avg_rating bonus
-- Excludes already unlocked (video_access) and user's own uploads.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.recommend_videos(
  p_user_id UUID DEFAULT NULL,
  p_n INTEGER DEFAULT 6
)
RETURNS TABLE (
  video_id UUID,
  title TEXT,
  description TEXT,
  language TEXT,
  thumbnail_url TEXT,
  duration_sec INTEGER,
  category_id UUID,
  category_name TEXT,
  subject_name TEXT,
  root_name TEXT,
  uploader_name TEXT,
  avg_rating NUMERIC,
  rating_count INTEGER,
  credibility_score INTEGER,
  score NUMERIC,
  reason TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := COALESCE(p_user_id, auth.uid());
  v_lang TEXT;
  v_edu TEXT;
  v_limit INTEGER := GREATEST(1, LEAST(COALESCE(p_n, 6), 20));
BEGIN
  IF auth.uid() IS NOT NULL AND v_uid <> auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not authorized to query recommendations for another user.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT p.language_pref, p.education_level
  INTO v_lang, v_edu
  FROM public.profiles p
  WHERE p.id = v_uid;

  RETURN QUERY
  WITH user_topic_ctx AS (
    SELECT
      ut.category_id AS topic_id,
      c.parent_id AS subject_id,
      s.parent_id AS root_id
    FROM public.user_topics ut
    JOIN public.categories c ON c.id = ut.category_id
    LEFT JOIN public.categories s ON s.id = c.parent_id
    WHERE ut.user_id = v_uid
  ),
  scored AS (
    SELECT
      v.id AS video_id,
      v.title,
      v.description,
      v.language,
      v.thumbnail_url,
      v.duration_sec,
      v.category_id,
      cat.name AS category_name,
      subj.name AS subject_name,
      root.name AS root_name,
      COALESCE(up.full_name, 'Verified Contributor') AS uploader_name,
      COALESCE(vs.avg_rating, 0)::NUMERIC AS avg_rating,
      COALESCE(vs.rating_count, 0)::INTEGER AS rating_count,
      COALESCE(vs.credibility_score, 0)::INTEGER AS credibility_score,
      EXISTS (SELECT 1 FROM user_topic_ctx utc WHERE utc.topic_id = v.category_id) AS exact_topic_match,
      EXISTS (SELECT 1 FROM user_topic_ctx utc WHERE utc.subject_id = cat.parent_id) AS subject_match,
      (
        EXISTS (SELECT 1 FROM user_topic_ctx utc WHERE utc.root_id = subj.parent_id)
        OR (v_edu IS NOT NULL AND root.name = v_edu)
      ) AS track_match,
      (v_lang IS NOT NULL AND v.language = v_lang) AS lang_match
    FROM public.videos v
    JOIN public.categories cat ON cat.id = v.category_id
    LEFT JOIN public.categories subj ON subj.id = cat.parent_id
    LEFT JOIN public.categories root ON root.id = subj.parent_id
    LEFT JOIN public.video_stats vs ON vs.video_id = v.id
    LEFT JOIN public.uploader_profiles up ON up.id = v.uploader_id
    WHERE v.status = 'approved'
      AND v.kind = 'lesson'
      AND v.uploader_id <> v_uid
      AND NOT EXISTS (
        SELECT 1 FROM public.video_access va
        WHERE va.user_id = v_uid AND va.video_id = v.id
      )
  )
  SELECT
    s.video_id,
    s.title,
    s.description,
    s.language,
    s.thumbnail_url,
    s.duration_sec,
    s.category_id,
    s.category_name,
    s.subject_name,
    s.root_name,
    s.uploader_name,
    s.avg_rating,
    s.rating_count,
    s.credibility_score,
    ROUND(
      (CASE
        WHEN s.exact_topic_match THEN 50
        WHEN s.subject_match THEN 25
        WHEN s.track_match THEN 15
        ELSE 0
      END)
      + (CASE WHEN s.lang_match THEN 20 ELSE 0 END)
      + (s.credibility_score * 0.35)
      + (s.avg_rating * 3.0),
      2
    ) AS score,
    array_to_string(
      ARRAY_REMOVE(ARRAY[
        CASE
          WHEN s.exact_topic_match THEN 'Matches your topic'
          WHEN s.subject_match THEN 'Related subject'
          WHEN s.track_match THEN 'Fits your track'
          ELSE 'Top rated'
        END,
        s.language,
        CASE
          WHEN s.rating_count > 0 THEN to_char(s.avg_rating, 'FM9.0') || '★'
          ELSE 'New'
        END
      ], NULL),
      ' · '
    ) AS reason
  FROM scored s
  ORDER BY score DESC, s.credibility_score DESC, s.avg_rating DESC, s.title ASC
  LIMIT v_limit;
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_and_increment_assistant_usage(INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.recommend_videos(UUID, INTEGER) TO authenticated;
