-- ============================================================================
-- SkillExchange v2 — Stage 7: Referral Codes & Fraud Integration
-- Migration: 013_referrals.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.referral_codes (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE CHECK (char_length(code) = 8 AND code ~ '^[A-Z2-9]{8}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  referee_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  code_used TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'qualified', 'rewarded', 'rejected')),
  rewarded_at TIMESTAMPTZ,
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (referrer_id <> referee_id)
);

CREATE INDEX IF NOT EXISTS idx_referrals_referrer_status ON public.referrals(referrer_id, status, rewarded_at DESC);
CREATE INDEX IF NOT EXISTS idx_referrals_created ON public.referrals(created_at DESC);

ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Referral codes read own or admin" ON public.referral_codes;
CREATE POLICY "Referral codes read own or admin"
  ON public.referral_codes FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_admin());

DROP POLICY IF EXISTS "Referrals read participant or admin" ON public.referrals;
CREATE POLICY "Referrals read participant or admin"
  ON public.referrals FOR SELECT TO authenticated
  USING (
    referrer_id = (SELECT auth.uid())
    OR referee_id = (SELECT auth.uid())
    OR public.is_admin()
  );

-- Helper: generate unambiguous 8-char code (no 0/O/1/I)
CREATE OR REPLACE FUNCTION public.generate_referral_code_str()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_chars CONSTANT TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_out TEXT := '';
  v_hex TEXT;
  v_i INTEGER;
  v_byte INTEGER;
BEGIN
  v_hex := replace(gen_random_uuid()::TEXT, '-', '');
  FOR v_i IN 0..7 LOOP
    v_byte := ('x' || substr(v_hex, v_i * 2 + 1, 2))::bit(8)::INTEGER;
    v_out := v_out || substr(v_chars, (v_byte % length(v_chars)) + 1, 1);
  END LOOP;
  RETURN v_out;
END;
$$;
REVOKE ALL ON FUNCTION public.generate_referral_code_str() FROM PUBLIC, anon, authenticated;

-- Idempotent ensure_my_referral_code()
CREATE OR REPLACE FUNCTION public.ensure_my_referral_code()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT;
  v_attempt INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT code INTO v_code FROM public.referral_codes WHERE user_id = v_uid;
  IF v_code IS NOT NULL THEN
    RETURN v_code;
  END IF;

  LOOP
    v_attempt := v_attempt + 1;
    v_code := public.generate_referral_code_str();
    BEGIN
      INSERT INTO public.referral_codes (user_id, code)
      VALUES (v_uid, v_code)
      ON CONFLICT (user_id) DO NOTHING;
      SELECT code INTO v_code FROM public.referral_codes WHERE user_id = v_uid;
      IF v_code IS NOT NULL THEN
        RETURN v_code;
      END IF;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempt >= 10 THEN RAISE; END IF;
    END;
  END LOOP;
END;
$$;

-- Backfill referral codes for all existing profiles
DO $$
DECLARE
  v_p RECORD;
  v_code TEXT;
BEGIN
  FOR v_p IN
    SELECT p.id FROM public.profiles p
    LEFT JOIN public.referral_codes rc ON rc.user_id = p.id
    WHERE rc.user_id IS NULL
  LOOP
    LOOP
      v_code := public.generate_referral_code_str();
      BEGIN
        INSERT INTO public.referral_codes (user_id, code) VALUES (v_p.id, v_code);
        EXIT;
      EXCEPTION WHEN unique_violation THEN
        NULL;
      END;
    END LOOP;
  END LOOP;
END $$;

-- Internal qualification + dual reward check (idempotent!)
CREATE OR REPLACE FUNCTION public.maybe_reward_referral(p_referee_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref RECORD;
  v_onboarded BOOLEAN;
  v_has_lesson BOOLEAN;
  v_reward INTEGER := GREATEST(1, public.get_credit_rule('referral_reward', 25)::INTEGER);
  v_cap INTEGER := GREATEST(1, public.get_credit_rule('referral_monthly_cap', 10)::INTEGER);
  v_month_count INTEGER;
BEGIN
  SELECT * INTO v_ref
  FROM public.referrals
  WHERE referee_id = p_referee_id
  FOR UPDATE;

  IF NOT FOUND OR v_ref.status <> 'pending' THEN
    RETURN jsonb_build_object('rewarded', FALSE, 'reason', COALESCE(v_ref.status, 'no_referral'));
  END IF;

  SELECT onboarded INTO v_onboarded FROM public.profiles WHERE id = p_referee_id;
  IF NOT COALESCE(v_onboarded, FALSE) THEN
    RETURN jsonb_build_object('rewarded', FALSE, 'reason', 'not_onboarded');
  END IF;

  SELECT (
    EXISTS (SELECT 1 FROM public.video_access WHERE user_id = p_referee_id)
    OR EXISTS (SELECT 1 FROM public.video_views WHERE viewer_id = p_referee_id)
  ) INTO v_has_lesson;

  IF NOT COALESCE(v_has_lesson, FALSE) THEN
    RETURN jsonb_build_object('rewarded', FALSE, 'reason', 'no_lesson_yet');
  END IF;

  -- Lock referrer wallet to serialize monthly cap checks cleanly
  INSERT INTO public.credit_wallets (user_id, balance) VALUES (v_ref.referrer_id, 0) ON CONFLICT DO NOTHING;
  PERFORM 1 FROM public.credit_wallets WHERE user_id = v_ref.referrer_id FOR UPDATE;

  SELECT COUNT(*)::INTEGER INTO v_month_count
  FROM public.referrals
  WHERE referrer_id = v_ref.referrer_id
    AND status = 'rewarded'
    AND rewarded_at >= date_trunc('month', NOW());

  IF v_month_count >= v_cap THEN
    UPDATE public.referrals SET status = 'qualified' WHERE id = v_ref.id;
    PERFORM public.notify_user(
      v_ref.referrer_id,
      'referral_cap_reached',
      'Monthly referral cap reached',
      'Your referral qualified, but you have reached the ' || v_cap::TEXT || '/month reward cap.',
      '/referrals'
    );
    RETURN jsonb_build_object('rewarded', FALSE, 'reason', 'monthly_cap_reached');
  END IF;

  UPDATE public.referrals
  SET status = 'rewarded', rewarded_at = NOW()
  WHERE id = v_ref.id;

  -- Dual payout (referrer + referee)
  INSERT INTO public.credit_transactions (user_id, amount, type, status, ref_id)
  VALUES
    (v_ref.referrer_id, v_reward, 'referral_reward'::public.credit_tx_type, 'released', v_ref.id),
    (v_ref.referee_id, v_reward, 'referral_reward'::public.credit_tx_type, 'released', v_ref.id);

  PERFORM public.notify_user(
    v_ref.referrer_id,
    'referral_rewarded',
    'Referral reward earned!',
    '+' || v_reward::TEXT || ' credits awarded for your friend completing onboarding & first lesson.',
    '/referrals'
  );
  PERFORM public.notify_user(
    v_ref.referee_id,
    'referral_rewarded',
    'Welcome referral bonus!',
    '+' || v_reward::TEXT || ' credits awarded for completing your first lesson.',
    '/wallet'
  );

  RETURN jsonb_build_object('rewarded', TRUE, 'amount', v_reward, 'referral_id', v_ref.id);
END;
$$;
REVOKE ALL ON FUNCTION public.maybe_reward_referral(UUID) FROM PUBLIC, anon, authenticated;

-- Public authenticated claim_referral(p_code)
CREATE OR REPLACE FUNCTION public.claim_referral(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := upper(trim(COALESCE(p_code, '')));
  v_referrer_id UUID;
  v_ref_id UUID;
  v_res JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_clean = '' THEN
    RAISE EXCEPTION 'Referral code cannot be empty.' USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (SELECT 1 FROM public.referrals WHERE referee_id = v_uid) THEN
    RAISE EXCEPTION 'You have already claimed a referral code.' USING ERRCODE = 'unique_violation';
  END IF;

  SELECT user_id INTO v_referrer_id
  FROM public.referral_codes
  WHERE code = v_clean;

  IF v_referrer_id IS NULL THEN
    RAISE EXCEPTION 'Referral code not found.' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_referrer_id = v_uid THEN
    RAISE EXCEPTION 'Self-referral is not allowed.' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.referrals (referrer_id, referee_id, code_used, status)
  VALUES (v_referrer_id, v_uid, v_clean, 'pending')
  RETURNING id INTO v_ref_id;

  v_res := public.maybe_reward_referral(v_uid);

  RETURN jsonb_build_object(
    'referral_id', v_ref_id,
    'referrer_id', v_referrer_id,
    'reward_check', v_res
  );
END;
$$;

-- Triggers to auto-qualify & reward when referee finishes onboarding or watches/unlocks first lesson
CREATE OR REPLACE FUNCTION public.trg_referral_on_onboard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.onboarded = TRUE AND COALESCE(OLD.onboarded, FALSE) = FALSE THEN
    PERFORM public.maybe_reward_referral(NEW.id);
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_referral_profile_onboard ON public.profiles;
CREATE TRIGGER trg_referral_profile_onboard
  AFTER UPDATE OF onboarded ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.trg_referral_on_onboard();

CREATE OR REPLACE FUNCTION public.trg_referral_on_video_access()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.maybe_reward_referral(NEW.user_id);
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_referral_video_access ON public.video_access;
CREATE TRIGGER trg_referral_video_access
  AFTER INSERT ON public.video_access
  FOR EACH ROW EXECUTE FUNCTION public.trg_referral_on_video_access();

CREATE OR REPLACE FUNCTION public.trg_referral_on_video_view()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.maybe_reward_referral(NEW.viewer_id);
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_referral_video_view ON public.video_views;
CREATE TRIGGER trg_referral_video_view
  AFTER INSERT ON public.video_views
  FOR EACH ROW EXECUTE FUNCTION public.trg_referral_on_video_view();

-- Admin reject referral
CREATE OR REPLACE FUNCTION public.admin_reject_referral(p_referral_id UUID, p_note TEXT DEFAULT '')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref RECORD;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_ref FROM public.referrals WHERE id = p_referral_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Referral not found.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_ref.status = 'rewarded' THEN
    RAISE EXCEPTION 'Cannot reject an already rewarded referral.' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.referrals
  SET status = 'rejected', admin_note = p_note
  WHERE id = p_referral_id;

  RETURN jsonb_build_object('referral_id', p_referral_id, 'status', 'rejected');
END;
$$;

-- ============================================================================
-- Fraud detection integration: suspicious referral bursts
-- ============================================================================
-- Ensure fraud_flags type CHECK (if any) permits 'referral_burst'
DO $$
DECLARE
  v_con TEXT;
BEGIN
  SELECT conname INTO v_con
  FROM pg_constraint
  WHERE conrelid = 'public.fraud_flags'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%suspicious_rating_pair%';
  IF v_con IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.fraud_flags DROP CONSTRAINT %I', v_con);
    ALTER TABLE public.fraud_flags
      ADD CONSTRAINT fraud_flags_type_check
      CHECK (type IN ('suspicious_rating_pair', 'rapid_rater', 'concentrated_rater', 'referral_burst'));
  END IF;
END $$;

CREATE OR REPLACE VIEW public.suspicious_referrals AS
SELECT
  r.referrer_id AS user_id,
  COUNT(*)::INTEGER AS referrals_24h,
  COUNT(*) FILTER (WHERE r.status = 'pending')::INTEGER AS pending_24h,
  MIN(r.created_at) AS first_at,
  MAX(r.created_at) AS last_at
FROM public.referrals r
WHERE r.created_at >= NOW() - INTERVAL '24 hours'
GROUP BY r.referrer_id
HAVING COUNT(*) >= 5;

-- Extend scan_fraud() to also scan suspicious_referrals idempotently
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

  -- 1) Mutual 5-star rating pairs
  INSERT INTO public.fraud_flags (type, user_id, details, fingerprint)
  SELECT
    'suspicious_rating_pair',
    srp.user_a,
    jsonb_build_object('partner_id', srp.user_b, 'a_to_b_fives', srp.a_to_b_fives, 'b_to_a_fives', srp.b_to_a_fives, 'mutual_total', srp.mutual_total),
    'pair:' || srp.user_a::TEXT || ':' || srp.user_b::TEXT || ':a'
  FROM public.suspicious_rating_pairs srp
  ON CONFLICT (fingerprint) DO NOTHING;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_inserted := v_inserted + v_row_count;

  INSERT INTO public.fraud_flags (type, user_id, details, fingerprint)
  SELECT
    'suspicious_rating_pair',
    srp.user_b,
    jsonb_build_object('partner_id', srp.user_a, 'a_to_b_fives', srp.a_to_b_fives, 'b_to_a_fives', srp.b_to_a_fives, 'mutual_total', srp.mutual_total),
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
    jsonb_build_object('max_ratings_in_10m', rr.max_ratings_in_10m, 'first_burst_at', rr.first_burst_at, 'last_burst_at', rr.last_burst_at),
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
    jsonb_build_object('total_ratings', cr.total_ratings, 'distinct_raters', cr.distinct_raters, 'top2_ratings', cr.top2_ratings, 'top2_pct', cr.top2_pct),
    'concentrated:' || cr.uploader_id::TEXT
  FROM public.concentrated_raters cr
  ON CONFLICT (fingerprint) DO NOTHING;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_inserted := v_inserted + v_row_count;

  -- 4) Referral bursts (>=5 referrals in 24h)
  INSERT INTO public.fraud_flags (type, user_id, details, fingerprint)
  SELECT
    'referral_burst',
    sr.user_id,
    jsonb_build_object('referrals_24h', sr.referrals_24h, 'pending_24h', sr.pending_24h, 'first_at', sr.first_at, 'last_at', sr.last_at),
    'refburst:' || sr.user_id::TEXT || ':' || to_char(date_trunc('day', sr.last_at), 'YYYYMMDD')
  FROM public.suspicious_referrals sr
  ON CONFLICT (fingerprint) DO NOTHING;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  v_inserted := v_inserted + v_row_count;

  SELECT COUNT(*)::INTEGER INTO v_open_total
  FROM public.fraud_flags WHERE status = 'open';

  RETURN jsonb_build_object('inserted', v_inserted, 'open_total', v_open_total);
END;
$$;

GRANT EXECUTE ON FUNCTION public.ensure_my_referral_code() TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_referral(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reject_referral(UUID, TEXT) TO authenticated;
