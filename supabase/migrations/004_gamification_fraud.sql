-- ============================================================================
-- SkillExchange — Migration 004: Gamification (XP, Streaks, Badges, Leaderboards)
--                                + Fraud Detection & Credit Freezing
-- ============================================================================

-- Add 'frozen' status to credit_tx_status enum (committed before usage)
ALTER TYPE public.credit_tx_status ADD VALUE IF NOT EXISTS 'frozen';

-- ============================================================================
-- 1. GAMIFICATION TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.xp_rules (
  key TEXT PRIMARY KEY,
  xp INTEGER NOT NULL CHECK (xp >= 0),
  description TEXT NOT NULL DEFAULT ''
);

INSERT INTO public.xp_rules (key, xp, description)
VALUES
  ('watch_unlock',    5,   'Unlock and start watching a lesson'),
  ('rate_video',      2,   'Submit a lesson rating'),
  ('pass_test',       100, 'Pass a topic skill assessment'),
  ('upload_approved', 50,  'Have an uploaded lesson approved'),
  ('daily_active',    5,   'Daily learning check-in')
ON CONFLICT (key) DO UPDATE SET
  xp = EXCLUDED.xp,
  description = EXCLUDED.description;

CREATE TABLE IF NOT EXISTS public.xp_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL REFERENCES public.xp_rules(key) ON UPDATE CASCADE,
  xp INTEGER NOT NULL CHECK (xp >= 0),
  ref_id UUID,
  day_key DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_xp_events_ref
  ON public.xp_events(user_id, type, ref_id)
  WHERE ref_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_xp_events_daily
  ON public.xp_events(user_id, type, day_key)
  WHERE day_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_xp_events_user_created
  ON public.xp_events(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_xp_events_created_user
  ON public.xp_events(created_at DESC, user_id);

CREATE TABLE IF NOT EXISTS public.user_stats (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
  current_streak INTEGER NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  longest_streak INTEGER NOT NULL DEFAULT 0 CHECK (longest_streak >= 0),
  last_active_date DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_stats_xp
  ON public.user_stats(xp DESC, level DESC);

CREATE TABLE IF NOT EXISTS public.badges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'award',
  criteria_text TEXT NOT NULL,
  target_value INTEGER NOT NULL DEFAULT 1 CHECK (target_value >= 1),
  sort_order SMALLINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.user_badges (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  badge_id UUID NOT NULL REFERENCES public.badges(id) ON DELETE CASCADE,
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, badge_id)
);

CREATE INDEX IF NOT EXISTS idx_user_badges_user
  ON public.user_badges(user_id, awarded_at DESC);

-- Seed 10 Badges (idempotent on code)
INSERT INTO public.badges (code, name, description, icon, criteria_text, target_value, sort_order)
VALUES
  ('first_lesson',  'First Lesson',   'Unlocked your very first lesson in the library.',           'play-circle',  'Unlock 1 lesson',                       1,   1),
  ('quick_learner', 'Quick Learner',  'Explored five different lessons across the library.',       'book-open',    'Unlock 5 lessons',                      5,   2),
  ('scholar',       'Scholar',        'Proved topic mastery by passing a skill assessment.',       'graduation',   'Pass 1 skill test',                     1,   3),
  ('contributor',   'Contributor',    'Earned verified Contributor status to publish lessons.',    'upload',       'Become a Contributor',                  1,   4),
  ('top_rated',     'Top Rated',      'Published a lesson rated 4.5+ across at least 5 learners.', 'medal',        '1 lesson with avg >= 4.5 & >= 5 ratings', 1, 5),
  ('critic',        'Critic',         'Helped peers choose great lessons with 10 honest ratings.', 'thumbs-up',    'Give 10 lesson ratings',                10,  6),
  ('streak_7',      '7-Day Streak',   'Kept your learning momentum active for 7 days straight.',   'flame',        'Reach a 7-day activity streak',         7,   7),
  ('streak_30',     '30-Day Streak',  'Built a rock-solid habit with a 30-day learning streak.',   'calendar',     'Reach a 30-day activity streak',        30,  8),
  ('credit_earner', 'Credit Earner',  'Earned 100 or more released credits on SkillExchange.',     'coins',        'Earn 100 total credits',                100, 9),
  ('mentor',        'Mentor',         'Shared knowledge with 3 approved lessons in the library.',  'users',        'Have 3 approved lessons',               3,   10)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  criteria_text = EXCLUDED.criteria_text,
  target_value = EXCLUDED.target_value,
  sort_order = EXCLUDED.sort_order;

-- ============================================================================
-- 2. FRAUD DETECTION TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.fraud_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL CHECK (type IN ('suspicious_rating_pair', 'rapid_rater', 'concentrated_rater')),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'dismissed', 'actioned')),
  fingerprint TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_fraud_flags_status_created
  ON public.fraud_flags(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_fraud_flags_user_status
  ON public.fraud_flags(user_id, status);

-- ============================================================================
-- 3. LEVEL FUNCTION & UPDATED VIDEO_STATS (Excludes Actioned Fraud Raters)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.calc_level(p_xp INTEGER)
RETURNS INTEGER
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT FLOOR(SQRT(GREATEST(0, COALESCE(p_xp, 0))::NUMERIC / 50.0))::INTEGER + 1;
$$;

-- Exclude ratings from users who have an 'actioned' fraud flag from video_stats
CREATE OR REPLACE VIEW public.video_stats AS
WITH valid_ratings AS (
  SELECT r.id, r.video_id, r.user_id, r.rating, r.created_at
  FROM public.video_ratings r
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.fraud_flags ff
    WHERE ff.user_id = r.user_id
      AND ff.status = 'actioned'
  )
),
agg AS (
  SELECT
    v.id AS video_id,
    COUNT(r.id)::INTEGER AS rating_count,
    COALESCE(
      SUM(
        CASE
          WHEN r.created_at >= NOW() - INTERVAL '90 days' THEN r.rating * 2.0
          ELSE r.rating * 1.0
        END
      ),
      0
    ) AS weighted_sum,
    COALESCE(
      SUM(
        CASE
          WHEN r.created_at >= NOW() - INTERVAL '90 days' THEN 2.0
          ELSE 1.0
        END
      ),
      0
    ) AS total_weight
  FROM public.videos v
  LEFT JOIN valid_ratings r ON r.video_id = v.id
  GROUP BY v.id
)
SELECT
  video_id,
  CASE
    WHEN total_weight = 0 THEN 0::NUMERIC(3,2)
    ELSE ROUND((weighted_sum / total_weight)::NUMERIC, 2)
  END AS avg_rating,
  rating_count,
  CASE
    WHEN rating_count < 3 THEN 0
    ELSE LEAST(
      100,
      GREATEST(
        0,
        ROUND(
          (((weighted_sum / NULLIF(total_weight, 0)) / 5.0) * 85.0)
          + LEAST(15.0, rating_count * 1.5)
        )::INTEGER
      )
    )
  END AS credibility_score
FROM agg;

GRANT SELECT ON public.video_stats TO authenticated, anon;

-- ============================================================================
-- 4. GAMIFICATION FUNCTIONS & TRIGGERS
-- ============================================================================

-- Ensure handle_new_user also initializes user_stats
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, role, onboarded)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'learner',
    FALSE
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.credit_wallets (user_id, balance)
  VALUES (NEW.id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_stats (user_id, xp, level, current_streak, longest_streak)
  VALUES (NEW.id, 0, 1, 0, 0)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- Backfill user_stats for existing profiles
INSERT INTO public.user_stats (user_id, xp, level, current_streak, longest_streak)
SELECT id, 0, 1, 0, 0 FROM public.profiles
ON CONFLICT (user_id) DO NOTHING;

-- Check and award any newly earned badges for a user
CREATE OR REPLACE FUNCTION public.check_badges(p_user_id UUID)
RETURNS TEXT[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_unlocked_lessons INTEGER;
  v_passed_tests INTEGER;
  v_role public.user_role;
  v_top_rated_count INTEGER;
  v_ratings_given INTEGER;
  v_longest_streak INTEGER;
  v_credits_earned INTEGER;
  v_approved_uploads INTEGER;
  v_awarded TEXT[] := ARRAY[]::TEXT[];
  v_rec RECORD;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN v_awarded;
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_unlocked_lessons
  FROM public.video_access WHERE user_id = p_user_id;

  SELECT COUNT(*)::INTEGER INTO v_passed_tests
  FROM public.attempts WHERE user_id = p_user_id AND (passed = TRUE OR status = 'passed');

  SELECT role INTO v_role FROM public.profiles WHERE id = p_user_id;

  SELECT COUNT(*)::INTEGER INTO v_top_rated_count
  FROM public.videos v
  JOIN public.video_stats vs ON vs.video_id = v.id
  WHERE v.uploader_id = p_user_id
    AND v.status = 'approved'
    AND v.kind = 'lesson'
    AND vs.rating_count >= 5
    AND vs.avg_rating >= 4.5;

  SELECT COUNT(*)::INTEGER INTO v_ratings_given
  FROM public.video_ratings WHERE user_id = p_user_id;

  SELECT GREATEST(COALESCE(longest_streak, 0), COALESCE(current_streak, 0))
  INTO v_longest_streak
  FROM public.user_stats WHERE user_id = p_user_id;

  SELECT COALESCE(SUM(amount), 0)::INTEGER INTO v_credits_earned
  FROM public.credit_transactions
  WHERE user_id = p_user_id
    AND status = 'released'
    AND amount > 0;

  SELECT COUNT(*)::INTEGER INTO v_approved_uploads
  FROM public.videos
  WHERE uploader_id = p_user_id
    AND status = 'approved'
    AND kind = 'lesson';

  FOR v_rec IN
    SELECT b.id, b.code, b.name
    FROM public.badges b
    WHERE NOT EXISTS (
      SELECT 1 FROM public.user_badges ub
      WHERE ub.user_id = p_user_id AND ub.badge_id = b.id
    )
    AND (
      (b.code = 'first_lesson'  AND v_unlocked_lessons >= 1) OR
      (b.code = 'quick_learner' AND v_unlocked_lessons >= 5) OR
      (b.code = 'scholar'       AND v_passed_tests >= 1) OR
      (b.code = 'contributor'   AND v_role IN ('contributor', 'admin')) OR
      (b.code = 'top_rated'     AND v_top_rated_count >= 1) OR
      (b.code = 'critic'        AND v_ratings_given >= 10) OR
      (b.code = 'streak_7'      AND COALESCE(v_longest_streak, 0) >= 7) OR
      (b.code = 'streak_30'     AND COALESCE(v_longest_streak, 0) >= 30) OR
      (b.code = 'credit_earner' AND v_credits_earned >= 100) OR
      (b.code = 'mentor'        AND v_approved_uploads >= 3)
    )
  LOOP
    INSERT INTO public.user_badges (user_id, badge_id)
    VALUES (p_user_id, v_rec.id)
    ON CONFLICT (user_id, badge_id) DO NOTHING;
    v_awarded := array_append(v_awarded, v_rec.name);
  END LOOP;

  RETURN v_awarded;
END;
$$;

-- Award XP idempotently, recalculate user_stats, and check badges
CREATE OR REPLACE FUNCTION public.award_xp(
  p_user_id UUID,
  p_type TEXT,
  p_ref_id UUID DEFAULT NULL,
  p_day_key DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_xp INTEGER;
  v_inserted_id UUID;
  v_total_xp INTEGER;
  v_level INTEGER;
  v_new_badges TEXT[];
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('awarded', FALSE, 'xp', 0);
  END IF;

  SELECT xp INTO v_xp FROM public.xp_rules WHERE key = p_type;
  IF v_xp IS NULL THEN
    RETURN jsonb_build_object('awarded', FALSE, 'xp', 0);
  END IF;

  INSERT INTO public.xp_events (user_id, type, xp, ref_id, day_key)
  VALUES (p_user_id, p_type, v_xp, p_ref_id, p_day_key)
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_inserted_id;

  INSERT INTO public.user_stats (user_id, xp, level)
  VALUES (p_user_id, 0, 1)
  ON CONFLICT (user_id) DO NOTHING;

  IF v_inserted_id IS NOT NULL THEN
    SELECT COALESCE(SUM(xp), 0)::INTEGER INTO v_total_xp
    FROM public.xp_events WHERE user_id = p_user_id;

    v_level := public.calc_level(v_total_xp);

    UPDATE public.user_stats
    SET xp = v_total_xp,
        level = v_level,
        updated_at = NOW()
    WHERE user_id = p_user_id;

    v_new_badges := public.check_badges(p_user_id);

    RETURN jsonb_build_object(
      'awarded', TRUE,
      'xp_gained', v_xp,
      'total_xp', v_total_xp,
      'level', v_level,
      'new_badges', to_jsonb(COALESCE(v_new_badges, ARRAY[]::TEXT[]))
    );
  END IF;

  SELECT xp, level INTO v_total_xp, v_level
  FROM public.user_stats WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'awarded', FALSE,
    'xp_gained', 0,
    'total_xp', COALESCE(v_total_xp, 0),
    'level', COALESCE(v_level, 1),
    'new_badges', '[]'::jsonb
  );
END;
$$;

-- Daily check-in: idempotent per day, updates streak + awards daily_active XP
CREATE OR REPLACE FUNCTION public.touch_activity(
  p_activity_date DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_day DATE := COALESCE(p_activity_date, CURRENT_DATE);
  v_stats public.user_stats%ROWTYPE;
  v_new_streak INTEGER;
  v_new_longest INTEGER;
  v_xp_res JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Non-admins always use server CURRENT_DATE to prevent client date spoofing
  IF NOT public.is_admin() THEN
    v_day := CURRENT_DATE;
  END IF;

  INSERT INTO public.user_stats (user_id, xp, level, current_streak, longest_streak)
  VALUES (v_uid, 0, 1, 0, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_stats
  FROM public.user_stats
  WHERE user_id = v_uid
  FOR UPDATE;

  IF v_stats.last_active_date = v_day THEN
    RETURN jsonb_build_object(
      'awarded', FALSE,
      'xp_gained', 0,
      'total_xp', v_stats.xp,
      'level', v_stats.level,
      'current_streak', v_stats.current_streak,
      'longest_streak', v_stats.longest_streak,
      'new_badges', '[]'::jsonb
    );
  END IF;

  IF v_stats.last_active_date = v_day - 1 THEN
    v_new_streak := v_stats.current_streak + 1;
  ELSE
    v_new_streak := 1;
  END IF;

  v_new_longest := GREATEST(v_stats.longest_streak, v_new_streak);

  UPDATE public.user_stats
  SET current_streak = v_new_streak,
      longest_streak = v_new_longest,
      last_active_date = v_day,
      updated_at = NOW()
  WHERE user_id = v_uid;

  v_xp_res := public.award_xp(v_uid, 'daily_active', NULL, v_day);

  RETURN v_xp_res || jsonb_build_object(
    'current_streak', v_new_streak,
    'longest_streak', v_new_longest
  );
END;
$$;

-- Progress helper for /achievements and Dashboard next-badge card
CREATE OR REPLACE FUNCTION public.get_my_badge_progress()
RETURNS TABLE (
  badge_id UUID,
  code TEXT,
  name TEXT,
  description TEXT,
  icon TEXT,
  criteria_text TEXT,
  target_value INTEGER,
  current_value INTEGER,
  unlocked BOOLEAN,
  awarded_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_unlocked_lessons INTEGER;
  v_passed_tests INTEGER;
  v_is_contributor INTEGER;
  v_top_rated_count INTEGER;
  v_ratings_given INTEGER;
  v_best_streak INTEGER;
  v_credits_earned INTEGER;
  v_approved_uploads INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_unlocked_lessons FROM public.video_access WHERE user_id = v_uid;
  SELECT COUNT(*)::INTEGER INTO v_passed_tests FROM public.attempts WHERE user_id = v_uid AND (passed = TRUE OR status = 'passed');
  SELECT CASE WHEN role IN ('contributor','admin') THEN 1 ELSE 0 END INTO v_is_contributor FROM public.profiles WHERE id = v_uid;
  SELECT COUNT(*)::INTEGER INTO v_top_rated_count
    FROM public.videos v JOIN public.video_stats vs ON vs.video_id = v.id
    WHERE v.uploader_id = v_uid AND v.status = 'approved' AND v.kind = 'lesson' AND vs.rating_count >= 5 AND vs.avg_rating >= 4.5;
  SELECT COUNT(*)::INTEGER INTO v_ratings_given FROM public.video_ratings WHERE user_id = v_uid;
  SELECT GREATEST(COALESCE(longest_streak, 0), COALESCE(current_streak, 0)) INTO v_best_streak FROM public.user_stats WHERE user_id = v_uid;
  SELECT COALESCE(SUM(amount), 0)::INTEGER INTO v_credits_earned FROM public.credit_transactions WHERE user_id = v_uid AND status = 'released' AND amount > 0;
  SELECT COUNT(*)::INTEGER INTO v_approved_uploads FROM public.videos WHERE uploader_id = v_uid AND status = 'approved' AND kind = 'lesson';

  RETURN QUERY
  SELECT
    b.id AS badge_id,
    b.code,
    b.name,
    b.description,
    b.icon,
    b.criteria_text,
    b.target_value,
    LEAST(
      b.target_value,
      CASE b.code
        WHEN 'first_lesson'  THEN v_unlocked_lessons
        WHEN 'quick_learner' THEN v_unlocked_lessons
        WHEN 'scholar'       THEN v_passed_tests
        WHEN 'contributor'   THEN COALESCE(v_is_contributor, 0)
        WHEN 'top_rated'     THEN v_top_rated_count
        WHEN 'critic'        THEN v_ratings_given
        WHEN 'streak_7'      THEN COALESCE(v_best_streak, 0)
        WHEN 'streak_30'     THEN COALESCE(v_best_streak, 0)
        WHEN 'credit_earner' THEN v_credits_earned
        WHEN 'mentor'        THEN v_approved_uploads
        ELSE 0
      END
    )::INTEGER AS current_value,
    (ub.badge_id IS NOT NULL) AS unlocked,
    ub.awarded_at
  FROM public.badges b
  LEFT JOIN public.user_badges ub ON ub.badge_id = b.id AND ub.user_id = v_uid
  ORDER BY b.sort_order ASC;
END;
$$;

-- Trigger wrappers for automatic XP + badge checks
CREATE OR REPLACE FUNCTION public.trg_xp_on_video_access()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.award_xp(NEW.user_id, 'watch_unlock', NEW.video_id);
  PERFORM public.check_badges(NEW.user_id);
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_xp_video_access ON public.video_access;
CREATE TRIGGER trg_xp_video_access
  AFTER INSERT ON public.video_access
  FOR EACH ROW EXECUTE FUNCTION public.trg_xp_on_video_access();

CREATE OR REPLACE FUNCTION public.trg_xp_on_video_rating()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uploader UUID;
BEGIN
  PERFORM public.award_xp(NEW.user_id, 'rate_video', NEW.video_id);
  SELECT uploader_id INTO v_uploader FROM public.videos WHERE id = NEW.video_id;
  IF v_uploader IS NOT NULL THEN
    PERFORM public.check_badges(v_uploader);
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_xp_video_rating ON public.video_ratings;
CREATE TRIGGER trg_xp_video_rating
  AFTER INSERT OR UPDATE ON public.video_ratings
  FOR EACH ROW EXECUTE FUNCTION public.trg_xp_on_video_rating();

CREATE OR REPLACE FUNCTION public.trg_xp_on_attempt_pass()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (NEW.passed = TRUE OR NEW.status = 'passed') THEN
    PERFORM public.award_xp(NEW.user_id, 'pass_test', NEW.test_id);
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_xp_attempt_pass ON public.attempts;
CREATE TRIGGER trg_xp_attempt_pass
  AFTER INSERT OR UPDATE OF passed, status ON public.attempts
  FOR EACH ROW EXECUTE FUNCTION public.trg_xp_on_attempt_pass();

CREATE OR REPLACE FUNCTION public.trg_xp_on_video_approved()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'approved' AND NEW.kind = 'lesson' THEN
    PERFORM public.award_xp(NEW.uploader_id, 'upload_approved', NEW.id);
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_xp_video_approved ON public.videos;
CREATE TRIGGER trg_xp_video_approved
  AFTER INSERT OR UPDATE OF status ON public.videos
  FOR EACH ROW EXECUTE FUNCTION public.trg_xp_on_video_approved();

CREATE OR REPLACE FUNCTION public.trg_badges_on_credit_release()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'released' AND NEW.amount > 0 THEN
    PERFORM public.check_badges(NEW.user_id);
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_badges_credit_release ON public.credit_transactions;
CREATE TRIGGER trg_badges_credit_release
  AFTER INSERT OR UPDATE OF status ON public.credit_transactions
  FOR EACH ROW EXECUTE FUNCTION public.trg_badges_on_credit_release();

CREATE OR REPLACE FUNCTION public.trg_badges_on_role_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.role IN ('contributor', 'admin') THEN
    PERFORM public.check_badges(NEW.id);
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_badges_role_change ON public.profiles;
CREATE TRIGGER trg_badges_role_change
  AFTER UPDATE OF role ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.trg_badges_on_role_change();

-- ============================================================================
-- 5. FRAUD TRIGGERS, VIEWS & ADMIN FUNCTIONS
-- ============================================================================

-- Block self-rating
CREATE OR REPLACE FUNCTION public.block_self_rating()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.videos
    WHERE id = NEW.video_id AND uploader_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'You cannot rate your own video.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_block_self_rating ON public.video_ratings;
CREATE TRIGGER trg_block_self_rating
  BEFORE INSERT OR UPDATE ON public.video_ratings
  FOR EACH ROW EXECUTE FUNCTION public.block_self_rating();

-- Block self-unlock
CREATE OR REPLACE FUNCTION public.block_self_unlock()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.videos
    WHERE id = NEW.video_id AND uploader_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'You cannot unlock your own video.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_block_self_unlock ON public.video_access;
CREATE TRIGGER trg_block_self_unlock
  BEFORE INSERT ON public.video_access
  FOR EACH ROW EXECUTE FUNCTION public.block_self_unlock();

-- Fraud View 1: Mutual 5-star rating rings (>= 3 combined mutual 5-star ratings)
CREATE OR REPLACE VIEW public.suspicious_rating_pairs AS
WITH directed_fives AS (
  SELECT
    r.user_id AS rater_id,
    v.uploader_id AS target_id,
    COUNT(*)::INTEGER AS five_count
  FROM public.video_ratings r
  JOIN public.videos v ON v.id = r.video_id
  WHERE r.rating = 5
    AND r.user_id <> v.uploader_id
  GROUP BY r.user_id, v.uploader_id
)
SELECT
  a.rater_id AS user_a,
  a.target_id AS user_b,
  a.five_count AS a_to_b_fives,
  b.five_count AS b_to_a_fives,
  (a.five_count + b.five_count)::INTEGER AS mutual_total
FROM directed_fives a
JOIN directed_fives b
  ON a.rater_id = b.target_id
 AND a.target_id = b.rater_id
WHERE a.rater_id < a.target_id
  AND (a.five_count + b.five_count) >= 3;

-- Fraud View 2: Rapid raters (> 10 ratings in any 10-minute window)
CREATE OR REPLACE VIEW public.rapid_raters AS
SELECT
  r1.user_id,
  MAX(win.cnt)::INTEGER AS max_ratings_in_10m,
  MIN(r1.created_at) AS first_burst_at,
  MAX(r1.created_at) AS last_burst_at
FROM public.video_ratings r1
CROSS JOIN LATERAL (
  SELECT COUNT(*) AS cnt
  FROM public.video_ratings r2
  WHERE r2.user_id = r1.user_id
    AND r2.created_at BETWEEN r1.created_at AND r1.created_at + INTERVAL '10 minutes'
) win
WHERE win.cnt > 10
GROUP BY r1.user_id;

-- Fraud View 3: Concentrated raters (contributor's ratings >= 5 where top 2 raters >= 75%)
CREATE OR REPLACE VIEW public.concentrated_raters AS
WITH uploader_rater_counts AS (
  SELECT
    v.uploader_id,
    r.user_id AS rater_id,
    COUNT(*)::INTEGER AS rater_cnt,
    ROW_NUMBER() OVER (PARTITION BY v.uploader_id ORDER BY COUNT(*) DESC, r.user_id) AS rn
  FROM public.video_ratings r
  JOIN public.videos v ON v.id = r.video_id
  WHERE v.kind = 'lesson'
  GROUP BY v.uploader_id, r.user_id
),
totals AS (
  SELECT
    uploader_id,
    SUM(rater_cnt)::INTEGER AS total_ratings,
    COUNT(*)::INTEGER AS distinct_raters,
    SUM(rater_cnt) FILTER (WHERE rn <= 2)::INTEGER AS top2_ratings
  FROM uploader_rater_counts
  GROUP BY uploader_id
)
SELECT
  uploader_id,
  total_ratings,
  distinct_raters,
  top2_ratings,
  ROUND((top2_ratings::NUMERIC / NULLIF(total_ratings, 0)) * 100.0, 1) AS top2_pct
FROM totals
WHERE total_ratings >= 5
  AND (top2_ratings::NUMERIC / NULLIF(total_ratings, 0)) >= 0.75;

-- Admin-only scan_fraud(): inserts flags idempotently via fingerprint
CREATE OR REPLACE FUNCTION public.scan_fraud()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inserted INTEGER := 0;
  v_row_count INTEGER;
  v_open_total INTEGER;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 1) Mutual 5-star rating pairs (flag both users with deterministic fingerprints)
  INSERT INTO public.fraud_flags (type, user_id, details, fingerprint)
  SELECT
    'suspicious_rating_pair',
    srp.user_a,
    jsonb_build_object(
      'partner_id', srp.user_b,
      'a_to_b_fives', srp.a_to_b_fives,
      'b_to_a_fives', srp.b_to_a_fives,
      'mutual_total', srp.mutual_total
    ),
    'pair:' || srp.user_a::TEXT || ':' || srp.user_b::TEXT || ':a'
  FROM public.suspicious_rating_pairs srp
  ON CONFLICT (fingerprint) DO NOTHING;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_inserted := v_inserted + v_row_count;

  INSERT INTO public.fraud_flags (type, user_id, details, fingerprint)
  SELECT
    'suspicious_rating_pair',
    srp.user_b,
    jsonb_build_object(
      'partner_id', srp.user_a,
      'a_to_b_fives', srp.b_to_a_fives,
      'b_to_a_fives', srp.a_to_b_fives,
      'mutual_total', srp.mutual_total
    ),
    'pair:' || srp.user_a::TEXT || ':' || srp.user_b::TEXT || ':b'
  FROM public.suspicious_rating_pairs srp
  ON CONFLICT (fingerprint) DO NOTHING;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_inserted := v_inserted + v_row_count;

  -- 2) Rapid raters
  INSERT INTO public.fraud_flags (type, user_id, details, fingerprint)
  SELECT
    'rapid_rater',
    rr.user_id,
    jsonb_build_object(
      'max_ratings_in_10m', rr.max_ratings_in_10m,
      'first_burst_at', rr.first_burst_at,
      'last_burst_at', rr.last_burst_at
    ),
    'rapid:' || rr.user_id::TEXT || ':' || to_char(date_trunc('hour', rr.first_burst_at), 'YYYYMMDDHH24')
  FROM public.rapid_raters rr
  ON CONFLICT (fingerprint) DO NOTHING;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_inserted := v_inserted + v_row_count;

  -- 3) Concentrated raters
  INSERT INTO public.fraud_flags (type, user_id, details, fingerprint)
  SELECT
    'concentrated_rater',
    cr.uploader_id,
    jsonb_build_object(
      'total_ratings', cr.total_ratings,
      'distinct_raters', cr.distinct_raters,
      'top2_ratings', cr.top2_ratings,
      'top2_pct', cr.top2_pct
    ),
    'concentrated:' || cr.uploader_id::TEXT
  FROM public.concentrated_raters cr
  ON CONFLICT (fingerprint) DO NOTHING;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_inserted := v_inserted + v_row_count;

  SELECT COUNT(*)::INTEGER INTO v_open_total
  FROM public.fraud_flags WHERE status = 'open';

  RETURN jsonb_build_object(
    'inserted', v_inserted,
    'open_total', v_open_total
  );
END;
$$;

-- Admin-only resolve flag (dismissed | actioned)
CREATE OR REPLACE FUNCTION public.resolve_fraud_flag(
  p_flag_id UUID,
  p_status TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_status NOT IN ('dismissed', 'actioned') THEN
    RAISE EXCEPTION 'Invalid flag status. Must be dismissed or actioned.';
  END IF;

  UPDATE public.fraud_flags
  SET status = p_status,
      resolved_at = NOW(),
      resolved_by = auth.uid()
  WHERE id = p_flag_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fraud flag not found.';
  END IF;

  RETURN jsonb_build_object('flag_id', p_flag_id, 'status', p_status);
END;
$$;

-- Admin-only freeze held credits for a flagged user
CREATE OR REPLACE FUNCTION public.freeze_held_credits(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
  v_amount INTEGER;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  WITH frozen_rows AS (
    UPDATE public.credit_transactions
    SET status = 'frozen'::public.credit_tx_status
    WHERE user_id = p_user_id
      AND status = 'held'::public.credit_tx_status
    RETURNING amount
  )
  SELECT COUNT(*)::INTEGER, COALESCE(SUM(amount), 0)::INTEGER
  INTO v_count, v_amount
  FROM frozen_rows;

  RETURN jsonb_build_object(
    'user_id', p_user_id,
    'frozen_count', COALESCE(v_count, 0),
    'frozen_amount', COALESCE(v_amount, 0)
  );
END;
$$;

-- ============================================================================
-- 6. LEADERBOARD VIEWS (RANK() Window Functions — Name + Level + XP Only)
-- ============================================================================

CREATE OR REPLACE VIEW public.leaderboard_alltime AS
WITH prior_xp AS (
  SELECT
    p.id AS user_id,
    COALESCE(SUM(e.xp) FILTER (WHERE e.created_at < NOW() - INTERVAL '7 days'), 0)::INTEGER AS xp_before_7d
  FROM public.profiles p
  LEFT JOIN public.xp_events e ON e.user_id = p.id
  GROUP BY p.id
),
ranked AS (
  SELECT
    p.id AS user_id,
    p.full_name,
    COALESCE(us.level, 1)::INTEGER AS level,
    COALESCE(us.xp, 0)::INTEGER AS xp,
    RANK() OVER (ORDER BY COALESCE(us.xp, 0) DESC, COALESCE(us.level, 1) DESC, p.full_name ASC)::INTEGER AS rank,
    RANK() OVER (ORDER BY px.xp_before_7d DESC, p.full_name ASC)::INTEGER AS prev_rank
  FROM public.profiles p
  LEFT JOIN public.user_stats us ON us.user_id = p.id
  LEFT JOIN prior_xp px ON px.user_id = p.id
)
SELECT
  rank,
  (prev_rank - rank)::INTEGER AS rank_change,
  user_id,
  full_name,
  level,
  xp
FROM ranked
ORDER BY rank ASC, full_name ASC;

CREATE OR REPLACE VIEW public.leaderboard_weekly AS
WITH windows AS (
  SELECT
    p.id AS user_id,
    COALESCE(SUM(e.xp) FILTER (WHERE e.created_at >= NOW() - INTERVAL '7 days'), 0)::INTEGER AS weekly_xp,
    COALESCE(SUM(e.xp) FILTER (
      WHERE e.created_at >= NOW() - INTERVAL '14 days'
        AND e.created_at < NOW() - INTERVAL '7 days'
    ), 0)::INTEGER AS prev_weekly_xp
  FROM public.profiles p
  LEFT JOIN public.xp_events e ON e.user_id = p.id
  GROUP BY p.id
),
ranked AS (
  SELECT
    p.id AS user_id,
    p.full_name,
    COALESCE(us.level, 1)::INTEGER AS level,
    w.weekly_xp AS xp,
    RANK() OVER (ORDER BY w.weekly_xp DESC, COALESCE(us.xp, 0) DESC, p.full_name ASC)::INTEGER AS rank,
    RANK() OVER (ORDER BY w.prev_weekly_xp DESC, p.full_name ASC)::INTEGER AS prev_rank
  FROM public.profiles p
  LEFT JOIN public.user_stats us ON us.user_id = p.id
  LEFT JOIN windows w ON w.user_id = p.id
)
SELECT
  rank,
  (prev_rank - rank)::INTEGER AS rank_change,
  user_id,
  full_name,
  level,
  xp
FROM ranked
ORDER BY rank ASC, full_name ASC;

GRANT SELECT ON public.leaderboard_alltime TO authenticated;
GRANT SELECT ON public.leaderboard_weekly TO authenticated;

-- Restrict raw fraud views strictly (only admin/postgres via scan_fraud)
REVOKE ALL ON public.suspicious_rating_pairs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.rapid_raters FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.concentrated_raters FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 7. ROW LEVEL SECURITY ON ALL NEW TABLES
-- ============================================================================

ALTER TABLE public.xp_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fraud_flags ENABLE ROW LEVEL SECURITY;

-- xp_rules: authenticated read, admin write
DROP POLICY IF EXISTS "xp_rules_select_auth" ON public.xp_rules;
CREATE POLICY "xp_rules_select_auth" ON public.xp_rules
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "xp_rules_admin_write" ON public.xp_rules;
CREATE POLICY "xp_rules_admin_write" ON public.xp_rules
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- xp_events: read own or admin only (writes via SECURITY DEFINER triggers/RPCs only)
DROP POLICY IF EXISTS "xp_events_select_own_or_admin" ON public.xp_events;
CREATE POLICY "xp_events_select_own_or_admin" ON public.xp_events
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- user_stats: read own or admin only (writes via SECURITY DEFINER triggers/RPCs only)
DROP POLICY IF EXISTS "user_stats_select_own_or_admin" ON public.user_stats;
CREATE POLICY "user_stats_select_own_or_admin" ON public.user_stats
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- badges: authenticated read, admin write
DROP POLICY IF EXISTS "badges_select_auth" ON public.badges;
CREATE POLICY "badges_select_auth" ON public.badges
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "badges_admin_write" ON public.badges;
CREATE POLICY "badges_admin_write" ON public.badges
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- user_badges: read own or admin only (writes via SECURITY DEFINER check_badges only)
DROP POLICY IF EXISTS "user_badges_select_own_or_admin" ON public.user_badges;
CREATE POLICY "user_badges_select_own_or_admin" ON public.user_badges
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- fraud_flags: admin ONLY
DROP POLICY IF EXISTS "fraud_flags_admin_only" ON public.fraud_flags;
CREATE POLICY "fraud_flags_admin_only" ON public.fraud_flags
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Grants for functions
GRANT EXECUTE ON FUNCTION public.calc_level(INTEGER) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.touch_activity(DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_badge_progress() TO authenticated;
GRANT EXECUTE ON FUNCTION public.scan_fraud() TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_fraud_flag(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.freeze_held_credits(UUID) TO authenticated;

-- ============================================================================
-- 8. BACKFILL INITIAL XP & BADGES FROM EXISTING SEEDED DATA (Idempotent)
-- ============================================================================

DO $$
DECLARE
  r RECORD;
BEGIN
  -- Approved lessons -> upload_approved XP
  FOR r IN SELECT id, uploader_id FROM public.videos WHERE status = 'approved' AND kind = 'lesson' LOOP
    PERFORM public.award_xp(r.uploader_id, 'upload_approved', r.id);
  END LOOP;

  -- Passed attempts -> pass_test XP
  FOR r IN SELECT user_id, test_id FROM public.attempts WHERE passed = TRUE OR status = 'passed' LOOP
    PERFORM public.award_xp(r.user_id, 'pass_test', r.test_id);
  END LOOP;

  -- Ratings -> rate_video XP
  FOR r IN SELECT user_id, video_id FROM public.video_ratings LOOP
    PERFORM public.award_xp(r.user_id, 'rate_video', r.video_id);
  END LOOP;

  -- Video access -> watch_unlock XP
  FOR r IN SELECT user_id, video_id FROM public.video_access LOOP
    PERFORM public.award_xp(r.user_id, 'watch_unlock', r.video_id);
  END LOOP;

  -- Evaluate badges for all profiles
  FOR r IN SELECT id FROM public.profiles LOOP
    PERFORM public.check_badges(r.id);
  END LOOP;
END $$;
