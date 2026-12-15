-- ============================================================================
-- SkillExchange v2 — Stage 2: Hierarchical VTU Engineering Curriculum
-- Migration: 008_vtu_hierarchy.sql
-- ============================================================================

-- 1. Extend category_type enum (must be outside explicit multi-statement txn when used later)
ALTER TYPE public.category_type ADD VALUE IF NOT EXISTS 'university';
ALTER TYPE public.category_type ADD VALUE IF NOT EXISTS 'scheme';
ALTER TYPE public.category_type ADD VALUE IF NOT EXISTS 'branch';
ALTER TYPE public.category_type ADD VALUE IF NOT EXISTS 'semester';
ALTER TYPE public.category_type ADD VALUE IF NOT EXISTS 'module';

-- 2. Enable pg_trgm for fast fuzzy search over thousands of VTU subjects/codes
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 3. Add syllabus metadata + materialized ancestor path columns to categories
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS subject_code TEXT,
  ADD COLUMN IF NOT EXISTS scheme TEXT,
  ADD COLUMN IF NOT EXISTS semester SMALLINT,
  ADD COLUMN IF NOT EXISTS credits NUMERIC(3,1),
  ADD COLUMN IF NOT EXISTS source_url TEXT,
  ADD COLUMN IF NOT EXISTS ancestors UUID[] NOT NULL DEFAULT '{}';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'categories_semester_range_check'
  ) THEN
    ALTER TABLE public.categories
      ADD CONSTRAINT categories_semester_range_check
      CHECK (semester IS NULL OR (semester BETWEEN 1 AND 8));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'categories_credits_range_check'
  ) THEN
    ALTER TABLE public.categories
      ADD CONSTRAINT categories_credits_range_check
      CHECK (credits IS NULL OR (credits >= 0 AND credits <= 12));
  END IF;
END $$;

-- 4. Indexes for hierarchical lookups and trigram search
CREATE INDEX IF NOT EXISTS idx_categories_ancestors_gin
  ON public.categories USING GIN (ancestors);

CREATE INDEX IF NOT EXISTS idx_categories_name_trgm
  ON public.categories USING GIN (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_categories_code_trgm
  ON public.categories USING GIN (subject_code gin_trgm_ops)
  WHERE subject_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_categories_subject_code
  ON public.categories (subject_code)
  WHERE subject_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_categories_parent_type
  ON public.categories (parent_id, type);

CREATE INDEX IF NOT EXISTS idx_categories_scheme_sem
  ON public.categories (scheme, semester)
  WHERE scheme IS NOT NULL;

-- 5. Trigger to maintain materialized ancestors[] automatically
CREATE OR REPLACE FUNCTION public.compute_category_ancestors()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_parent_ancestors UUID[];
BEGIN
  IF NEW.parent_id IS NULL THEN
    NEW.ancestors := '{}';
  ELSE
    SELECT c.ancestors INTO v_parent_ancestors
    FROM public.categories c
    WHERE c.id = NEW.parent_id;

    IF v_parent_ancestors IS NULL THEN
      NEW.ancestors := ARRAY[NEW.parent_id];
    ELSE
      NEW.ancestors := v_parent_ancestors || NEW.parent_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_compute_category_ancestors ON public.categories;
CREATE TRIGGER trg_compute_category_ancestors
  BEFORE INSERT OR UPDATE OF parent_id ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.compute_category_ancestors();

-- Backfill ancestors[] for all existing categories
WITH RECURSIVE tree AS (
  SELECT id, parent_id, '{}'::UUID[] AS path
  FROM public.categories
  WHERE parent_id IS NULL
  UNION ALL
  SELECT c.id, c.parent_id, t.path || c.parent_id
  FROM public.categories c
  JOIN tree t ON c.parent_id = t.id
)
UPDATE public.categories c
SET ancestors = t.path
FROM tree t
WHERE c.id = t.id
  AND c.ancestors IS DISTINCT FROM t.path;

-- 6. Update Trial Access Rule to be HIERARCHICAL:
--    Picking a subject/module/semester in user_topics covers all descendant topics/modules!
CREATE OR REPLACE FUNCTION public.enforce_trial_access_rule()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  trial_count INTEGER;
  v_category_id UUID;
  v_ancestors UUID[];
  has_topic BOOLEAN;
BEGIN
  IF NEW.via <> 'trial' THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO trial_count
  FROM public.video_access
  WHERE user_id = NEW.user_id
    AND via = 'trial'
    AND (TG_OP = 'INSERT' OR id <> NEW.id);

  IF trial_count >= 2 THEN
    RAISE EXCEPTION 'Free trial limit reached (maximum 2 trial videos per user).'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT v.category_id, COALESCE(c.ancestors, '{}')
  INTO v_category_id, v_ancestors
  FROM public.videos v
  LEFT JOIN public.categories c ON c.id = v.category_id
  WHERE v.id = NEW.video_id;

  IF v_category_id IS NULL THEN
    RAISE EXCEPTION 'Video not found.'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_topics ut
    LEFT JOIN public.categories utc ON utc.id = ut.category_id
    WHERE ut.user_id = NEW.user_id
      AND (
        ut.category_id = v_category_id
        OR ut.category_id = ANY(v_ancestors)
        OR v_category_id = ANY(COALESCE(utc.ancestors, '{}'))
      )
  ) INTO has_topic;

  IF NOT has_topic THEN
    RAISE EXCEPTION 'Free trial is only available for videos in your chosen trial topics.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

-- 7. Update recommend_videos() to support arbitrary hierarchy depth via ancestors[]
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
      c.parent_id AS parent_id,
      c.ancestors AS ut_ancestors,
      COALESCE(c.ancestors[1], c.id) AS root_id
    FROM public.user_topics ut
    JOIN public.categories c ON c.id = ut.category_id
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
      COALESCE(subj.name, par.name, cat.name) AS subject_name,
      COALESCE(root_cat.name, cat.name) AS root_name,
      COALESCE(up.full_name, 'Verified Contributor') AS uploader_name,
      COALESCE(vs.avg_rating, 0)::NUMERIC AS avg_rating,
      COALESCE(vs.rating_count, 0)::INTEGER AS rating_count,
      COALESCE(vs.credibility_score, 0)::INTEGER AS credibility_score,
      EXISTS (
        SELECT 1 FROM user_topic_ctx utc
        WHERE utc.topic_id = v.category_id
           OR utc.topic_id = ANY(cat.ancestors)
           OR v.category_id = ANY(utc.ut_ancestors)
      ) AS exact_topic_match,
      EXISTS (
        SELECT 1 FROM user_topic_ctx utc
        WHERE utc.parent_id IS NOT NULL
          AND (utc.parent_id = cat.parent_id OR utc.parent_id = ANY(cat.ancestors))
      ) AS subject_match,
      (
        EXISTS (
          SELECT 1 FROM user_topic_ctx utc
          WHERE utc.root_id = COALESCE(cat.ancestors[1], cat.id)
        )
        OR (v_edu IS NOT NULL AND root_cat.name = v_edu)
      ) AS track_match,
      (v_lang IS NOT NULL AND v.language = v_lang) AS lang_match
    FROM public.videos v
    JOIN public.categories cat ON cat.id = v.category_id
    LEFT JOIN public.categories par ON par.id = cat.parent_id
    LEFT JOIN LATERAL (
      SELECT s.name
      FROM public.categories s
      WHERE s.id = ANY(cat.ancestors || cat.id)
        AND s.type = 'subject'
      LIMIT 1
    ) subj ON TRUE
    LEFT JOIN public.categories root_cat ON root_cat.id = COALESCE(cat.ancestors[1], cat.id)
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

-- 8. Lazy Tree & Fuzzy Search RPCs (never fetch entire tree on client!)
CREATE OR REPLACE FUNCTION public.get_category_children(
  p_parent_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  parent_id UUID,
  name TEXT,
  type public.category_type,
  slug TEXT,
  subject_code TEXT,
  scheme TEXT,
  semester SMALLINT,
  credits NUMERIC,
  source_url TEXT,
  has_children BOOLEAN
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.id,
    c.parent_id,
    c.name,
    c.type,
    c.slug,
    c.subject_code,
    c.scheme,
    c.semester,
    c.credits,
    c.source_url,
    EXISTS (
      SELECT 1 FROM public.categories ch WHERE ch.parent_id = c.id
    ) AS has_children
  FROM public.categories c
  WHERE (p_parent_id IS NULL AND c.parent_id IS NULL)
     OR (p_parent_id IS NOT NULL AND c.parent_id = p_parent_id)
  ORDER BY
    COALESCE(c.semester, 99) ASC,
    COALESCE(c.subject_code, '') ASC,
    c.name ASC;
$$;

CREATE OR REPLACE FUNCTION public.get_category_breadcrumbs(
  p_category_id UUID
)
RETURNS TABLE (
  id UUID,
  parent_id UUID,
  name TEXT,
  type public.category_type,
  slug TEXT,
  subject_code TEXT,
  depth INTEGER
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH target AS (
    SELECT c.id, c.ancestors || c.id AS chain
    FROM public.categories c
    WHERE c.id = p_category_id
  )
  SELECT
    c.id,
    c.parent_id,
    c.name,
    c.type,
    c.slug,
    c.subject_code,
    u.ord::INTEGER AS depth
  FROM target t
  CROSS JOIN LATERAL unnest(t.chain) WITH ORDINALITY AS u(cat_id, ord)
  JOIN public.categories c ON c.id = u.cat_id
  ORDER BY u.ord ASC;
$$;

CREATE OR REPLACE FUNCTION public.search_categories(
  p_query TEXT,
  p_types TEXT[] DEFAULT NULL,
  p_limit INTEGER DEFAULT 25
)
RETURNS TABLE (
  id UUID,
  parent_id UUID,
  name TEXT,
  type public.category_type,
  slug TEXT,
  subject_code TEXT,
  scheme TEXT,
  semester SMALLINT,
  credits NUMERIC,
  source_url TEXT,
  breadcrumb TEXT,
  rank_score REAL
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_q TEXT := trim(COALESCE(p_query, ''));
  v_lim INTEGER := GREATEST(1, LEAST(COALESCE(p_limit, 25), 60));
BEGIN
  IF length(v_q) < 2 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    c.id,
    c.parent_id,
    c.name,
    c.type,
    c.slug,
    c.subject_code,
    c.scheme,
    c.semester,
    c.credits,
    c.source_url,
    COALESCE((
      SELECT string_agg(a.name, ' › ' ORDER BY u.ord)
      FROM unnest(c.ancestors) WITH ORDINALITY AS u(aid, ord)
      JOIN public.categories a ON a.id = u.aid
    ), '') AS breadcrumb,
    GREATEST(
      CASE WHEN c.subject_code IS NOT NULL AND upper(c.subject_code) = upper(v_q) THEN 2.0::REAL ELSE 0::REAL END,
      CASE WHEN c.subject_code IS NOT NULL AND c.subject_code ILIKE v_q || '%' THEN 1.5::REAL ELSE 0::REAL END,
      CASE WHEN c.name ILIKE v_q || '%' THEN 1.2::REAL ELSE 0::REAL END,
      COALESCE(similarity(c.name, v_q), 0::REAL),
      COALESCE(similarity(COALESCE(c.subject_code, ''), v_q), 0::REAL)
    ) AS rank_score
  FROM public.categories c
  WHERE (
      c.name ILIKE '%' || v_q || '%'
      OR (c.subject_code IS NOT NULL AND c.subject_code ILIKE '%' || v_q || '%')
      OR c.name % v_q
      OR (c.subject_code IS NOT NULL AND c.subject_code % v_q)
    )
    AND (p_types IS NULL OR c.type::TEXT = ANY(p_types))
  ORDER BY rank_score DESC, c.type ASC, c.name ASC
  LIMIT v_lim;
END;
$$;

-- Helper: list video IDs matching a category OR any of its descendants
CREATE OR REPLACE FUNCTION public.get_descendant_category_ids(p_category_id UUID)
RETURNS TABLE (id UUID)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id
  FROM public.categories c
  WHERE c.id = p_category_id
     OR p_category_id = ANY(c.ancestors);
$$;

-- Admin CSV/JSON curriculum upsert helper (admin-only)
CREATE OR REPLACE FUNCTION public.admin_upsert_vtu_rows(p_rows JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_eng_id UUID;
  v_vtu_id UUID;
  v_scheme_id UUID;
  v_branch_id UUID;
  v_sem_id UUID;
  v_subj_id UUID;
  v_mod_id UUID;
  v_row JSONB;
  v_scheme TEXT;
  v_branch TEXT;
  v_sem SMALLINT;
  v_code TEXT;
  v_subj TEXT;
  v_credits NUMERIC(3,1);
  v_source TEXT;
  v_mod_title TEXT;
  v_topic TEXT;
  v_slug TEXT;
  v_inserted INTEGER := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT id INTO v_eng_id FROM public.categories WHERE slug = 'engineering' LIMIT 1;
  IF v_eng_id IS NULL THEN
    INSERT INTO public.categories (parent_id, name, type, slug)
    VALUES (NULL, 'Engineering', 'level', 'engineering')
    RETURNING id INTO v_eng_id;
  END IF;

  INSERT INTO public.categories (parent_id, name, type, slug)
  VALUES (v_eng_id, 'VTU', 'university', 'vtu')
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_vtu_id;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    v_scheme := trim(COALESCE(v_row->>'scheme', '2022 Scheme'));
    v_branch := trim(COALESCE(v_row->>'branch', ''));
    v_sem := NULLIF(trim(COALESCE(v_row->>'semester', '')), '')::SMALLINT;
    v_code := upper(trim(COALESCE(v_row->>'subject_code', '')));
    v_subj := trim(COALESCE(v_row->>'subject_name', ''));
    v_credits := NULLIF(trim(COALESCE(v_row->>'credits', '')), '')::NUMERIC(3,1);
    v_source := NULLIF(trim(COALESCE(v_row->>'source_url', '')), '');
    v_mod_title := NULLIF(trim(COALESCE(v_row->>'module_title', '')), '');
    v_topic := NULLIF(trim(COALESCE(v_row->>'topic_name', '')), '');

    IF v_branch = '' OR v_sem IS NULL OR v_code = '' OR v_subj = '' THEN
      CONTINUE;
    END IF;

    v_slug := 'vtu-' || regexp_replace(lower(v_scheme), '[^a-z0-9]+', '-', 'g');
    INSERT INTO public.categories (parent_id, name, type, slug, scheme)
    VALUES (v_vtu_id, v_scheme, 'scheme', v_slug, v_scheme)
    ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_scheme_id;

    v_slug := v_slug || '-' || regexp_replace(lower(v_branch), '[^a-z0-9]+', '-', 'g');
    INSERT INTO public.categories (parent_id, name, type, slug, scheme)
    VALUES (v_scheme_id, v_branch, 'branch', v_slug, v_scheme)
    ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_branch_id;

    v_slug := v_slug || '-sem-' || v_sem::TEXT;
    INSERT INTO public.categories (parent_id, name, type, slug, scheme, semester)
    VALUES (v_branch_id, 'Semester ' || v_sem::TEXT, 'semester', v_slug, v_scheme, v_sem)
    ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_sem_id;

    v_slug := v_slug || '-' || lower(regexp_replace(v_code, '[^a-zA-Z0-9]+', '', 'g'));
    INSERT INTO public.categories (parent_id, name, type, slug, subject_code, scheme, semester, credits, source_url)
    VALUES (v_sem_id, v_code || ' - ' || v_subj, 'subject', v_slug, v_code, v_scheme, v_sem, v_credits, v_source)
    ON CONFLICT (slug) DO UPDATE SET
      name = EXCLUDED.name,
      credits = COALESCE(EXCLUDED.credits, public.categories.credits),
      source_url = COALESCE(EXCLUDED.source_url, public.categories.source_url)
    RETURNING id INTO v_subj_id;
    v_inserted := v_inserted + 1;

    IF v_mod_title IS NOT NULL THEN
      v_slug := v_slug || '-' || left(regexp_replace(lower(v_mod_title), '[^a-z0-9]+', '-', 'g'), 40);
      INSERT INTO public.categories (parent_id, name, type, slug, subject_code, scheme, semester, source_url)
      VALUES (v_subj_id, v_mod_title, 'module', v_slug, v_code, v_scheme, v_sem, v_source)
      ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
      RETURNING id INTO v_mod_id;

      IF v_topic IS NOT NULL THEN
        v_slug := v_slug || '-' || left(regexp_replace(lower(v_topic), '[^a-z0-9]+', '-', 'g'), 40);
        INSERT INTO public.categories (parent_id, name, type, slug, subject_code, scheme, semester, source_url)
        VALUES (v_mod_id, v_topic, 'topic', v_slug, v_code, v_scheme, v_sem, v_source)
        ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name;
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('processed', v_inserted);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_category_children(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_category_breadcrumbs(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_categories(TEXT, TEXT[], INTEGER) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_descendant_category_ids(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_vtu_rows(JSONB) TO authenticated;
