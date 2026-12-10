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
