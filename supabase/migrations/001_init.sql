-- ============================================================================
-- SkillExchange — Migration 001: Complete Schema, Triggers, Views, RLS, Storage
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. ENUMS
-- ============================================================================
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('learner', 'contributor', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.category_type AS ENUM ('board', 'level', 'subject', 'topic');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.video_status AS ENUM ('pending', 'approved', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.video_access_via AS ENUM ('trial', 'credits');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.credit_tx_status AS ENUM ('held', 'released');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 2. TABLES
-- ============================================================================

-- Profiles (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  role public.user_role NOT NULL DEFAULT 'learner',
  education_level TEXT,
  language_pref TEXT NOT NULL DEFAULT 'English',
  onboarded BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Categories (hierarchical tree: board/level -> subject -> topic)
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id UUID REFERENCES public.categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type public.category_type NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- User trial topics (max 2 per user enforced by trigger)
CREATE TABLE IF NOT EXISTS public.user_topics (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, category_id)
);

-- Videos
CREATE TABLE IF NOT EXISTS public.videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  uploader_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 3),
  description TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'English',
  storage_path TEXT NOT NULL,
  thumbnail_url TEXT,
  duration_sec INTEGER NOT NULL DEFAULT 0 CHECK (duration_sec >= 0),
  status public.video_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Video ratings (1-5, one per user per video)
CREATE TABLE IF NOT EXISTS public.video_ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  video_id UUID NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, video_id)
);

-- Video access ledger (trial or credits)
CREATE TABLE IF NOT EXISTS public.video_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  video_id UUID NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  via public.video_access_via NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, video_id)
);

-- Playlists & items
CREATE TABLE IF NOT EXISTS public.playlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.playlist_items (
  playlist_id UUID NOT NULL REFERENCES public.playlists(id) ON DELETE CASCADE,
  video_id UUID NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (playlist_id, video_id)
);

-- Skill tests & questions (logic built in later phase)
CREATE TABLE IF NOT EXISTS public.tests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  pass_mark INTEGER NOT NULL DEFAULT 70 CHECK (pass_mark BETWEEN 1 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id UUID NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  options JSONB NOT NULL,
  correct_index SMALLINT NOT NULL CHECK (correct_index >= 0)
);

-- Test attempts
CREATE TABLE IF NOT EXISTS public.attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  test_id UUID NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  mcq_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  explanation_video_id UUID REFERENCES public.videos(id) ON DELETE SET NULL,
  explanation_score NUMERIC(5,2),
  total NUMERIC(5,2) NOT NULL DEFAULT 0,
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Credits wallet & transactions (logic built in later phase)
CREATE TABLE IF NOT EXISTS public.credit_wallets (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.credit_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  type TEXT NOT NULL,
  status public.credit_tx_status NOT NULL DEFAULT 'held',
  ref_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Admin video reviews (logic built in later phase)
CREATE TABLE IF NOT EXISTS public.video_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id UUID NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  admin_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  decision public.video_status NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. INDEXES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_categories_parent ON public.categories(parent_id);
CREATE INDEX IF NOT EXISTS idx_categories_type ON public.categories(type);
CREATE INDEX IF NOT EXISTS idx_user_topics_user ON public.user_topics(user_id);
CREATE INDEX IF NOT EXISTS idx_user_topics_category ON public.user_topics(category_id);
CREATE INDEX IF NOT EXISTS idx_videos_category ON public.videos(category_id);
CREATE INDEX IF NOT EXISTS idx_videos_uploader ON public.videos(uploader_id);
CREATE INDEX IF NOT EXISTS idx_videos_status_created ON public.videos(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_videos_language ON public.videos(language);
CREATE INDEX IF NOT EXISTS idx_video_ratings_video ON public.video_ratings(video_id);
CREATE INDEX IF NOT EXISTS idx_video_ratings_created ON public.video_ratings(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_access_user ON public.video_access(user_id);
CREATE INDEX IF NOT EXISTS idx_video_access_user_via ON public.video_access(user_id, via);
CREATE INDEX IF NOT EXISTS idx_playlists_user ON public.playlists(user_id);
CREATE INDEX IF NOT EXISTS idx_playlist_items_video ON public.playlist_items(video_id);
CREATE INDEX IF NOT EXISTS idx_tests_category ON public.tests(category_id);
CREATE INDEX IF NOT EXISTS idx_questions_test ON public.questions(test_id);
CREATE INDEX IF NOT EXISTS idx_attempts_user ON public.attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_credit_tx_user ON public.credit_transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_reviews_video ON public.video_reviews(video_id);

-- ============================================================================
-- 4. HELPER FUNCTIONS & TRIGGERS
-- ============================================================================

-- Check if current authenticated user is an admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- Check if current authenticated user is contributor or admin
CREATE OR REPLACE FUNCTION public.is_contributor_or_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid() AND role IN ('contributor', 'admin')
  );
$$;

-- Auto-create profile + credit wallet on auth.users signup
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

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Enforce max 2 topics per user in user_topics
CREATE OR REPLACE FUNCTION public.enforce_max_user_topics()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  topic_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO topic_count
  FROM public.user_topics
  WHERE user_id = NEW.user_id;

  IF topic_count >= 2 THEN
    RAISE EXCEPTION 'You can select at most 2 trial topics.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_max_user_topics ON public.user_topics;
CREATE TRIGGER trg_enforce_max_user_topics
  BEFORE INSERT ON public.user_topics
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_max_user_topics();

-- Enforce trial access rule:
-- 1) Max 2 rows with via = 'trial' per user
-- 2) Video's category_id must be in the user's user_topics
CREATE OR REPLACE FUNCTION public.enforce_trial_access_rule()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  trial_count INTEGER;
  v_category_id UUID;
  has_topic BOOLEAN;
BEGIN
  IF NEW.via <> 'trial' THEN
    RETURN NEW;
  END IF;

  -- Check count of existing trial accesses for this user
  SELECT COUNT(*) INTO trial_count
  FROM public.video_access
  WHERE user_id = NEW.user_id
    AND via = 'trial'
    AND (TG_OP = 'INSERT' OR id <> NEW.id);

  IF trial_count >= 2 THEN
    RAISE EXCEPTION 'Free trial limit reached (maximum 2 trial videos per user).'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Check that the video's category is in user's selected topics
  SELECT category_id INTO v_category_id
  FROM public.videos
  WHERE id = NEW.video_id;

  IF v_category_id IS NULL THEN
    RAISE EXCEPTION 'Video not found.'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_topics
    WHERE user_id = NEW.user_id
      AND category_id = v_category_id
  ) INTO has_topic;

  IF NOT has_topic THEN
    RAISE EXCEPTION 'Free trial is only available for videos in your chosen trial topics.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_trial_access_rule ON public.video_access;
CREATE TRIGGER trg_enforce_trial_access_rule
  BEFORE INSERT OR UPDATE ON public.video_access
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_trial_access_rule();

-- Prevent non-admin users from escalating their own role in profiles
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role AND auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only administrators can change user roles.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_role ON public.profiles;
CREATE TRIGGER trg_protect_profile_role
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_role();

-- ============================================================================
-- 5. VIEWS
-- ============================================================================

-- video_stats: avg_rating (last 90 days weighted 2x), rating_count, credibility_score (0-100; 0 if rating_count < 3)
CREATE OR REPLACE VIEW public.video_stats AS
WITH agg AS (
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
  LEFT JOIN public.video_ratings r ON r.video_id = v.id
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

-- Safe public uploader summary (keeps profiles table strictly private under RLS)
CREATE OR REPLACE VIEW public.uploader_profiles AS
SELECT
  p.id,
  p.full_name,
  p.role,
  COUNT(v.id) FILTER (WHERE v.status = 'approved')::INTEGER AS approved_video_count,
  COALESCE(
    ROUND(AVG(vs.credibility_score) FILTER (WHERE v.status = 'approved' AND vs.credibility_score > 0))::INTEGER,
    0
  ) AS uploader_credibility
FROM public.profiles p
LEFT JOIN public.videos v ON v.uploader_id = p.id
LEFT JOIN public.video_stats vs ON vs.video_id = v.id
GROUP BY p.id, p.full_name, p.role;

GRANT SELECT ON public.video_stats TO authenticated, anon;
GRANT SELECT ON public.uploader_profiles TO authenticated, anon;

-- ============================================================================
-- 6. ROW LEVEL SECURITY (RLS)
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_reviews ENABLE ROW LEVEL SECURITY;

-- PROFILES
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "profiles_insert_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_insert_own_or_admin" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_own_or_admin" ON public.profiles
  FOR UPDATE USING (auth.uid() = id OR public.is_admin())
  WITH CHECK (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "profiles_delete_admin" ON public.profiles;
CREATE POLICY "profiles_delete_admin" ON public.profiles
  FOR DELETE USING (public.is_admin());

-- CATEGORIES (readable by all, writable by admin)
DROP POLICY IF EXISTS "categories_select_all" ON public.categories;
CREATE POLICY "categories_select_all" ON public.categories
  FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "categories_admin_write" ON public.categories;
CREATE POLICY "categories_admin_write" ON public.categories
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- USER_TOPICS
DROP POLICY IF EXISTS "user_topics_select_own_or_admin" ON public.user_topics;
CREATE POLICY "user_topics_select_own_or_admin" ON public.user_topics
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "user_topics_insert_own_or_admin" ON public.user_topics;
CREATE POLICY "user_topics_insert_own_or_admin" ON public.user_topics
  FOR INSERT WITH CHECK (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "user_topics_delete_own_or_admin" ON public.user_topics;
CREATE POLICY "user_topics_delete_own_or_admin" ON public.user_topics
  FOR DELETE USING (auth.uid() = user_id OR public.is_admin());

-- VIDEOS
DROP POLICY IF EXISTS "videos_select_approved_or_own_or_admin" ON public.videos;
CREATE POLICY "videos_select_approved_or_own_or_admin" ON public.videos
  FOR SELECT USING (
    (status = 'approved' AND auth.uid() IS NOT NULL)
    OR uploader_id = auth.uid()
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "videos_insert_contributor_pending_or_admin" ON public.videos;
CREATE POLICY "videos_insert_contributor_pending_or_admin" ON public.videos
  FOR INSERT WITH CHECK (
    public.is_admin()
    OR (
      uploader_id = auth.uid()
      AND status = 'pending'
      AND public.is_contributor_or_admin()
    )
  );

DROP POLICY IF EXISTS "videos_update_own_pending_or_admin" ON public.videos;
CREATE POLICY "videos_update_own_pending_or_admin" ON public.videos
  FOR UPDATE USING (
    public.is_admin()
    OR (uploader_id = auth.uid() AND status = 'pending')
  )
  WITH CHECK (
    public.is_admin()
    OR (uploader_id = auth.uid() AND status = 'pending')
  );

DROP POLICY IF EXISTS "videos_delete_own_pending_or_admin" ON public.videos;
CREATE POLICY "videos_delete_own_pending_or_admin" ON public.videos
  FOR DELETE USING (
    public.is_admin()
    OR (uploader_id = auth.uid() AND status = 'pending')
  );

-- VIDEO_RATINGS
DROP POLICY IF EXISTS "video_ratings_select_own_or_admin" ON public.video_ratings;
CREATE POLICY "video_ratings_select_own_or_admin" ON public.video_ratings
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "video_ratings_insert_own" ON public.video_ratings;
CREATE POLICY "video_ratings_insert_own" ON public.video_ratings
  FOR INSERT WITH CHECK (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "video_ratings_update_own" ON public.video_ratings;
CREATE POLICY "video_ratings_update_own" ON public.video_ratings
  FOR UPDATE USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "video_ratings_delete_own" ON public.video_ratings;
CREATE POLICY "video_ratings_delete_own" ON public.video_ratings
  FOR DELETE USING (auth.uid() = user_id OR public.is_admin());

-- VIDEO_ACCESS
DROP POLICY IF EXISTS "video_access_select_own_or_admin" ON public.video_access;
CREATE POLICY "video_access_select_own_or_admin" ON public.video_access
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "video_access_insert_own_trial_or_admin" ON public.video_access;
CREATE POLICY "video_access_insert_own_trial_or_admin" ON public.video_access
  FOR INSERT WITH CHECK (
    public.is_admin()
    OR (auth.uid() = user_id AND via = 'trial')
  );

DROP POLICY IF EXISTS "video_access_admin_manage" ON public.video_access;
CREATE POLICY "video_access_admin_manage" ON public.video_access
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "video_access_admin_delete" ON public.video_access;
CREATE POLICY "video_access_admin_delete" ON public.video_access
  FOR DELETE USING (public.is_admin());

-- PLAYLISTS
DROP POLICY IF EXISTS "playlists_own_or_admin" ON public.playlists;
CREATE POLICY "playlists_own_or_admin" ON public.playlists
  FOR ALL USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id OR public.is_admin());

-- PLAYLIST_ITEMS
DROP POLICY IF EXISTS "playlist_items_own_or_admin" ON public.playlist_items;
CREATE POLICY "playlist_items_own_or_admin" ON public.playlist_items
  FOR ALL USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.playlists pl
      WHERE pl.id = playlist_id AND pl.user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.playlists pl
      WHERE pl.id = playlist_id AND pl.user_id = auth.uid()
    )
  );

-- TESTS & QUESTIONS
DROP POLICY IF EXISTS "tests_select_auth" ON public.tests;
CREATE POLICY "tests_select_auth" ON public.tests
  FOR SELECT USING (auth.uid() IS NOT NULL OR public.is_admin());

DROP POLICY IF EXISTS "tests_admin_write" ON public.tests;
CREATE POLICY "tests_admin_write" ON public.tests
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "questions_select_admin_only" ON public.questions;
CREATE POLICY "questions_select_admin_only" ON public.questions
  FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "questions_admin_write" ON public.questions;
CREATE POLICY "questions_admin_write" ON public.questions
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ATTEMPTS
DROP POLICY IF EXISTS "attempts_own_or_admin" ON public.attempts;
CREATE POLICY "attempts_own_or_admin" ON public.attempts
  FOR ALL USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id OR public.is_admin());

-- CREDIT_WALLETS
DROP POLICY IF EXISTS "credit_wallets_select_own_or_admin" ON public.credit_wallets;
CREATE POLICY "credit_wallets_select_own_or_admin" ON public.credit_wallets
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "credit_wallets_admin_write" ON public.credit_wallets;
CREATE POLICY "credit_wallets_admin_write" ON public.credit_wallets
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- CREDIT_TRANSACTIONS
DROP POLICY IF EXISTS "credit_transactions_select_own_or_admin" ON public.credit_transactions;
CREATE POLICY "credit_transactions_select_own_or_admin" ON public.credit_transactions
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "credit_transactions_admin_write" ON public.credit_transactions;
CREATE POLICY "credit_transactions_admin_write" ON public.credit_transactions
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- VIDEO_REVIEWS
DROP POLICY IF EXISTS "video_reviews_select_admin_or_uploader" ON public.video_reviews;
CREATE POLICY "video_reviews_select_admin_or_uploader" ON public.video_reviews
  FOR SELECT USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.videos v
      WHERE v.id = video_id AND v.uploader_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "video_reviews_admin_write" ON public.video_reviews;
CREATE POLICY "video_reviews_admin_write" ON public.video_reviews
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ============================================================================
-- 7. STORAGE BUCKETS & POLICIES
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('videos', 'videos', FALSE, 524288000, ARRAY['video/mp4', 'video/webm', 'video/quicktime']),
  ('thumbnails', 'thumbnails', TRUE, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'])
ON CONFLICT (id) DO NOTHING;

-- Thumbnails: public read, contributor/admin write own folder
DROP POLICY IF EXISTS "thumbnails_public_read" ON storage.objects;
CREATE POLICY "thumbnails_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'thumbnails');

DROP POLICY IF EXISTS "thumbnails_contributor_insert" ON storage.objects;
CREATE POLICY "thumbnails_contributor_insert" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'thumbnails'
    AND (
      public.is_admin()
      OR (
        public.is_contributor_or_admin()
        AND (storage.foldername(name))[1] = auth.uid()::TEXT
      )
    )
  );

DROP POLICY IF EXISTS "thumbnails_contributor_update" ON storage.objects;
CREATE POLICY "thumbnails_contributor_update" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'thumbnails'
    AND (public.is_admin() OR (storage.foldername(name))[1] = auth.uid()::TEXT)
  );

DROP POLICY IF EXISTS "thumbnails_contributor_delete" ON storage.objects;
CREATE POLICY "thumbnails_contributor_delete" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'thumbnails'
    AND (public.is_admin() OR (storage.foldername(name))[1] = auth.uid()::TEXT)
  );

-- Videos: private bucket; signed URLs allowed for admin, uploader, or users with video_access
DROP POLICY IF EXISTS "videos_authorized_read" ON storage.objects;
CREATE POLICY "videos_authorized_read" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'videos'
    AND (
      public.is_admin()
      OR (storage.foldername(name))[1] = auth.uid()::TEXT
      OR EXISTS (
        SELECT 1
        FROM public.videos v
        JOIN public.video_access va ON va.video_id = v.id
        WHERE v.storage_path = name
          AND va.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "videos_contributor_insert" ON storage.objects;
CREATE POLICY "videos_contributor_insert" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'videos'
    AND (
      public.is_admin()
      OR (
        public.is_contributor_or_admin()
        AND (storage.foldername(name))[1] = auth.uid()::TEXT
      )
    )
  );

DROP POLICY IF EXISTS "videos_contributor_update" ON storage.objects;
CREATE POLICY "videos_contributor_update" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'videos'
    AND (public.is_admin() OR (storage.foldername(name))[1] = auth.uid()::TEXT)
  );

DROP POLICY IF EXISTS "videos_contributor_delete" ON storage.objects;
CREATE POLICY "videos_contributor_delete" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'videos'
    AND (public.is_admin() OR (storage.foldername(name))[1] = auth.uid()::TEXT)
  );
