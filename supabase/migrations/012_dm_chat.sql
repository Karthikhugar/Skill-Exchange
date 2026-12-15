-- ============================================================================
-- SkillExchange v2 — Stage 6: Contributor-Learner Paid Chat (Realtime + Escrow)
-- Migration: 012_dm_chat.sql
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS accepting_chats BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS public.dm_threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  contributor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (learner_id, contributor_id),
  CHECK (learner_id <> contributor_id)
);

CREATE TABLE IF NOT EXISTS public.dm_passes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES public.dm_threads(id) ON DELETE CASCADE,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  escrow_id UUID REFERENCES public.credit_escrows(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending_reply'
    CHECK (status IN ('pending_reply', 'active', 'expired', 'refunded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dm_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES public.dm_threads(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(trim(body)) >= 1 AND char_length(body) <= 2000),
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dm_blocks (
  blocker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE TABLE IF NOT EXISTS public.dm_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES public.dm_threads(id) ON DELETE CASCADE,
  reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) >= 5 AND char_length(reason) <= 1000),
  snapshot_messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_dm_threads_learner ON public.dm_threads(learner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_dm_threads_contributor ON public.dm_threads(contributor_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_dm_passes_thread_status ON public.dm_passes(thread_id, status, expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_dm_messages_thread_created ON public.dm_messages(thread_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_dm_messages_sender_recent ON public.dm_messages(sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dm_messages_unread ON public.dm_messages(thread_id) WHERE read_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_dm_reports_thread ON public.dm_reports(thread_id);
CREATE INDEX IF NOT EXISTS idx_dm_reports_status ON public.dm_reports(status, created_at DESC);

-- Enable RLS on all 5 tables
ALTER TABLE public.dm_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dm_passes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dm_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dm_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dm_reports ENABLE ROW LEVEL SECURITY;

-- Helper: true if thread has at least one report (so admin reads ONLY reported threads)
CREATE OR REPLACE FUNCTION public.is_reported_dm_thread(p_thread_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.dm_reports r WHERE r.thread_id = p_thread_id
  );
$$;

DROP POLICY IF EXISTS "DM threads participant or reported admin" ON public.dm_threads;
CREATE POLICY "DM threads participant or reported admin"
  ON public.dm_threads FOR SELECT TO authenticated
  USING (
    learner_id = (SELECT auth.uid())
    OR contributor_id = (SELECT auth.uid())
    OR (public.is_admin() AND public.is_reported_dm_thread(id))
  );

DROP POLICY IF EXISTS "DM passes participant or reported admin" ON public.dm_passes;
CREATE POLICY "DM passes participant or reported admin"
  ON public.dm_passes FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.dm_threads t
      WHERE t.id = dm_passes.thread_id
        AND (
          t.learner_id = (SELECT auth.uid())
          OR t.contributor_id = (SELECT auth.uid())
          OR (public.is_admin() AND public.is_reported_dm_thread(t.id))
        )
    )
  );

DROP POLICY IF EXISTS "DM messages participant or reported admin" ON public.dm_messages;
CREATE POLICY "DM messages participant or reported admin"
  ON public.dm_messages FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.dm_threads t
      WHERE t.id = dm_messages.thread_id
        AND (
          t.learner_id = (SELECT auth.uid())
          OR t.contributor_id = (SELECT auth.uid())
          OR (public.is_admin() AND public.is_reported_dm_thread(t.id))
        )
    )
  );

DROP POLICY IF EXISTS "DM blocks read own or admin" ON public.dm_blocks;
CREATE POLICY "DM blocks read own or admin"
  ON public.dm_blocks FOR SELECT TO authenticated
  USING (
    blocker_id = (SELECT auth.uid())
    OR blocked_id = (SELECT auth.uid())
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "DM reports read own or admin" ON public.dm_reports;
CREATE POLICY "DM reports read own or admin"
  ON public.dm_reports FOR SELECT TO authenticated
  USING (
    reporter_id = (SELECT auth.uid())
    OR public.is_admin()
  );

-- Add dm_messages & dm_passes to Realtime publication
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'dm_messages'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.dm_messages;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'dm_passes'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.dm_passes;
    END IF;
  END IF;
END $$;

-- ============================================================================
-- SECURITY DEFINER RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.unlock_chat(p_contributor_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_caller_role public.user_role;
  v_target RECORD;
  v_cost INTEGER := GREATEST(1, public.get_credit_rule('chat_pass_cost', 100)::INTEGER);
  v_days INTEGER := GREATEST(1, public.get_credit_rule('chat_pass_days', 30)::INTEGER);
  v_thread_id UUID;
  v_pass_id UUID;
  v_escrow_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_uid = p_contributor_id THEN
    RAISE EXCEPTION 'You cannot start a chat with yourself.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_uid;
  IF v_caller_role <> 'learner' THEN
    RAISE EXCEPTION 'Only learners can purchase and initiate contributor chat passes.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT id, role, accepting_chats, full_name INTO v_target
  FROM public.profiles WHERE id = p_contributor_id;

  IF NOT FOUND OR v_target.role NOT IN ('contributor', 'admin') THEN
    RAISE EXCEPTION 'Selected user is not a verified contributor.' USING ERRCODE = 'check_violation';
  END IF;

  IF NOT COALESCE(v_target.accepting_chats, TRUE) THEN
    RAISE EXCEPTION 'This contributor is currently not accepting new chats.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.dm_blocks
    WHERE (blocker_id = v_uid AND blocked_id = p_contributor_id)
       OR (blocker_id = p_contributor_id AND blocked_id = v_uid)
  ) THEN
    RAISE EXCEPTION 'Cannot start chat because one user has blocked the other.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Upsert thread
  INSERT INTO public.dm_threads (learner_id, contributor_id)
  VALUES (v_uid, p_contributor_id)
  ON CONFLICT (learner_id, contributor_id) DO UPDATE SET updated_at = NOW()
  RETURNING id INTO v_thread_id;

  -- Lock thread & prevent double-charging when an active pass already exists
  PERFORM 1 FROM public.dm_threads WHERE id = v_thread_id FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM public.dm_passes
    WHERE thread_id = v_thread_id
      AND status IN ('pending_reply', 'active')
      AND expires_at > NOW()
  ) THEN
    RAISE EXCEPTION 'You already have an active chat pass with this contributor.'
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.dm_passes (thread_id, starts_at, expires_at, status)
  VALUES (v_thread_id, NOW(), NOW() + make_interval(days => v_days), 'pending_reply')
  RETURNING id INTO v_pass_id;

  v_escrow_id := public.hold_credits('chat_pass', v_pass_id, v_uid, p_contributor_id, v_cost);

  UPDATE public.dm_passes SET escrow_id = v_escrow_id WHERE id = v_pass_id;

  PERFORM public.notify_user(
    p_contributor_id,
    'chat_pass_unlocked',
    'New learner chat pass unlocked',
    'Reply within ' || public.get_credit_rule('chat_reply_deadline_hours', 72)::INTEGER::TEXT || 'h to activate pass & receive payout.',
    '/messages?thread=' || v_thread_id::TEXT
  );

  RETURN jsonb_build_object(
    'thread_id', v_thread_id,
    'pass_id', v_pass_id,
    'escrow_id', v_escrow_id,
    'cost', v_cost,
    'days', v_days
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.send_dm_message(
  p_thread_id UUID,
  p_body TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_body TEXT := trim(COALESCE(p_body, ''));
  v_thread RECORD;
  v_pass RECORD;
  v_other_id UUID;
  v_recent_cnt INTEGER;
  v_msg_id UUID;
  v_payout_pct NUMERIC := public.get_credit_rule('chat_payout_pct', 70);
  v_released BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF char_length(v_body) < 1 OR char_length(v_body) > 2000 THEN
    RAISE EXCEPTION 'Message must be between 1 and 2000 characters.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_thread FROM public.dm_threads WHERE id = p_thread_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Chat thread not found.' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_uid <> v_thread.learner_id AND v_uid <> v_thread.contributor_id THEN
    RAISE EXCEPTION 'You are not a participant in this chat.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_other_id := CASE WHEN v_uid = v_thread.learner_id THEN v_thread.contributor_id ELSE v_thread.learner_id END;

  -- Block check
  IF EXISTS (
    SELECT 1 FROM public.dm_blocks
    WHERE (blocker_id = v_uid AND blocked_id = v_other_id)
       OR (blocker_id = v_other_id AND blocked_id = v_uid)
  ) THEN
    RAISE EXCEPTION 'Messaging is disabled because one participant blocked the other.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Enforce active non-expired pass at the DB level
  SELECT * INTO v_pass
  FROM public.dm_passes
  WHERE thread_id = p_thread_id
    AND status IN ('pending_reply', 'active')
    AND expires_at > NOW()
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active chat pass required to send messages. Renew pass to continue.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Rate limit: max 30 messages per minute
  SELECT COUNT(*) INTO v_recent_cnt
  FROM public.dm_messages
  WHERE sender_id = v_uid AND created_at > NOW() - INTERVAL '1 minute';

  IF v_recent_cnt >= 30 THEN
    RAISE EXCEPTION 'Rate limit exceeded (max 30 messages per minute).' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.dm_messages (thread_id, sender_id, body)
  VALUES (p_thread_id, v_uid, v_body)
  RETURNING id INTO v_msg_id;

  UPDATE public.dm_threads SET updated_at = NOW() WHERE id = p_thread_id;

  -- First contributor reply activates pass & releases chat_payout_pct to contributor!
  IF v_uid = v_thread.contributor_id AND v_pass.status = 'pending_reply' THEN
    UPDATE public.dm_passes SET status = 'active' WHERE id = v_pass.id;
    PERFORM public.release_escrow(v_pass.escrow_id, v_thread.contributor_id, v_payout_pct, 'chat_payout');
    v_released := TRUE;
    PERFORM public.notify_user(
      v_thread.contributor_id,
      'chat_payout_released',
      'Chat pass activated & paid',
      'Your ' || v_payout_pct::INTEGER::TEXT || '% chat pass payout was released to your wallet.',
      '/wallet'
    );
  END IF;

  RETURN jsonb_build_object(
    'message_id', v_msg_id,
    'pass_activated', v_released
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_dm_read(p_thread_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cnt INTEGER;
BEGIN
  IF v_uid IS NULL THEN RETURN 0; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.dm_threads
    WHERE id = p_thread_id AND (learner_id = v_uid OR contributor_id = v_uid)
  ) THEN
    RAISE EXCEPTION 'Not authorized.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.dm_messages
  SET read_at = NOW()
  WHERE thread_id = p_thread_id
    AND sender_id <> v_uid
    AND read_at IS NULL;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  RETURN v_cnt;
END;
$$;

CREATE OR REPLACE FUNCTION public.block_dm_user(p_other_user_id UUID, p_block BOOLEAN DEFAULT TRUE)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_block THEN
    INSERT INTO public.dm_blocks (blocker_id, blocked_id)
    VALUES (v_uid, p_other_user_id)
    ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.dm_blocks
    WHERE blocker_id = v_uid AND blocked_id = p_other_user_id;
  END IF;
  RETURN jsonb_build_object('blocked', p_block);
END;
$$;

CREATE OR REPLACE FUNCTION public.report_dm_thread(p_thread_id UUID, p_reason TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_snapshot JSONB;
  v_rep_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.dm_threads
    WHERE id = p_thread_id AND (learner_id = v_uid OR contributor_id = v_uid)
  ) THEN
    RAISE EXCEPTION 'Only thread participants can report a conversation.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT COALESCE(jsonb_agg(sub ORDER BY sub.created_at ASC), '[]'::jsonb) INTO v_snapshot
  FROM (
    SELECT m.id, m.sender_id, p.full_name AS sender_name, m.body, m.created_at
    FROM public.dm_messages m
    LEFT JOIN public.profiles p ON p.id = m.sender_id
    WHERE m.thread_id = p_thread_id
    ORDER BY m.created_at DESC
    LIMIT 20
  ) sub;

  INSERT INTO public.dm_reports (thread_id, reporter_id, reason, snapshot_messages)
  VALUES (p_thread_id, v_uid, trim(p_reason), v_snapshot)
  RETURNING id INTO v_rep_id;

  RETURN v_rep_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_accepting_chats(p_accepting BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.profiles SET accepting_chats = COALESCE(p_accepting, TRUE) WHERE id = auth.uid();
  RETURN COALESCE(p_accepting, TRUE);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_resolve_dm_report(
  p_report_id UUID,
  p_status TEXT,
  p_note TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_status NOT IN ('reviewed', 'dismissed') THEN
    RAISE EXCEPTION 'Status must be reviewed or dismissed.' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.dm_reports
  SET status = p_status, admin_note = p_note, resolved_at = NOW()
  WHERE id = p_report_id;

  RETURN jsonb_build_object('report_id', p_report_id, 'status', p_status);
END;
$$;

-- Maintenance routine called by run_maintenance()
CREATE OR REPLACE FUNCTION public.maintain_dm_passes()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deadline_hours INTEGER := GREATEST(1, public.get_credit_rule('chat_reply_deadline_hours', 72)::INTEGER);
  v_rec RECORD;
  v_refunded INTEGER := 0;
  v_expired INTEGER := 0;
BEGIN
  -- 1. Refund unreplied passes past deadline
  FOR v_rec IN
    SELECT p.id AS pass_id, p.escrow_id, t.learner_id, t.id AS thread_id
    FROM public.dm_passes p
    JOIN public.dm_threads t ON t.id = p.thread_id
    WHERE p.status = 'pending_reply'
      AND p.created_at + make_interval(hours => v_deadline_hours) <= NOW()
    FOR UPDATE OF p SKIP LOCKED
  LOOP
    UPDATE public.dm_passes SET status = 'refunded' WHERE id = v_rec.pass_id;
    PERFORM public.refund_escrow(v_rec.escrow_id);
    PERFORM public.notify_user(
      v_rec.learner_id,
      'chat_pass_refunded',
      'Chat pass refunded (no reply)',
      'Contributor did not reply within ' || v_deadline_hours::TEXT || 'h. Full refund returned to your wallet.',
      '/wallet'
    );
    v_refunded := v_refunded + 1;
  END LOOP;

  -- 2. Expire active passes past expires_at
  FOR v_rec IN
    SELECT p.id AS pass_id, t.learner_id, t.id AS thread_id
    FROM public.dm_passes p
    JOIN public.dm_threads t ON t.id = p.thread_id
    WHERE p.status = 'active'
      AND p.expires_at <= NOW()
    FOR UPDATE OF p SKIP LOCKED
  LOOP
    UPDATE public.dm_passes SET status = 'expired' WHERE id = v_rec.pass_id;
    PERFORM public.notify_user(
      v_rec.learner_id,
      'chat_pass_expired',
      'Chat pass expired',
      'Your 30-day chat pass ended. History is preserved; renew anytime to continue chatting.',
      '/messages?thread=' || v_rec.thread_id::TEXT
    );
    v_expired := v_expired + 1;
  END LOOP;

  RETURN jsonb_build_object('refunded_unreplied', v_refunded, 'expired', v_expired);
END;
$$;

REVOKE ALL ON FUNCTION public.maintain_dm_passes() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.unlock_chat(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.send_dm_message(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_dm_read(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.block_dm_user(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.report_dm_thread(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_accepting_chats(BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_resolve_dm_report(UUID, TEXT, TEXT) TO authenticated;
