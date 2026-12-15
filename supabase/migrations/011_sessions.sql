-- ============================================================================
-- SkillExchange v2 — Stage 5: 1:1 Session Booking (Jitsi + btree_gist)
-- Migration: 011_sessions.sql
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS contributor_cancellations INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.session_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contributor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  price_credits INTEGER NOT NULL CHECK (price_credits >= 5 AND price_credits <= 1000),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'booked', 'cancelled')),
  custom_meeting_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_at > start_at),
  CHECK (end_at <= start_at + INTERVAL '4 hours')
);

-- Prevent overlapping non-cancelled slots per contributor at the DB level
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'session_slots_no_overlap_excl') THEN
    ALTER TABLE public.session_slots
      ADD CONSTRAINT session_slots_no_overlap_excl
      EXCLUDE USING gist (
        contributor_id WITH =,
        tstzrange(start_at, end_at, '[)') WITH &&
      ) WHERE (status <> 'cancelled');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.session_bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id UUID NOT NULL UNIQUE REFERENCES public.session_slots(id) ON DELETE CASCADE,
  learner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'booked'
    CHECK (status IN ('booked', 'completed', 'cancelled', 'no_show', 'disputed')),
  escrow_id UUID REFERENCES public.credit_escrows(id) ON DELETE SET NULL,
  meeting_url TEXT NOT NULL,
  rating SMALLINT CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5)),
  review TEXT,
  dispute_reason TEXT,
  admin_note TEXT,
  reminder_sent_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_session_slots_status_start ON public.session_slots(status, start_at ASC);
CREATE INDEX IF NOT EXISTS idx_session_slots_contributor ON public.session_slots(contributor_id, start_at ASC);
CREATE INDEX IF NOT EXISTS idx_session_slots_category ON public.session_slots(category_id);
CREATE INDEX IF NOT EXISTS idx_session_bookings_learner ON public.session_bookings(learner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_session_bookings_status ON public.session_bookings(status);

-- RLS (zero direct client writes; all mutations through SECURITY DEFINER RPCs)
ALTER TABLE public.session_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Session slots read open or own or admin" ON public.session_slots;
CREATE POLICY "Session slots read open or own or admin"
  ON public.session_slots
  FOR SELECT
  TO authenticated
  USING (
    status = 'open'
    OR contributor_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.session_bookings sb
      WHERE sb.slot_id = session_slots.id AND sb.learner_id = (SELECT auth.uid())
    )
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "Session bookings read participant or admin" ON public.session_bookings;
CREATE POLICY "Session bookings read participant or admin"
  ON public.session_bookings
  FOR SELECT
  TO authenticated
  USING (
    learner_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.session_slots s
      WHERE s.id = session_bookings.slot_id AND s.contributor_id = (SELECT auth.uid())
    )
    OR public.is_admin()
  );

-- ============================================================================
-- SECURITY DEFINER RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.create_slots(
  p_category_id UUID,
  p_start_at TIMESTAMPTZ,
  p_duration_min INTEGER,
  p_price_credits INTEGER,
  p_weeks_count INTEGER DEFAULT 1,
  p_custom_meeting_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_weeks INTEGER := GREATEST(1, LEAST(COALESCE(p_weeks_count, 1), 12));
  v_dur INTEGER := COALESCE(p_duration_min, 30);
  v_url TEXT := NULLIF(trim(COALESCE(p_custom_meeting_url, '')), '');
  v_i INTEGER;
  v_s TIMESTAMPTZ;
  v_e TIMESTAMPTZ;
  v_ids UUID[] := '{}';
  v_new_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.is_contributor_or_admin() THEN
    RAISE EXCEPTION 'Only contributors can publish 1:1 session slots.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.videos
    WHERE uploader_id = v_uid AND status = 'approved' AND kind = 'lesson'
  ) AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'You need at least 1 approved lesson video before offering 1:1 sessions.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_dur < 15 OR v_dur > 180 THEN
    RAISE EXCEPTION 'Duration must be between 15 and 180 minutes.' USING ERRCODE = 'check_violation';
  END IF;

  IF p_start_at <= NOW() + INTERVAL '30 minutes' THEN
    RAISE EXCEPTION 'Slots must start at least 30 minutes in the future.' USING ERRCODE = 'check_violation';
  END IF;

  IF v_url IS NOT NULL AND v_url !~ '^https://' THEN
    RAISE EXCEPTION 'Custom meeting link must start with https://' USING ERRCODE = 'check_violation';
  END IF;

  FOR v_i IN 0..(v_weeks - 1) LOOP
    v_s := p_start_at + make_interval(days => v_i * 7);
    v_e := v_s + make_interval(mins => v_dur);

    INSERT INTO public.session_slots (
      contributor_id, category_id, start_at, end_at, price_credits, status, custom_meeting_url
    )
    VALUES (
      v_uid, p_category_id, v_s, v_e, p_price_credits, 'open', v_url
    )
    RETURNING id INTO v_new_id;

    v_ids := v_ids || v_new_id;
  END LOOP;

  RETURN jsonb_build_object('created_count', array_length(v_ids, 1), 'slot_ids', v_ids);
EXCEPTION
  WHEN exclusion_violation THEN
    RAISE EXCEPTION 'Slot overlaps with an existing availability window.' USING ERRCODE = 'exclusion_violation';
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_open_slot(p_slot_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_slot RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_slot FROM public.session_slots WHERE id = p_slot_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Slot not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_slot.contributor_id <> v_uid AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not authorized to cancel this slot.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_slot.status <> 'open' THEN
    RAISE EXCEPTION 'Only open unbooked slots can be cancelled directly.' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.session_slots SET status = 'cancelled' WHERE id = p_slot_id;
  RETURN jsonb_build_object('slot_id', p_slot_id, 'status', 'cancelled');
END;
$$;

CREATE OR REPLACE FUNCTION public.book_slot(p_slot_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_slot RECORD;
  v_min_notice NUMERIC := public.get_credit_rule('session_min_notice_hours', 2);
  v_booking_id UUID;
  v_escrow_id UUID;
  v_meeting_url TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_slot
  FROM public.session_slots
  WHERE id = p_slot_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session slot not found.' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_slot.status <> 'open' THEN
    RAISE EXCEPTION 'This slot is no longer available.' USING ERRCODE = 'check_violation';
  END IF;

  IF v_slot.contributor_id = v_uid THEN
    RAISE EXCEPTION 'You cannot book your own session slot.' USING ERRCODE = 'check_violation';
  END IF;

  IF v_slot.start_at < NOW() + make_interval(hours => v_min_notice::INTEGER) THEN
    RAISE EXCEPTION 'Sessions must be booked at least % hours before start time.', v_min_notice::INTEGER
      USING ERRCODE = 'check_violation';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.videos
    WHERE uploader_id = v_slot.contributor_id AND status = 'approved' AND kind = 'lesson'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = v_slot.contributor_id AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Contributor must have at least 1 approved video to host sessions.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_meeting_url := COALESCE(
    v_slot.custom_meeting_url,
    'https://meet.jit.si/SkillExchange-' || substr(replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', ''), 1, 24)
  );

  INSERT INTO public.session_bookings (slot_id, learner_id, status, meeting_url)
  VALUES (p_slot_id, v_uid, 'booked', v_meeting_url)
  RETURNING id INTO v_booking_id;

  v_escrow_id := public.hold_credits('session', v_booking_id, v_uid, v_slot.contributor_id, v_slot.price_credits);

  UPDATE public.session_bookings SET escrow_id = v_escrow_id WHERE id = v_booking_id;
  UPDATE public.session_slots SET status = 'booked' WHERE id = p_slot_id;

  PERFORM public.notify_user(
    v_slot.contributor_id,
    'session_booked',
    'New 1:1 session booked',
    'A learner booked your slot (' || v_slot.price_credits::TEXT || ' credits held in escrow).',
    '/sessions?tab=my'
  );
  PERFORM public.notify_user(
    v_uid,
    'session_booked',
    '1:1 session confirmed',
    'Your Jitsi meeting link is ready in My Sessions.',
    '/sessions?tab=my'
  );

  RETURN jsonb_build_object(
    'booking_id', v_booking_id,
    'escrow_id', v_escrow_id,
    'meeting_url', v_meeting_url,
    'price_credits', v_slot.price_credits
  );
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'This slot was just booked by someone else.' USING ERRCODE = 'unique_violation';
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_booking(p_booking_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_booking RECORD;
  v_slot RECORD;
  v_free_hours NUMERIC := public.get_credit_rule('session_free_cancel_hours', 24);
  v_payout_pct NUMERIC := public.get_credit_rule('session_payout_pct', 90);
  v_res JSONB;
  v_refunded BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_booking FROM public.session_bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_booking.status <> 'booked' THEN
    RAISE EXCEPTION 'Only active booked sessions can be cancelled.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_slot FROM public.session_slots WHERE id = v_booking.slot_id FOR UPDATE;

  IF v_uid = v_booking.learner_id THEN
    UPDATE public.session_bookings SET status = 'cancelled' WHERE id = p_booking_id;
    -- Learner free cancel window check
    IF v_slot.start_at >= NOW() + make_interval(hours => v_free_hours::INTEGER) THEN
      v_res := public.refund_escrow(v_booking.escrow_id);
      v_refunded := TRUE;
      IF v_slot.start_at > NOW() THEN
        UPDATE public.session_slots SET status = 'open' WHERE id = v_slot.id;
      END IF;
      PERFORM public.notify_user(v_slot.contributor_id, 'session_cancelled', 'Learner cancelled session', 'Slot reopened after learner cancelled within free window.', '/sessions?tab=my');
    ELSE
      -- Late cancellation: no refund; contributor compensated
      v_res := public.release_escrow(v_booking.escrow_id, v_slot.contributor_id, v_payout_pct, 'session_payout');
      v_refunded := FALSE;
      PERFORM public.notify_user(v_slot.contributor_id, 'session_cancelled', 'Late session cancellation', 'Learner cancelled late; your payout was released.', '/wallet');
    END IF;

    RETURN jsonb_build_object('booking_id', p_booking_id, 'cancelled_by', 'learner', 'refunded', v_refunded, 'escrow', v_res);

  ELSIF v_uid = v_slot.contributor_id THEN
    UPDATE public.session_bookings SET status = 'cancelled' WHERE id = p_booking_id;
    UPDATE public.session_slots SET status = 'cancelled' WHERE id = v_slot.id;
    UPDATE public.profiles SET contributor_cancellations = contributor_cancellations + 1 WHERE id = v_slot.contributor_id;

    v_res := public.refund_escrow(v_booking.escrow_id);
    PERFORM public.notify_user(v_booking.learner_id, 'session_cancelled', 'Mentor cancelled session — full refund', '+' || v_slot.price_credits::TEXT || ' credits returned to your wallet.', '/wallet');

    RETURN jsonb_build_object('booking_id', p_booking_id, 'cancelled_by', 'contributor', 'refunded', TRUE, 'escrow', v_res);
  ELSE
    RAISE EXCEPTION 'Not authorized to cancel this booking.' USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_session(
  p_booking_id UUID,
  p_rating SMALLINT DEFAULT 5,
  p_review TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_booking RECORD;
  v_slot RECORD;
  v_payout_pct NUMERIC := public.get_credit_rule('session_payout_pct', 90);
  v_rel JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_rating < 1 OR p_rating > 5 THEN
    RAISE EXCEPTION 'Rating must be between 1 and 5.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_booking FROM public.session_bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_booking.learner_id <> v_uid THEN
    RAISE EXCEPTION 'Only the learner can confirm completion.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_booking.status <> 'booked' THEN
    RAISE EXCEPTION 'Session is already %.', v_booking.status USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_slot FROM public.session_slots WHERE id = v_booking.slot_id;

  UPDATE public.session_bookings
  SET status = 'completed',
      rating = p_rating,
      review = NULLIF(trim(COALESCE(p_review, '')), ''),
      completed_at = NOW()
  WHERE id = p_booking_id;

  v_rel := public.release_escrow(v_booking.escrow_id, v_slot.contributor_id, v_payout_pct, 'session_payout');

  PERFORM public.notify_user(
    v_slot.contributor_id,
    'session_completed',
    '1:1 session completed & paid',
    'Learner rated ' || p_rating::TEXT || '/5. +' || COALESCE(v_rel->>'payout', '0') || ' credits released.',
    '/wallet'
  );

  RETURN jsonb_build_object('booking_id', p_booking_id, 'status', 'completed', 'escrow', v_rel);
END;
$$;

CREATE OR REPLACE FUNCTION public.dispute_session(
  p_booking_id UUID,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_booking RECORD;
  v_slot RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF char_length(trim(COALESCE(p_reason, ''))) < 8 THEN
    RAISE EXCEPTION 'Please provide a clear dispute reason (at least 8 characters).' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_booking FROM public.session_bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found.' USING ERRCODE = 'no_data_found';
  END IF;
  SELECT * INTO v_slot FROM public.session_slots WHERE id = v_booking.slot_id;

  IF v_uid <> v_booking.learner_id AND v_uid <> v_slot.contributor_id THEN
    RAISE EXCEPTION 'Not authorized to dispute this booking.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_booking.status <> 'booked' THEN
    RAISE EXCEPTION 'Only booked sessions can be disputed.' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.session_bookings
  SET status = 'disputed', dispute_reason = trim(p_reason)
  WHERE id = p_booking_id;

  RETURN jsonb_build_object('booking_id', p_booking_id, 'status', 'disputed');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_resolve_session_dispute(
  p_booking_id UUID,
  p_decision TEXT,
  p_note TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_booking RECORD;
  v_slot RECORD;
  v_payout_pct NUMERIC := public.get_credit_rule('session_payout_pct', 90);
  v_res JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_booking FROM public.session_bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found.' USING ERRCODE = 'no_data_found';
  END IF;
  SELECT * INTO v_slot FROM public.session_slots WHERE id = v_booking.slot_id;

  IF p_decision = 'refund_learner' THEN
    UPDATE public.session_bookings SET status = 'cancelled', admin_note = p_note WHERE id = p_booking_id;
    v_res := public.refund_escrow(v_booking.escrow_id);
    PERFORM public.notify_user(v_booking.learner_id, 'session_dispute_resolved', 'Dispute resolved: refunded', COALESCE(p_note, ''), '/wallet');
  ELSIF p_decision = 'pay_contributor' THEN
    UPDATE public.session_bookings SET status = 'completed', completed_at = NOW(), admin_note = p_note WHERE id = p_booking_id;
    v_res := public.release_escrow(v_booking.escrow_id, v_slot.contributor_id, v_payout_pct, 'session_payout');
    PERFORM public.notify_user(v_slot.contributor_id, 'session_dispute_resolved', 'Dispute resolved: payout released', COALESCE(p_note, ''), '/wallet');
  ELSE
    RAISE EXCEPTION 'Decision must be refund_learner or pay_contributor.' USING ERRCODE = 'check_violation';
  END IF;

  RETURN jsonb_build_object('booking_id', p_booking_id, 'decision', p_decision, 'escrow', v_res);
END;
$$;

-- Maintenance routine called by run_maintenance()
CREATE OR REPLACE FUNCTION public.maintain_sessions()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auto_hours INTEGER := GREATEST(1, public.get_credit_rule('session_auto_release_hours', 24)::INTEGER);
  v_payout_pct NUMERIC := public.get_credit_rule('session_payout_pct', 90);
  v_rec RECORD;
  v_reminded INTEGER := 0;
  v_released INTEGER := 0;
BEGIN
  -- 1. Send 1-hour-before reminders
  FOR v_rec IN
    SELECT b.id AS booking_id, b.learner_id, s.contributor_id, s.start_at
    FROM public.session_bookings b
    JOIN public.session_slots s ON s.id = b.slot_id
    WHERE b.status = 'booked'
      AND b.reminder_sent_at IS NULL
      AND s.start_at > NOW()
      AND s.start_at <= NOW() + INTERVAL '1 hour'
  LOOP
    UPDATE public.session_bookings SET reminder_sent_at = NOW() WHERE id = v_rec.booking_id;
    PERFORM public.notify_user(v_rec.learner_id, 'session_reminder', '1:1 session starts within 1 hour', 'Open My Sessions to join via Jitsi Meet.', '/sessions?tab=my');
    PERFORM public.notify_user(v_rec.contributor_id, 'session_reminder', '1:1 session starts within 1 hour', 'Open My Sessions to join via Jitsi Meet.', '/sessions?tab=my');
    v_reminded := v_reminded + 1;
  END LOOP;

  -- 2. Auto-release undisputed sessions past end_at + auto_release_hours
  FOR v_rec IN
    SELECT b.id AS booking_id, b.learner_id, b.escrow_id, s.contributor_id
    FROM public.session_bookings b
    JOIN public.session_slots s ON s.id = b.slot_id
    WHERE b.status = 'booked'
      AND s.end_at + make_interval(hours => v_auto_hours) <= NOW()
    FOR UPDATE OF b SKIP LOCKED
  LOOP
    UPDATE public.session_bookings
    SET status = 'completed', completed_at = NOW()
    WHERE id = v_rec.booking_id;

    PERFORM public.release_escrow(v_rec.escrow_id, v_rec.contributor_id, v_payout_pct, 'session_payout');
    PERFORM public.notify_user(v_rec.contributor_id, 'session_completed', 'Session escrow auto-released', 'Payout released automatically after completion window.', '/wallet');
    v_released := v_released + 1;
  END LOOP;

  RETURN jsonb_build_object('reminded', v_reminded, 'auto_released', v_released);
END;
$$;

REVOKE ALL ON FUNCTION public.maintain_sessions() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_slots(UUID, TIMESTAMPTZ, INTEGER, INTEGER, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_open_slot(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.book_slot(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_booking(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_session(UUID, SMALLINT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dispute_session(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_resolve_session_dispute(UUID, TEXT, TEXT) TO authenticated;
