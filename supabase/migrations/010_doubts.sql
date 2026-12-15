-- ============================================================================
-- SkillExchange v2 — Stage 4: Doubt Bounty System
-- Migration: 010_doubts.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.doubts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 6 AND char_length(title) <= 180),
  body TEXT NOT NULL CHECK (char_length(trim(body)) >= 10 AND char_length(body) <= 4000),
  bounty INTEGER NOT NULL CHECK (bounty > 0),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'answered', 'resolved', 'expired', 'cancelled')),
  accepted_answer_id UUID,
  escrow_id UUID REFERENCES public.credit_escrows(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  expiring_notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.doubt_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doubt_id UUID NOT NULL REFERENCES public.doubts(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(trim(body)) >= 10 AND char_length(body) <= 5000),
  votes_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'doubts_accepted_answer_fk') THEN
    ALTER TABLE public.doubts
      ADD CONSTRAINT doubts_accepted_answer_fk
      FOREIGN KEY (accepted_answer_id) REFERENCES public.doubt_answers(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.doubt_votes (
  answer_id UUID NOT NULL REFERENCES public.doubt_answers(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  value SMALLINT NOT NULL CHECK (value IN (1, -1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (answer_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.doubt_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doubt_id UUID NOT NULL REFERENCES public.doubts(id) ON DELETE CASCADE,
  answer_id UUID REFERENCES public.doubt_answers(id) ON DELETE SET NULL,
  reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) >= 5 AND char_length(reason) <= 1000),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_doubts_status_created ON public.doubts(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_doubts_asker ON public.doubts(asker_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_doubts_category ON public.doubts(category_id);
CREATE INDEX IF NOT EXISTS idx_doubts_bounty ON public.doubts(bounty DESC);
CREATE INDEX IF NOT EXISTS idx_doubts_expires ON public.doubts(expires_at) WHERE status IN ('open', 'answered');
CREATE INDEX IF NOT EXISTS idx_doubt_answers_doubt ON public.doubt_answers(doubt_id, votes_count DESC, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_doubt_answers_author_recent ON public.doubt_answers(author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_doubt_reports_status ON public.doubt_reports(status, created_at DESC);

-- RLS (no direct client writes on any table — all mutations through SECURITY DEFINER RPCs)
ALTER TABLE public.doubts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doubt_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doubt_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doubt_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Doubts readable by authenticated" ON public.doubts;
CREATE POLICY "Doubts readable by authenticated"
  ON public.doubts FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Doubt answers readable by authenticated" ON public.doubt_answers;
CREATE POLICY "Doubt answers readable by authenticated"
  ON public.doubt_answers FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Doubt votes readable by authenticated" ON public.doubt_votes;
CREATE POLICY "Doubt votes readable by authenticated"
  ON public.doubt_votes FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Doubt reports read own or admin" ON public.doubt_reports;
CREATE POLICY "Doubt reports read own or admin"
  ON public.doubt_reports FOR SELECT TO authenticated
  USING (reporter_id = (SELECT auth.uid()) OR public.is_admin());

-- ============================================================================
-- SECURITY DEFINER RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.post_doubt(
  p_category_id UUID,
  p_title TEXT,
  p_body TEXT,
  p_bounty INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_min INTEGER := public.get_credit_rule('bounty_min', 5)::INTEGER;
  v_max INTEGER := public.get_credit_rule('bounty_max', 200)::INTEGER;
  v_days INTEGER := GREATEST(1, public.get_credit_rule('bounty_expiry_days', 7)::INTEGER);
  v_doubt_id UUID;
  v_escrow_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_bounty IS NULL OR p_bounty < v_min OR p_bounty > v_max THEN
    RAISE EXCEPTION 'Bounty must be between % and % credits.', v_min, v_max
      USING ERRCODE = 'check_violation';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.categories WHERE id = p_category_id) THEN
    RAISE EXCEPTION 'Selected category does not exist.' USING ERRCODE = 'foreign_key_violation';
  END IF;

  INSERT INTO public.doubts (asker_id, category_id, title, body, bounty, status, expires_at)
  VALUES (
    v_uid,
    p_category_id,
    trim(p_title),
    trim(p_body),
    p_bounty,
    'open',
    NOW() + make_interval(days => v_days)
  )
  RETURNING id INTO v_doubt_id;

  v_escrow_id := public.hold_credits('doubt', v_doubt_id, v_uid, NULL, p_bounty);

  UPDATE public.doubts
  SET escrow_id = v_escrow_id
  WHERE id = v_doubt_id;

  RETURN jsonb_build_object(
    'doubt_id', v_doubt_id,
    'escrow_id', v_escrow_id,
    'bounty', p_bounty
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.answer_doubt(
  p_doubt_id UUID,
  p_body TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_doubt RECORD;
  v_recent_count INTEGER;
  v_answer_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT public.is_contributor_or_admin() THEN
    RAISE EXCEPTION 'Only verified contributors can answer doubts. Pass a skill test to unlock.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_doubt
  FROM public.doubts
  WHERE id = p_doubt_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Doubt not found.' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_doubt.asker_id = v_uid THEN
    RAISE EXCEPTION 'You cannot answer your own doubt.' USING ERRCODE = 'check_violation';
  END IF;

  IF v_doubt.status NOT IN ('open', 'answered') OR v_doubt.expires_at <= NOW() THEN
    RAISE EXCEPTION 'This doubt is no longer accepting answers.' USING ERRCODE = 'check_violation';
  END IF;

  -- Rate limit: max 10 answers per hour
  SELECT COUNT(*) INTO v_recent_count
  FROM public.doubt_answers
  WHERE author_id = v_uid AND created_at > NOW() - INTERVAL '1 hour';

  IF v_recent_count >= 10 THEN
    RAISE EXCEPTION 'Answer rate limit reached (max 10 per hour). Please try again later.'
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.doubt_answers (doubt_id, author_id, body)
  VALUES (p_doubt_id, v_uid, trim(p_body))
  RETURNING id INTO v_answer_id;

  UPDATE public.doubts
  SET status = 'answered', updated_at = NOW()
  WHERE id = p_doubt_id AND status = 'open';

  PERFORM public.notify_user(
    v_doubt.asker_id,
    'doubt_answered',
    'New answer on your doubt',
    'A contributor answered: ' || left(v_doubt.title, 80),
    '/doubts/' || p_doubt_id::TEXT
  );

  RETURN jsonb_build_object('answer_id', v_answer_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_answer(
  p_doubt_id UUID,
  p_answer_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_doubt RECORD;
  v_answer RECORD;
  v_rel JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_doubt
  FROM public.doubts
  WHERE id = p_doubt_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Doubt not found.' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_doubt.asker_id <> v_uid THEN
    RAISE EXCEPTION 'Only the asker can accept an answer.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_doubt.status = 'resolved' THEN
    RAISE EXCEPTION 'An answer has already been accepted for this doubt.' USING ERRCODE = 'check_violation';
  END IF;

  IF v_doubt.status NOT IN ('open', 'answered') OR v_doubt.expires_at <= NOW() THEN
    RAISE EXCEPTION 'This doubt has expired or been closed and can no longer be accepted.'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_answer
  FROM public.doubt_answers
  WHERE id = p_answer_id AND doubt_id = p_doubt_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Answer does not belong to this doubt.' USING ERRCODE = 'no_data_found';
  END IF;

  UPDATE public.doubts
  SET status = 'resolved',
      accepted_answer_id = v_answer.id,
      updated_at = NOW()
  WHERE id = p_doubt_id;

  v_rel := public.release_escrow(v_doubt.escrow_id, v_answer.author_id, 100, 'bounty_payout');

  PERFORM public.notify_user(
    v_answer.author_id,
    'bounty_accepted',
    'Your answer was accepted!',
    'You earned +' || v_doubt.bounty::TEXT || ' credits for solving: ' || left(v_doubt.title, 70),
    '/doubts/' || p_doubt_id::TEXT
  );

  RETURN jsonb_build_object(
    'doubt_id', p_doubt_id,
    'accepted_answer_id', v_answer.id,
    'payout', v_doubt.bounty,
    'escrow', v_rel
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_doubt(p_doubt_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_doubt RECORD;
  v_ans_cnt INTEGER;
  v_ref JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_doubt
  FROM public.doubts
  WHERE id = p_doubt_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Doubt not found.' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_doubt.asker_id <> v_uid THEN
    RAISE EXCEPTION 'Only the asker can cancel this doubt.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_doubt.status = 'cancelled' THEN
    RETURN jsonb_build_object('doubt_id', p_doubt_id, 'status', 'cancelled', 'already_cancelled', TRUE);
  END IF;

  IF v_doubt.status <> 'open' THEN
    RAISE EXCEPTION 'Only open doubts with zero answers can be cancelled.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT COUNT(*) INTO v_ans_cnt FROM public.doubt_answers WHERE doubt_id = p_doubt_id;
  IF v_ans_cnt > 0 THEN
    RAISE EXCEPTION 'Cannot cancel a doubt once answers have been submitted.' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.doubts
  SET status = 'cancelled', updated_at = NOW()
  WHERE id = p_doubt_id;

  v_ref := public.refund_escrow(v_doubt.escrow_id);

  PERFORM public.notify_user(
    v_uid,
    'bounty_refunded',
    'Doubt cancelled & refunded',
    '+' || v_doubt.bounty::TEXT || ' credits returned to your wallet.',
    '/wallet'
  );

  RETURN jsonb_build_object('doubt_id', p_doubt_id, 'status', 'cancelled', 'refund', v_ref);
END;
$$;

CREATE OR REPLACE FUNCTION public.vote_answer(
  p_answer_id UUID,
  p_value SMALLINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ans RECORD;
  v_existing SMALLINT;
  v_new_total INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_value NOT IN (1, -1) THEN
    RAISE EXCEPTION 'Vote value must be 1 or -1.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_ans FROM public.doubt_answers WHERE id = p_answer_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Answer not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_ans.author_id = v_uid THEN
    RAISE EXCEPTION 'You cannot vote on your own answer.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT value INTO v_existing
  FROM public.doubt_votes
  WHERE answer_id = p_answer_id AND user_id = v_uid;

  IF v_existing = p_value THEN
    DELETE FROM public.doubt_votes WHERE answer_id = p_answer_id AND user_id = v_uid;
  ELSIF v_existing IS NOT NULL THEN
    UPDATE public.doubt_votes SET value = p_value WHERE answer_id = p_answer_id AND user_id = v_uid;
  ELSE
    INSERT INTO public.doubt_votes (answer_id, user_id, value) VALUES (p_answer_id, v_uid, p_value);
  END IF;

  SELECT COALESCE(SUM(value), 0)::INTEGER INTO v_new_total
  FROM public.doubt_votes WHERE answer_id = p_answer_id;

  UPDATE public.doubt_answers SET votes_count = v_new_total WHERE id = p_answer_id;

  RETURN jsonb_build_object('answer_id', p_answer_id, 'votes_count', v_new_total);
END;
$$;

CREATE OR REPLACE FUNCTION public.report_doubt(
  p_doubt_id UUID,
  p_answer_id UUID DEFAULT NULL,
  p_reason TEXT DEFAULT ''
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO public.doubt_reports (doubt_id, answer_id, reporter_id, reason)
  VALUES (p_doubt_id, p_answer_id, v_uid, trim(p_reason))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_resolve_doubt(
  p_doubt_id UUID,
  p_action TEXT,
  p_answer_id UUID DEFAULT NULL,
  p_note TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_doubt RECORD;
  v_ans RECORD;
  v_res JSONB := '{}'::jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_doubt FROM public.doubts WHERE id = p_doubt_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Doubt not found.' USING ERRCODE = 'no_data_found';
  END IF;

  IF p_action = 'refund' THEN
    IF v_doubt.status IN ('open', 'answered') THEN
      UPDATE public.doubts SET status = 'cancelled', updated_at = NOW() WHERE id = p_doubt_id;
      v_res := public.refund_escrow(v_doubt.escrow_id);
      PERFORM public.notify_user(v_doubt.asker_id, 'bounty_refunded', 'Doubt refunded by admin', COALESCE(p_note, ''), '/doubts/' || p_doubt_id::TEXT);
    END IF;
  ELSIF p_action = 'accept_answer' THEN
    IF p_answer_id IS NULL THEN
      RAISE EXCEPTION 'Answer ID required.' USING ERRCODE = 'check_violation';
    END IF;
    SELECT * INTO v_ans FROM public.doubt_answers WHERE id = p_answer_id AND doubt_id = p_doubt_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Answer not found for this doubt.' USING ERRCODE = 'no_data_found';
    END IF;
    IF v_doubt.status IN ('open', 'answered') THEN
      UPDATE public.doubts
      SET status = 'resolved', accepted_answer_id = v_ans.id, updated_at = NOW()
      WHERE id = p_doubt_id;
      v_res := public.release_escrow(v_doubt.escrow_id, v_ans.author_id, 100, 'bounty_payout');
      PERFORM public.notify_user(v_ans.author_id, 'bounty_accepted', 'Bounty awarded by admin', '+' || v_doubt.bounty::TEXT || ' credits', '/doubts/' || p_doubt_id::TEXT);
    END IF;
  ELSIF p_action = 'dismiss_reports' THEN
    UPDATE public.doubt_reports
    SET status = 'dismissed', admin_note = p_note, resolved_at = NOW()
    WHERE doubt_id = p_doubt_id AND status = 'open';
    RETURN jsonb_build_object('action', 'dismiss_reports');
  ELSE
    RAISE EXCEPTION 'Invalid action.' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.doubt_reports
  SET status = 'resolved', admin_note = p_note, resolved_at = NOW()
  WHERE doubt_id = p_doubt_id AND status = 'open';

  RETURN jsonb_build_object('doubt_id', p_doubt_id, 'action', p_action, 'escrow', v_res);
END;
$$;

-- Maintenance routine called by run_maintenance()
CREATE OR REPLACE FUNCTION public.maintain_doubts()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rec RECORD;
  v_best RECORD;
  v_refunded INTEGER := 0;
  v_auto_accepted INTEGER := 0;
  v_warned INTEGER := 0;
BEGIN
  -- 1. Expiring soon reminders (within 24h)
  FOR v_rec IN
    SELECT id, asker_id, title
    FROM public.doubts
    WHERE status IN ('open', 'answered')
      AND expiring_notified_at IS NULL
      AND expires_at > NOW()
      AND expires_at <= NOW() + INTERVAL '24 hours'
  LOOP
    UPDATE public.doubts SET expiring_notified_at = NOW() WHERE id = v_rec.id;
    PERFORM public.notify_user(
      v_rec.asker_id,
      'bounty_expiring',
      'Your doubt expires within 24 hours',
      'Review answers or accept the best solution for: ' || left(v_rec.title, 70),
      '/doubts/' || v_rec.id::TEXT
    );
    v_warned := v_warned + 1;
  END LOOP;

  -- 2. Process expired doubts
  FOR v_rec IN
    SELECT *
    FROM public.doubts
    WHERE status IN ('open', 'answered')
      AND expires_at <= NOW()
    FOR UPDATE SKIP LOCKED
  LOOP
    SELECT * INTO v_best
    FROM public.doubt_answers
    WHERE doubt_id = v_rec.id
    ORDER BY votes_count DESC, created_at ASC
    LIMIT 1;

    IF NOT FOUND THEN
      UPDATE public.doubts SET status = 'expired', updated_at = NOW() WHERE id = v_rec.id;
      PERFORM public.refund_escrow(v_rec.escrow_id);
      PERFORM public.notify_user(
        v_rec.asker_id,
        'bounty_refunded',
        'Doubt expired — bounty refunded',
        'No answers received in time. +' || v_rec.bounty::TEXT || ' credits returned.',
        '/doubts/' || v_rec.id::TEXT
      );
      v_refunded := v_refunded + 1;
    ELSE
      UPDATE public.doubts
      SET status = 'resolved', accepted_answer_id = v_best.id, updated_at = NOW()
      WHERE id = v_rec.id;
      PERFORM public.release_escrow(v_rec.escrow_id, v_best.author_id, 100, 'bounty_payout');
      PERFORM public.notify_user(
        v_best.author_id,
        'bounty_accepted',
        'Top-voted answer auto-accepted!',
        'You earned +' || v_rec.bounty::TEXT || ' credits on: ' || left(v_rec.title, 70),
        '/doubts/' || v_rec.id::TEXT
      );
      PERFORM public.notify_user(
        v_rec.asker_id,
        'bounty_accepted',
        'Doubt auto-resolved at expiry',
        'Top-voted answer was accepted automatically.',
        '/doubts/' || v_rec.id::TEXT
      );
      v_auto_accepted := v_auto_accepted + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'warned', v_warned,
    'refunded', v_refunded,
    'auto_accepted', v_auto_accepted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.maintain_doubts() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.post_doubt(UUID, TEXT, TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.answer_doubt(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_answer(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_doubt(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.vote_answer(UUID, SMALLINT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.report_doubt(UUID, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_resolve_doubt(UUID, TEXT, UUID, TEXT) TO authenticated;
