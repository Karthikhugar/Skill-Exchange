-- ============================================================================
-- SkillExchange v2 — Patch 015:
-- 1) Fix mutual RLS recursion between session_slots and session_bookings
-- 2) Privacy-safe get_public_profiles() RPC so non-admins see real names in
--    Messages, Sessions, Doubts, and Referrals (never "User")
-- 3) Notify recipient via notifications (Realtime Bell + toast) on every DM
-- ============================================================================

-- 1. Break mutual RLS recursion between session_slots <-> session_bookings
CREATE OR REPLACE FUNCTION public.is_session_slot_contributor(p_slot_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.session_slots s
    WHERE s.id = p_slot_id AND s.contributor_id = p_user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.is_session_slot_learner(p_slot_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.session_bookings sb
    WHERE sb.slot_id = p_slot_id AND sb.learner_id = p_user_id
  );
$$;

DROP POLICY IF EXISTS "Session slots read open or own or admin" ON public.session_slots;
CREATE POLICY "Session slots read open or own or admin"
  ON public.session_slots
  FOR SELECT
  TO authenticated
  USING (
    status = 'open'
    OR contributor_id = (SELECT auth.uid())
    OR public.is_session_slot_learner(id, (SELECT auth.uid()))
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "Session bookings read participant or admin" ON public.session_bookings;
CREATE POLICY "Session bookings read participant or admin"
  ON public.session_bookings
  FOR SELECT
  TO authenticated
  USING (
    learner_id = (SELECT auth.uid())
    OR public.is_session_slot_contributor(slot_id, (SELECT auth.uid()))
    OR public.is_admin()
  );

-- 2. Privacy-safe public user directory RPC (display name, role, accepting_chats ONLY)
CREATE OR REPLACE FUNCTION public.get_public_profiles(p_ids UUID[] DEFAULT NULL)
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  role public.user_role,
  accepting_chats BOOLEAN
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id,
    COALESCE(NULLIF(trim(p.full_name), ''), 'SkillExchange Member') AS full_name,
    p.role,
    COALESCE(p.accepting_chats, TRUE) AS accepting_chats
  FROM public.profiles p
  WHERE p_ids IS NULL OR p.id = ANY(p_ids)
  ORDER BY p.full_name ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_profiles(UUID[]) TO authenticated;

-- 3. Update send_dm_message() to send a Realtime notification to the recipient on every message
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
  v_sender_name TEXT;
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

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Someone') INTO v_sender_name
  FROM public.profiles WHERE id = v_uid;

  -- Always notify the recipient in real time (triggers Navbar Bell + live toast anywhere in app)
  PERFORM public.notify_user(
    v_other_id,
    'dm_message',
    'New message from ' || v_sender_name,
    left(v_body, 120),
    '/messages?thread=' || p_thread_id::TEXT
  );

  -- First contributor reply activates pass & releases chat_payout_pct to contributor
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
