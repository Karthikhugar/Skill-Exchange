-- ============================================================================
-- SkillExchange — SQL Showcase (12 Queries + Triggers & Functions Demo)
-- Run any query independently in Supabase SQL Editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Q1. Multi-table JOIN: Approved lessons with full 3-level category path & uploader
-- ----------------------------------------------------------------------------
SELECT
  v.id,
  v.title,
  v.language,
  root.name AS board_or_level,
  subj.name AS subject,
  topic.name AS topic,
  up.full_name AS contributor,
  vs.avg_rating,
  vs.credibility_score
FROM public.videos v
JOIN public.categories topic ON topic.id = v.category_id
LEFT JOIN public.categories subj ON subj.id = topic.parent_id
LEFT JOIN public.categories root ON root.id = subj.parent_id
LEFT JOIN public.uploader_profiles up ON up.id = v.uploader_id
LEFT JOIN public.video_stats vs ON vs.video_id = v.id
WHERE v.status = 'approved' AND v.kind = 'lesson'
ORDER BY vs.credibility_score DESC, vs.avg_rating DESC;

-- ----------------------------------------------------------------------------
-- Q2. Recursive CTE: Full hierarchical category tree with depth & breadcrumb path
-- ----------------------------------------------------------------------------
WITH RECURSIVE category_tree AS (
  SELECT
    id,
    parent_id,
    name,
    type,
    1 AS depth,
    name::TEXT AS breadcrumb
  FROM public.categories
  WHERE parent_id IS NULL

  UNION ALL

  SELECT
    c.id,
    c.parent_id,
    c.name,
    c.type,
    ct.depth + 1,
    ct.breadcrumb || ' > ' || c.name
  FROM public.categories c
  JOIN category_tree ct ON c.parent_id = ct.id
)
SELECT depth, type, breadcrumb
FROM category_tree
ORDER BY breadcrumb;

-- ----------------------------------------------------------------------------
-- Q3. Window Function: Contributor leaderboard with RANK() and DENSE_RANK()
-- ----------------------------------------------------------------------------
SELECT
  RANK() OVER (ORDER BY avg_credibility DESC, approved_videos DESC) AS overall_rank,
  DENSE_RANK() OVER (PARTITION BY role ORDER BY avg_credibility DESC) AS role_rank,
  full_name,
  role,
  approved_videos,
  avg_credibility,
  total_ratings
FROM public.leaderboard;

-- ----------------------------------------------------------------------------
-- Q4. GROUP BY + HAVING: Languages with strong community engagement (>= 3 lessons & avg >= 4.0)
-- ----------------------------------------------------------------------------
SELECT
  v.language,
  COUNT(v.id) AS approved_lessons,
  ROUND(AVG(vs.avg_rating), 2) AS mean_rating,
  ROUND(AVG(vs.credibility_score), 1) AS mean_credibility
FROM public.videos v
JOIN public.video_stats vs ON vs.video_id = v.id
WHERE v.status = 'approved' AND v.kind = 'lesson'
GROUP BY v.language
HAVING COUNT(v.id) >= 3 AND AVG(vs.avg_rating) >= 4.0
ORDER BY mean_credibility DESC;

-- ----------------------------------------------------------------------------
-- Q5. Correlated Subquery: Videos outperforming the average rating of their own language
-- ----------------------------------------------------------------------------
SELECT
  v.title,
  v.language,
  vs.avg_rating
FROM public.videos v
JOIN public.video_stats vs ON vs.video_id = v.id
WHERE v.status = 'approved'
  AND v.kind = 'lesson'
  AND vs.avg_rating > (
    SELECT AVG(vs2.avg_rating)
    FROM public.videos v2
    JOIN public.video_stats vs2 ON vs2.video_id = v2.id
    WHERE v2.language = v.language
      AND v2.status = 'approved'
      AND v2.kind = 'lesson'
      AND vs2.rating_count > 0
  )
ORDER BY v.language, vs.avg_rating DESC;

-- ----------------------------------------------------------------------------
-- Q6. Recency-Weighted Rating Verification (2x weight for last 90 days vs 1x older)
-- ----------------------------------------------------------------------------
SELECT
  v.title,
  COUNT(r.id) AS total_ratings,
  COUNT(r.id) FILTER (WHERE r.created_at >= NOW() - INTERVAL '90 days') AS recent_ratings,
  ROUND(AVG(r.rating), 2) AS unweighted_avg,
  vs.avg_rating AS recency_weighted_avg,
  vs.credibility_score
FROM public.videos v
LEFT JOIN public.video_ratings r ON r.video_id = v.id
JOIN public.video_stats vs ON vs.video_id = v.id
WHERE v.kind = 'lesson'
GROUP BY v.id, v.title, vs.avg_rating, vs.credibility_score
ORDER BY total_ratings DESC;

-- ----------------------------------------------------------------------------
-- Q7. Credit Economy Audit: Reconciling wallet balances against released transactions
-- ----------------------------------------------------------------------------
SELECT
  p.full_name,
  w.balance AS wallet_balance,
  COALESCE(SUM(t.amount) FILTER (WHERE t.status = 'released'), 0) AS ledger_released_sum,
  COALESCE(SUM(t.amount) FILTER (WHERE t.status = 'held'), 0) AS ledger_held_sum,
  (w.balance = COALESCE(SUM(t.amount) FILTER (WHERE t.status = 'released'), 0)) AS is_consistent
FROM public.profiles p
JOIN public.credit_wallets w ON w.user_id = p.id
LEFT JOIN public.credit_transactions t ON t.user_id = p.id
GROUP BY p.id, p.full_name, w.balance
ORDER BY w.balance DESC;

-- ----------------------------------------------------------------------------
-- Q8. Assessment Analytics: Pass rate & mean scores per Skill Test
-- ----------------------------------------------------------------------------
SELECT
  t.title,
  t.difficulty,
  t.pass_mark,
  COUNT(a.id) AS total_attempts,
  COUNT(a.id) FILTER (WHERE a.passed) AS passed_attempts,
  ROUND(
    100.0 * COUNT(a.id) FILTER (WHERE a.passed) / NULLIF(COUNT(a.id), 0),
    1
  ) AS pass_rate_pct,
  ROUND(AVG(a.mcq_score), 2) AS avg_mcq,
  ROUND(AVG(a.explanation_score), 2) AS avg_explanation
FROM public.tests t
LEFT JOIN public.attempts a ON a.test_id = t.id
GROUP BY t.id, t.title, t.difficulty, t.pass_mark
ORDER BY total_attempts DESC, t.title;

-- ----------------------------------------------------------------------------
-- Q9. Held Upload Rewards Progress: Lessons waiting for 5 ratings >= 3.5 stars
-- ----------------------------------------------------------------------------
SELECT
  v.title,
  p.full_name AS uploader,
  ct.amount AS held_credits,
  vs.rating_count,
  vs.avg_rating,
  GREATEST(0, (SELECT value::INT FROM public.credit_rules WHERE key = 'release_min_count') - vs.rating_count) AS ratings_needed
FROM public.credit_transactions ct
JOIN public.videos v ON v.id = ct.ref_id
JOIN public.profiles p ON p.id = ct.user_id
JOIN public.video_stats vs ON vs.video_id = v.id
WHERE ct.type = 'upload_reward'
  AND ct.status = 'held';

-- ----------------------------------------------------------------------------
-- Q10. Running Cumulative Credits Issued by Transaction Type (Window SUM)
-- ----------------------------------------------------------------------------
SELECT
  created_at::DATE AS tx_date,
  type,
  status,
  amount,
  SUM(CASE WHEN status = 'released' THEN amount ELSE 0 END)
    OVER (ORDER BY created_at ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_net_supply
FROM public.credit_transactions
ORDER BY created_at;

-- ----------------------------------------------------------------------------
-- Q11. Topics Coverage Gap Analysis (LEFT JOIN + IS NULL): Topics with 0 approved lessons
-- ----------------------------------------------------------------------------
SELECT
  root.name AS board_or_level,
  subj.name AS subject,
  topic.name AS uncovered_topic
FROM public.categories topic
JOIN public.categories subj ON subj.id = topic.parent_id
JOIN public.categories root ON root.id = subj.parent_id
LEFT JOIN public.videos v
  ON v.category_id = topic.id AND v.status = 'approved' AND v.kind = 'lesson'
WHERE topic.type = 'topic'
  AND v.id IS NULL
ORDER BY root.name, subj.name, topic.name
LIMIT 20;

-- ----------------------------------------------------------------------------
-- Q12. View Query: User Credit Summary + Role Breakdown
-- ----------------------------------------------------------------------------
SELECT
  p.role,
  COUNT(*) AS user_count,
  SUM(ucs.balance) AS total_available_credits,
  SUM(ucs.held) AS total_held_credits,
  SUM(ucs.total_spent) AS total_spent_credits
FROM public.profiles p
JOIN public.user_credit_summary ucs ON ucs.user_id = p.id
GROUP BY p.role;

-- ============================================================================
-- TRIGGERS & FUNCTIONS DEMONSTRATION SNIPPETS
-- ============================================================================

-- 1) Rule-based recommendation engine (topic match + language + credibility, excludes unlocked)
-- SELECT * FROM public.recommend_videos('11111111-1111-4111-8111-111111111104', 5);

-- 2) Server-side MCQ grading without exposing correct_index before submit
-- SELECT public.get_test_questions('33333333-3333-4333-8333-333333333301');
-- SELECT public.submit_mcq('33333333-3333-4333-8333-333333333301', '{"<question_uuid>": 1}'::jsonb);

-- 3) Admin explanation grading -> auto-promotes learner to contributor + awards +50 released credits
-- SELECT public.score_explanation('<attempt_uuid>', 42, 'Clear worked example');

-- 4) Admin lesson approval -> inserts +30 HELD upload_reward; 5th rating >= 3.5 fires
--    trg_maybe_release_upload_reward -> flips held to released -> fires trg_sync_credit_wallet_balance
-- SELECT public.approve_video('<video_uuid>', 'High clarity audio and visuals');

-- 5) Atomic, idempotent credit unlock -> debits -10 learner, credits +7 uploader (70%)
-- SELECT public.unlock_video('22222222-2222-4222-8222-222222222201');

-- 6) Demo credit pack purchase (valid packs: 50, 150, 500)
-- SELECT public.buy_credits(50);

-- 7) AI Assistant hourly rate limiter (max 20/hour per user)
-- SELECT public.check_and_increment_assistant_usage(20);

-- ============================================================================
-- GAMIFICATION & FRAUD DETECTION QUERIES (Migration 004)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Q13. Window Functions: Weekly & All-Time XP Leaderboards (RANK() + rank delta)
-- ----------------------------------------------------------------------------
SELECT rank, full_name, level, xp, rank_change
FROM public.leaderboard_weekly
LIMIT 20;

SELECT rank, full_name, level, xp, rank_change
FROM public.leaderboard_alltime
LIMIT 20;

-- ----------------------------------------------------------------------------
-- Q14. Fraud Detection Views: Mutual 5-Star Rings, Rapid Raters & Concentrated Raters
-- ----------------------------------------------------------------------------
SELECT * FROM public.suspicious_rating_pairs;
SELECT * FROM public.rapid_raters;
SELECT * FROM public.concentrated_raters;

-- ----------------------------------------------------------------------------
-- Q15. Gamification & Fraud RPC Demos
-- ----------------------------------------------------------------------------
-- Daily check-in: idempotent +5 XP per day, updates current_streak / longest_streak & badges
-- SELECT public.touch_activity();

-- Fetch all 10 badges with per-user progress and unlocked status
-- SELECT * FROM public.get_my_badge_progress();

-- Admin: idempotently scan fraud views and persist open flags
-- SELECT public.scan_fraud();

-- Admin: resolve a flag ('dismissed' or 'actioned'; actioned raters are excluded from video_stats)
-- SELECT public.resolve_fraud_flag('<flag_uuid>', 'actioned');

-- Admin: freeze all held upload_reward credits for a flagged user
-- SELECT public.freeze_held_credits('<user_uuid>');

-- ============================================================================
-- VERIFIABLE CERTIFICATES & CONTRIBUTOR STUDIO ANALYTICS (Migration 005)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Q16. Certificate Issuance Audit: Valid vs Revoked Credentials per Skill Test
-- ----------------------------------------------------------------------------
SELECT
  t.title AS assessment,
  COUNT(c.id) AS total_issued,
  COUNT(c.id) FILTER (WHERE NOT c.revoked) AS valid_count,
  COUNT(c.id) FILTER (WHERE c.revoked) AS revoked_count,
  ROUND(AVG(c.score), 1) AS mean_certified_score
FROM public.tests t
LEFT JOIN public.certificates c ON c.test_id = t.id
GROUP BY t.id, t.title
ORDER BY total_issued DESC, t.title;

-- ----------------------------------------------------------------------------
-- Q17. Video Engagement Rollup: Views, Total Watch Time & Avg Retention per Lesson
-- ----------------------------------------------------------------------------
SELECT
  v.title,
  COUNT(vv.id) AS unique_sessions,
  COALESCE(SUM(vv.watched_seconds), 0) AS total_watch_sec,
  COALESCE(ROUND(AVG(vv.watched_seconds)), 0) AS avg_watch_sec,
  v.duration_sec
FROM public.videos v
LEFT JOIN public.video_views vv
  ON vv.video_id = v.id AND vv.viewer_id <> v.uploader_id
WHERE v.status = 'approved' AND v.kind = 'lesson'
GROUP BY v.id, v.title, v.duration_sec
ORDER BY unique_sessions DESC, total_watch_sec DESC
LIMIT 15;

-- ----------------------------------------------------------------------------
-- Q18. Certificate & Studio RPC Demos
-- ----------------------------------------------------------------------------
-- Issue verifiable certificate for caller's own passed attempt (idempotent)
-- SELECT * FROM public.issue_certificate('<passed_attempt_uuid>');

-- Public (anon-safe) verification returning only public fields (valid|revoked|not_found)
-- SELECT public.verify_certificate('NZ52RVFWY3');

-- Admin revocation with mandatory reason
-- SELECT * FROM public.revoke_certificate('NZ52RVFWY3', 'Assessment integrity violation');

-- Record/update 15-second playback heartbeat (ignores uploader's own views)
-- SELECT public.record_video_view('<video_uuid>', 'session-uuid-1234', 45);

-- Contributor Studio aggregate analytics (views/day, rating dist, weekly earnings, per-video)
-- SELECT public.contributor_analytics(auth.uid(), 30);

-- ============================================================================
-- AI EXPLANATION RUBRIC ANALYTICS (Migration 006)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Q19. Human-in-the-Loop Calibration: AI Suggested vs Final Admin Explanation Scores
-- ----------------------------------------------------------------------------
SELECT
  t.title AS assessment,
  COUNT(f.id) AS ai_assisted_reviews,
  ROUND(AVG(f.suggested_score), 1) AS avg_ai_score,
  ROUND(AVG(a.explanation_score), 1) AS avg_admin_score,
  ROUND(AVG(ABS(a.explanation_score - f.suggested_score)), 1) AS mean_abs_delta
FROM public.explanation_ai_feedback f
JOIN public.attempts a ON a.id = f.attempt_id
JOIN public.tests t ON t.id = a.test_id
WHERE a.status IN ('passed', 'failed')
GROUP BY t.id, t.title
ORDER BY ai_assisted_reviews DESC;

-- ----------------------------------------------------------------------------
-- Q20. Average Rubric Sub-Scores (Clarity, Accuracy, Structure, Depth) per Assessment
-- ----------------------------------------------------------------------------
SELECT
  t.title AS assessment,
  ROUND(AVG((f.rubric->>'clarity')::NUMERIC), 2) AS avg_clarity,
  ROUND(AVG((f.rubric->>'accuracy')::NUMERIC), 2) AS avg_accuracy,
  ROUND(AVG((f.rubric->>'structure')::NUMERIC), 2) AS avg_structure,
  ROUND(AVG((f.rubric->>'depth')::NUMERIC), 2) AS avg_depth
FROM public.explanation_ai_feedback f
JOIN public.attempts a ON a.id = f.attempt_id
JOIN public.tests t ON t.id = a.test_id
GROUP BY t.id, t.title
ORDER BY t.title;


-- ============================================================================
-- V2 UPGRADE SHOWCASE QUERIES (Stages 1–8)
-- ============================================================================

-- 19. Recursive CTE + GIN Materialized Path on the VTU Engineering Hierarchy
WITH RECURSIVE vtu_branch_tree AS (
  SELECT id, parent_id, name, type, subject_code, 0 AS depth
  FROM public.categories
  WHERE slug = 'vtu-2022-scheme-computer-science-and-engineering'
  UNION ALL
  SELECT c.id, c.parent_id, c.name, c.type, c.subject_code, t.depth + 1
  FROM public.categories c
  JOIN vtu_branch_tree t ON c.parent_id = t.id
  WHERE t.depth < 3
)
SELECT depth, type, subject_code, name
FROM vtu_branch_tree
ORDER BY depth, subject_code NULLS LAST, name
LIMIT 30;

-- 20. Fast GIN Ancestor Containment: all videos under VTU 2022 CSE (including modules & topics)
SELECT v.id, v.title, c.subject_code, c.name AS category_name
FROM public.videos v
JOIN public.categories c ON c.id = v.category_id
WHERE v.status = 'approved'
  AND (
    c.slug = 'vtu-2022-scheme-computer-science-and-engineering'
    OR (SELECT id FROM public.categories WHERE slug = 'vtu-2022-scheme-computer-science-and-engineering') = ANY(c.ancestors)
  );

-- 21. Fuzzy pg_trgm Search across 48,000+ VTU Subjects & Codes with Breadcrumbs
SELECT id, subject_code, name, breadcrumb, rank_score
FROM public.search_categories('BCS303', ARRAY['subject'], 10);

-- 22. Shared Escrow Audit Summary (Doubts, 1:1 Sessions, Chat Passes)
SELECT
  kind,
  status,
  COUNT(*) AS escrow_count,
  SUM(amount) AS total_credits
FROM public.credit_escrows
GROUP BY kind, status
ORDER BY kind, status;

-- 23. Doubt Bounty Leaderboard (Top Contributors by Resolved Bounties)
SELECT
  p.full_name,
  COUNT(d.id) AS doubts_solved,
  SUM(d.bounty) AS total_bounty_credits
FROM public.doubts d
JOIN public.doubt_answers a ON a.id = d.accepted_answer_id
JOIN public.profiles p ON p.id = a.author_id
WHERE d.status = 'resolved'
GROUP BY p.id, p.full_name
ORDER BY total_bounty_credits DESC
LIMIT 10;

-- 24. 1:1 Session Utilization & Average Mentor Rating
SELECT
  p.full_name AS mentor,
  COUNT(s.id) AS total_slots,
  COUNT(b.id) FILTER (WHERE b.status = 'completed') AS completed_sessions,
  ROUND(AVG(b.rating)::NUMERIC, 2) AS avg_session_rating
FROM public.session_slots s
JOIN public.profiles p ON p.id = s.contributor_id
LEFT JOIN public.session_bookings b ON b.slot_id = s.id
GROUP BY p.id, p.full_name
HAVING COUNT(s.id) > 0
ORDER BY completed_sessions DESC;

-- 25. Referral Funnel Conversion & Monthly Cap Tracking
SELECT
  p.full_name AS referrer,
  COUNT(*) AS total_referrals,
  COUNT(*) FILTER (WHERE r.status = 'rewarded') AS rewarded_count,
  COUNT(*) FILTER (WHERE r.status = 'rewarded' AND r.rewarded_at >= date_trunc('month', NOW())) AS rewarded_this_month
FROM public.referrals r
JOIN public.profiles p ON p.id = r.referrer_id
GROUP BY p.id, p.full_name
ORDER BY rewarded_count DESC;
