-- ============================================================================
-- SkillExchange v2 — Stage 3: Shared Escrow, Notifications, Maintenance
-- Migration: 009_shared_escrow_notifications.sql
-- ============================================================================

-- 1. Extend credit_tx_type enum for v2 money flows
ALTER TYPE public.credit_tx_type ADD VALUE IF NOT EXISTS 'escrow_hold';
ALTER TYPE public.credit_tx_type ADD VALUE IF NOT EXISTS 'escrow_refund';
ALTER TYPE public.credit_tx_type ADD VALUE IF NOT EXISTS 'bounty_payout';
ALTER TYPE public.credit_tx_type ADD VALUE IF NOT EXISTS 'session_payout';
ALTER TYPE public.credit_tx_type ADD VALUE IF NOT EXISTS 'chat_payout';
ALTER TYPE public.credit_tx_type ADD VALUE IF NOT EXISTS 'referral_reward';

-- 2. Seed all new admin-editable credit_rules (never hardcoded in app logic)
INSERT INTO public.credit_rules (key, value, description)
VALUES
  ('bounty_min', 5, 'Minimum credits allowed for a doubt bounty'),
  ('bounty_max', 200, 'Maximum credits allowed for a doubt bounty'),
  ('bounty_expiry_days', 7, 'Days before an open doubt expires and auto-resolves/refunds'),
  ('session_min_notice_hours', 2, 'Minimum hours before start time to book a 1:1 session'),
  ('session_free_cancel_hours', 24, 'Minimum hours before start time for learner full-refund cancellation'),
  ('session_auto_release_hours', 24, 'Hours after session end to auto-release escrow if undisputed'),
  ('session_payout_pct', 90, 'Percentage of session price paid to contributor'),
  ('chat_pass_cost', 100, 'Credits required to unlock a 30-day contributor chat pass'),
  ('chat_pass_days', 30, 'Duration in days of a contributor chat pass'),
  ('chat_reply_deadline_hours', 72, 'Hours for contributor first reply before full learner refund'),
  ('chat_payout_pct', 70, 'Percentage of chat pass paid to contributor on first reply'),
  ('referral_reward', 25, 'Credits awarded to both referrer and referee upon qualification'),
  ('referral_monthly_cap', 10, 'Maximum rewarded referrals per referrer per calendar month')
ON CONFLICT (key) DO NOTHING;

-- 3. Shared credit_escrows table (clients can NEVER write directly)
CREATE TABLE IF NOT EXISTS public.credit_escrows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('doubt', 'session', 'chat_pass')),
  ref_id UUID NOT NULL,
  payer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  payee_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held', 'released', 'refunded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  UNIQUE (kind, ref_id)
);

CREATE INDEX IF NOT EXISTS idx_credit_escrows_payer ON public.credit_escrows(payer_id, status);
CREATE INDEX IF NOT EXISTS idx_credit_escrows_payee ON public.credit_escrows(payee_id, status);
CREATE INDEX IF NOT EXISTS idx_credit_escrows_kind_ref ON public.credit_escrows(kind, ref_id);

ALTER TABLE public.credit_escrows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Escrows readable by payer payee or admin" ON public.credit_escrows;
CREATE POLICY "Escrows readable by payer payee or admin"
  ON public.credit_escrows
  FOR SELECT
  TO authenticated
  USING (
    payer_id = (SELECT auth.uid())
    OR payee_id = (SELECT auth.uid())
    OR public.is_admin()
  );

-- Internal-only SECURITY DEFINER escrow functions (revoked from PUBLIC/anon/authenticated)
CREATE OR REPLACE FUNCTION public.hold_credits(
  p_kind TEXT,
  p_ref_id UUID,
  p_payer_id UUID,
  p_payee_id UUID,
  p_amount INTEGER
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing UUID;
  v_bal INTEGER;
  v_escrow_id UUID;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Escrow amount must be positive.' USING ERRCODE = 'check_violation';
  END IF;

  -- Idempotency check
  SELECT id INTO v_existing
  FROM public.credit_escrows
  WHERE kind = p_kind AND ref_id = p_ref_id;

  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  -- Ensure wallet exists & lock row FOR UPDATE to prevent concurrent double-spend
  INSERT INTO public.credit_wallets (user_id, balance)
  VALUES (p_payer_id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT balance INTO v_bal
  FROM public.credit_wallets
  WHERE user_id = p_payer_id
  FOR UPDATE;

  IF COALESCE(v_bal, 0) < p_amount THEN
    RAISE EXCEPTION 'Insufficient credits: need %, available %.', p_amount, COALESCE(v_bal, 0)
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.credit_escrows (kind, ref_id, payer_id, payee_id, amount, status)
  VALUES (p_kind, p_ref_id, p_payer_id, p_payee_id, p_amount, 'held')
  RETURNING id INTO v_escrow_id;

  INSERT INTO public.credit_transactions (user_id, amount, type, status, ref_id)
  VALUES (p_payer_id, -p_amount, 'escrow_hold'::public.credit_tx_type, 'released', v_escrow_id);

  RETURN v_escrow_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_escrow(
  p_escrow_id UUID,
  p_payee_id UUID DEFAULT NULL,
  p_payout_pct NUMERIC DEFAULT 100,
  p_payout_type TEXT DEFAULT 'bounty_payout'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_escrow RECORD;
  v_final_payee UUID;
  v_payout INTEGER;
BEGIN
  SELECT * INTO v_escrow
  FROM public.credit_escrows
  WHERE id = p_escrow_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Escrow not found.' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_escrow.status <> 'held' THEN
    RETURN jsonb_build_object(
      'escrow_id', v_escrow.id,
      'status', v_escrow.status,
      'already_resolved', TRUE,
      'payout', 0
    );
  END IF;

  v_final_payee := COALESCE(p_payee_id, v_escrow.payee_id);
  IF v_final_payee IS NULL THEN
    RAISE EXCEPTION 'Payee is required to release escrow.' USING ERRCODE = 'check_violation';
  END IF;

  v_payout := GREATEST(0, FLOOR(v_escrow.amount * LEAST(100, GREATEST(0, COALESCE(p_payout_pct, 100))) / 100.0)::INTEGER);

  UPDATE public.credit_escrows
  SET status = 'released',
      payee_id = v_final_payee,
      resolved_at = NOW()
  WHERE id = v_escrow.id;

  IF v_payout > 0 THEN
    INSERT INTO public.credit_wallets (user_id, balance)
    VALUES (v_final_payee, 0)
    ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO public.credit_transactions (user_id, amount, type, status, ref_id)
    VALUES (v_final_payee, v_payout, p_payout_type::public.credit_tx_type, 'released', v_escrow.id);
  END IF;

  RETURN jsonb_build_object(
    'escrow_id', v_escrow.id,
    'status', 'released',
    'already_resolved', FALSE,
    'payee_id', v_final_payee,
    'payout', v_payout
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_escrow(p_escrow_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_escrow RECORD;
BEGIN
  SELECT * INTO v_escrow
  FROM public.credit_escrows
  WHERE id = p_escrow_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Escrow not found.' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_escrow.status <> 'held' THEN
    RETURN jsonb_build_object(
      'escrow_id', v_escrow.id,
      'status', v_escrow.status,
      'already_resolved', TRUE,
      'refunded', 0
    );
  END IF;

  UPDATE public.credit_escrows
  SET status = 'refunded',
      resolved_at = NOW()
  WHERE id = v_escrow.id;

  INSERT INTO public.credit_transactions (user_id, amount, type, status, ref_id)
  VALUES (v_escrow.payer_id, v_escrow.amount, 'escrow_refund'::public.credit_tx_type, 'released', v_escrow.id);

  RETURN jsonb_build_object(
    'escrow_id', v_escrow.id,
    'status', 'refunded',
    'already_resolved', FALSE,
    'payer_id', v_escrow.payer_id,
    'refunded', v_escrow.amount
  );
END;
$$;

-- Lock down internal escrow functions so clients can NEVER invoke them directly
REVOKE ALL ON FUNCTION public.hold_credits(TEXT, UUID, UUID, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_escrow(UUID, UUID, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refund_escrow(UUID) FROM PUBLIC, anon, authenticated;

-- 4. Notifications table + RLS + Realtime publication
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  link TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications(user_id, created_at DESC)
  WHERE read_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON public.notifications(user_id, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Notifications read own" ON public.notifications;
CREATE POLICY "Notifications read own"
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "Notifications update own read_at" ON public.notifications;
CREATE POLICY "Notifications update own read_at"
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- Internal notification creator (called from SECURITY DEFINER triggers/RPCs)
CREATE OR REPLACE FUNCTION public.notify_user(
  p_user_id UUID,
  p_type TEXT,
  p_title TEXT,
  p_body TEXT DEFAULT '',
  p_link TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.notifications (user_id, type, title, body, link)
  VALUES (p_user_id, p_type, left(p_title, 140), left(COALESCE(p_body, ''), 400), p_link)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_user(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mark_all_notifications_read()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cnt INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.notifications
  SET read_at = NOW()
  WHERE user_id = auth.uid() AND read_at IS NULL;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  RETURN v_cnt;
END;
$$;
GRANT EXECUTE ON FUNCTION public.mark_all_notifications_read() TO authenticated;

-- Add notifications to Supabase Realtime publication (idempotent)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    END IF;
  END IF;
END $$;

-- 5. Maintenance Log & Idempotent run_maintenance() Runner
-- Stages 4, 5, 6 will register their idempotent maintenance subroutines here.
CREATE TABLE IF NOT EXISTS public.maintenance_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ran_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  triggered_by TEXT NOT NULL DEFAULT 'lazy',
  summary JSONB NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE public.maintenance_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Maintenance runs admin read" ON public.maintenance_runs;
CREATE POLICY "Maintenance runs admin read"
  ON public.maintenance_runs
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.run_maintenance(p_source TEXT DEFAULT 'lazy')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_bounties JSONB := '{}'::jsonb;
  v_sessions JSONB := '{}'::jsonb;
  v_chats JSONB := '{}'::jsonb;
  v_summary JSONB;
BEGIN
  -- Throttle lazy calls to at most once every 60 seconds (admin/cron always runs)
  IF p_source = 'lazy' AND EXISTS (
    SELECT 1 FROM public.maintenance_runs
    WHERE ran_at > NOW() - INTERVAL '60 seconds'
  ) THEN
    RETURN jsonb_build_object('skipped', TRUE, 'reason', 'throttled');
  END IF;

  IF to_regprocedure('public.maintain_doubts()') IS NOT NULL THEN
    EXECUTE 'SELECT public.maintain_doubts()' INTO v_bounties;
  END IF;

  IF to_regprocedure('public.maintain_sessions()') IS NOT NULL THEN
    EXECUTE 'SELECT public.maintain_sessions()' INTO v_sessions;
  END IF;

  IF to_regprocedure('public.maintain_dm_passes()') IS NOT NULL THEN
    EXECUTE 'SELECT public.maintain_dm_passes()' INTO v_chats;
  END IF;

  v_summary := jsonb_build_object(
    'ran_at', NOW(),
    'source', p_source,
    'doubts', v_bounties,
    'sessions', v_sessions,
    'chat_passes', v_chats
  );

  INSERT INTO public.maintenance_runs (triggered_by, summary)
  VALUES (p_source, v_summary);

  -- Keep only last 100 maintenance logs
  DELETE FROM public.maintenance_runs
  WHERE id NOT IN (
    SELECT id FROM public.maintenance_runs ORDER BY ran_at DESC LIMIT 100
  );

  RETURN v_summary;
END;
$$;

GRANT EXECUTE ON FUNCTION public.run_maintenance(TEXT) TO authenticated;
