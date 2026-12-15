-- ============================================================================
-- SkillExchange — Migration 007: Performance Indexes + (select auth.uid()) RLS
-- ============================================================================

-- 1. Optimize is_admin() using initPlan-friendly (select auth.uid())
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
    WHERE id = (SELECT auth.uid())
      AND role = 'admin'
  );
$$;

-- 2. Performance indexes for frequent filters, joins, and partial lookups
CREATE INDEX IF NOT EXISTS idx_videos_approved_lessons_created
  ON public.videos(created_at DESC)
  WHERE status = 'approved' AND kind = 'lesson';

CREATE INDEX IF NOT EXISTS idx_videos_uploader_kind_status
  ON public.videos(uploader_id, kind, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_video_ratings_video_created
  ON public.video_ratings(video_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_video_ratings_user
  ON public.video_ratings(user_id);

CREATE INDEX IF NOT EXISTS idx_video_access_user_via
  ON public.video_access(user_id, via);

CREATE INDEX IF NOT EXISTS idx_attempts_user_test_created
  ON public.attempts(user_id, test_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attempts_pending_review
  ON public.attempts(submitted_at ASC)
  WHERE status = 'pending_review';

CREATE INDEX IF NOT EXISTS idx_credit_tx_user_type_status_created
  ON public.credit_transactions(user_id, type, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_credit_tx_ref_id
  ON public.credit_transactions(ref_id)
  WHERE ref_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_playlist_items_video
  ON public.playlist_items(video_id);

CREATE INDEX IF NOT EXISTS idx_chat_messages_conv_created
  ON public.chat_messages(conversation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_fraud_flags_actioned_user
  ON public.fraud_flags(user_id)
  WHERE status = 'actioned';

-- 3. Upgrade RLS policies from bare auth.uid() to (SELECT auth.uid()) for initPlan caching
-- profiles
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_own_or_admin"
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()) OR public.is_admin())
  WITH CHECK (id = (SELECT auth.uid()) OR public.is_admin());

-- user_topics
DROP POLICY IF EXISTS "user_topics_select_own_or_admin" ON public.user_topics;
CREATE POLICY "user_topics_select_own_or_admin"
  ON public.user_topics FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "user_topics_insert_own_or_admin" ON public.user_topics;
CREATE POLICY "user_topics_insert_own_or_admin"
  ON public.user_topics FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "user_topics_delete_own_or_admin" ON public.user_topics;
CREATE POLICY "user_topics_delete_own_or_admin"
  ON public.user_topics FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

-- videos
DROP POLICY IF EXISTS "videos_select_approved_or_owner_or_admin" ON public.videos;
CREATE POLICY "videos_select_approved_or_owner_or_admin"
  ON public.videos FOR SELECT TO authenticated
  USING (
    (status = 'approved' AND kind = 'lesson')
    OR uploader_id = (SELECT auth.uid())
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "videos_insert_contributor_or_admin" ON public.videos;
CREATE POLICY "videos_insert_contributor_or_admin"
  ON public.videos FOR INSERT TO authenticated
  WITH CHECK (
    uploader_id = (SELECT auth.uid())
    AND (
      kind = 'explanation'
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = (SELECT auth.uid()) AND p.role IN ('contributor', 'admin')
      )
    )
  );

DROP POLICY IF EXISTS "videos_update_own_pending_or_admin" ON public.videos;
CREATE POLICY "videos_update_own_pending_or_admin"
  ON public.videos FOR UPDATE TO authenticated
  USING (
    (uploader_id = (SELECT auth.uid()) AND status = 'pending')
    OR public.is_admin()
  )
  WITH CHECK (
    (uploader_id = (SELECT auth.uid()) AND status = 'pending')
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "videos_delete_own_pending_or_admin" ON public.videos;
CREATE POLICY "videos_delete_own_pending_or_admin"
  ON public.videos FOR DELETE TO authenticated
  USING (
    (uploader_id = (SELECT auth.uid()) AND status = 'pending')
    OR public.is_admin()
  );

-- video_ratings
DROP POLICY IF EXISTS "video_ratings_insert_own" ON public.video_ratings;
CREATE POLICY "video_ratings_insert_own"
  ON public.video_ratings FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "video_ratings_update_own" ON public.video_ratings;
CREATE POLICY "video_ratings_update_own"
  ON public.video_ratings FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "video_ratings_delete_own_or_admin" ON public.video_ratings;
CREATE POLICY "video_ratings_delete_own_or_admin"
  ON public.video_ratings FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

-- video_access
DROP POLICY IF EXISTS "video_access_select_own_or_admin" ON public.video_access;
CREATE POLICY "video_access_select_own_or_admin"
  ON public.video_access FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "video_access_insert_own_trial" ON public.video_access;
CREATE POLICY "video_access_insert_own_trial"
  ON public.video_access FOR INSERT TO authenticated
  WITH CHECK (
    (user_id = (SELECT auth.uid()) AND via = 'trial')
    OR public.is_admin()
  );

-- playlists & playlist_items
DROP POLICY IF EXISTS "playlists_all_own_or_admin" ON public.playlists;
CREATE POLICY "playlists_all_own_or_admin"
  ON public.playlists FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin())
  WITH CHECK (user_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "playlist_items_all_own_or_admin" ON public.playlist_items;
CREATE POLICY "playlist_items_all_own_or_admin"
  ON public.playlist_items FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.playlists pl
      WHERE pl.id = playlist_items.playlist_id
        AND (pl.user_id = (SELECT auth.uid()) OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.playlists pl
      WHERE pl.id = playlist_items.playlist_id
        AND (pl.user_id = (SELECT auth.uid()) OR public.is_admin())
    )
  );

-- attempts
DROP POLICY IF EXISTS "attempts_select_own_or_admin" ON public.attempts;
CREATE POLICY "attempts_select_own_or_admin"
  ON public.attempts FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

-- credit_wallets & credit_transactions
DROP POLICY IF EXISTS "credit_wallets_select_own_or_admin" ON public.credit_wallets;
CREATE POLICY "credit_wallets_select_own_or_admin"
  ON public.credit_wallets FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "credit_transactions_select_own_or_admin" ON public.credit_transactions;
CREATE POLICY "credit_transactions_select_own_or_admin"
  ON public.credit_transactions FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

-- chat_conversations, chat_messages, assistant_usage
DROP POLICY IF EXISTS "chat_conversations_own_all" ON public.chat_conversations;
CREATE POLICY "chat_conversations_own_all"
  ON public.chat_conversations FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "chat_messages_own_all" ON public.chat_messages;
CREATE POLICY "chat_messages_own_all"
  ON public.chat_messages FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.chat_conversations c
      WHERE c.id = chat_messages.conversation_id
        AND c.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.chat_conversations c
      WHERE c.id = chat_messages.conversation_id
        AND c.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "assistant_usage_own_select" ON public.assistant_usage;
CREATE POLICY "assistant_usage_own_select"
  ON public.assistant_usage FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- gamification tables
DROP POLICY IF EXISTS "user_stats_select_own_or_admin" ON public.user_stats;
CREATE POLICY "user_stats_select_own_or_admin"
  ON public.user_stats FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "xp_events_select_own_or_admin" ON public.xp_events;
CREATE POLICY "xp_events_select_own_or_admin"
  ON public.xp_events FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "user_badges_select_own_or_admin" ON public.user_badges;
CREATE POLICY "user_badges_select_own_or_admin"
  ON public.user_badges FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

-- certificates & video_views & explanation_ai_feedback
DROP POLICY IF EXISTS "certificates_select_own_or_admin" ON public.certificates;
CREATE POLICY "certificates_select_own_or_admin"
  ON public.certificates FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "video_views_select_owner_or_admin" ON public.video_views;
CREATE POLICY "video_views_select_owner_or_admin"
  ON public.video_views FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.videos v
      WHERE v.id = video_views.video_id
        AND v.uploader_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "ai_feedback_select_learner_after_scoring" ON public.explanation_ai_feedback;
CREATE POLICY "ai_feedback_select_learner_after_scoring"
  ON public.explanation_ai_feedback FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.attempts a
      WHERE a.id = explanation_ai_feedback.attempt_id
        AND a.user_id = (SELECT auth.uid())
        AND a.status IN ('passed', 'failed')
    )
  );

-- Drop superseded policy names so only one clean initPlan policy exists per action
DROP POLICY IF EXISTS "videos_select_approved_or_own_or_admin" ON public.videos;
DROP POLICY IF EXISTS "videos_insert_contributor_pending_or_admin" ON public.videos;
DROP POLICY IF EXISTS "video_ratings_delete_own" ON public.video_ratings;
DROP POLICY IF EXISTS "video_access_insert_own_trial_or_admin" ON public.video_access;
DROP POLICY IF EXISTS "playlists_own_or_admin" ON public.playlists;
DROP POLICY IF EXISTS "playlist_items_own_or_admin" ON public.playlist_items;
DROP POLICY IF EXISTS "assistant_usage_select_own" ON public.assistant_usage;

-- Remaining policies upgraded to (SELECT auth.uid())
DROP POLICY IF EXISTS "profiles_insert_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_insert_own_or_admin"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "video_ratings_select_own_or_admin" ON public.video_ratings;
CREATE POLICY "video_ratings_select_own_or_admin"
  ON public.video_ratings FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "video_reviews_select_admin_or_uploader" ON public.video_reviews;
CREATE POLICY "video_reviews_select_admin_or_uploader"
  ON public.video_reviews FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.videos v
      WHERE v.id = video_reviews.video_id AND v.uploader_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "badges_select_auth" ON public.badges;
CREATE POLICY "badges_select_auth"
  ON public.badges FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL);

DROP POLICY IF EXISTS "tests_select_auth" ON public.tests;
CREATE POLICY "tests_select_auth"
  ON public.tests FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL);

DROP POLICY IF EXISTS "credit_rules_select_auth" ON public.credit_rules;
CREATE POLICY "credit_rules_select_auth"
  ON public.credit_rules FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL);

DROP POLICY IF EXISTS "xp_rules_select_auth" ON public.xp_rules;
CREATE POLICY "xp_rules_select_auth"
  ON public.xp_rules FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL);

-- Single-query question count per test (eliminates N+1 RPC waterfall on /tests)
CREATE OR REPLACE FUNCTION public.get_test_question_counts()
RETURNS TABLE(test_id UUID, question_count INTEGER)
LANGUAGE SQL
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT q.test_id, COUNT(*)::INTEGER AS question_count
  FROM public.questions q
  GROUP BY q.test_id;
$$;

REVOKE ALL ON FUNCTION public.get_test_question_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_test_question_counts() TO authenticated;

ANALYZE public.videos;
ANALYZE public.video_ratings;
ANALYZE public.video_access;
ANALYZE public.attempts;
ANALYZE public.credit_transactions;
ANALYZE public.categories;
