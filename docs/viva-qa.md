# SkillExchange — College Viva Q&A (20 Questions)

1. **What problem does SkillExchange solve?**
   Students struggle to find concise, peer-verified explanations in Indian regional languages without paying steep subscription fees. SkillExchange lets learners try 2 topics free, prove mastery via assessments, and earn credits by teaching others.

2. **Why did you use a self-referencing `categories` table instead of separate `boards`, `subjects`, and `topics` tables?**
   A self-referencing `parent_id` tree handles variable curriculum depths (School Boards vs University Degrees) cleanly in one normalized table. Recursive CTEs and single-FK references (`videos.category_id`, `tests.category_id`) keep queries uniform and extensible.

3. **How do you prevent users from cheating on the MCQ skill tests?**
   Row Level Security restricts `SELECT` on `public.questions` exclusively to admins so clients can never query `correct_index`. Learners fetch questions via `get_test_questions()` (which omits `correct_index`), submit answers to `submit_mcq()` for server-side grading, and only see answers post-submission via `get_attempt_review()`.

4. **How is the free trial rule enforced so a user cannot bypass it via API calls?**
   Two PostgreSQL `BEFORE INSERT` triggers enforce it at the database layer: `trg_enforce_max_user_topics` caps `user_topics` at 2 rows, and `trg_enforce_trial_access_rule` blocks any `video_access(via='trial')` beyond 2 per user or outside the user's selected topics.

5. **How does the recency-weighted credibility score work?**
   The `video_stats` view weights ratings from the last 90 days at `2×` and older ratings at `1×` so fresh quality changes matter more. Videos with fewer than 3 ratings return `credibility_score = 0` ("New") to avoid misleading scores from a single review.

6. **How do you guarantee atomic credit unlocks and prevent double-spending?**
   `unlock_video()` is a `SECURITY DEFINER` PostgreSQL function that locks the learner's `credit_wallets` row with `SELECT ... FOR UPDATE`, checks `balance >= unlock_cost`, inserts `video_access` (guarded by `UNIQUE(user_id, video_id)`), and writes both debit and uploader earning in one transaction. Calling it twice is idempotent and never double-charges.

7. **Can a learner inspect network requests and modify their own credit balance or role?**
   No—`credit_wallets` and `credit_transactions` have read-only RLS policies for clients (zero `INSERT`/`UPDATE`/`DELETE` policies), so all mutations must pass through `SECURITY DEFINER` functions. Additionally, `trg_protect_profile_role` aborts any non-admin attempt to alter `profiles.role`.

8. **Why do you maintain `credit_wallets.balance` alongside `credit_transactions`?**
   `credit_transactions` is the immutable source-of-truth ledger, while `credit_wallets.balance` acts as a trigger-synchronized cache (`trg_sync_credit_wallet_balance`). Having a physical column allows `FOR UPDATE` row locking and a `CHECK (balance >= 0)` constraint that makes negative balances impossible.

9. **How does the held-to-released upload reward prevent low-quality spam uploads?**
   When an admin approves a lesson, `approve_video()` grants `+30` credits in `held` status that cannot be spent yet. Only after real learners submit `5+` ratings averaging `≥ 3.5★` does `trg_maybe_release_upload_reward` automatically flip the row to `released`.

10. **Why are explanation videos separated with `videos.kind = 'explanation'`?**
    Test explanation clips are private assessment submissions rather than public courses. Setting `kind = 'explanation'` lets RLS restrict them strictly to the owner and admins while library, search, leaderboard, and recommendation queries filter strictly to `kind = 'lesson'`.

11. **How are private videos protected in Supabase Storage?**
    The `videos` bucket is set to `public = false`, and its `storage.objects` SELECT policy checks whether the caller is an admin, the uploader, or holds a `video_access` row for that video. `/api/videos/[id]/play` verifies access server-side before returning a 1-hour signed URL.

12. **How does the webcam explanation recorder work without external video services?**
    It uses the browser's native `navigator.mediaDevices.getUserMedia()` and `MediaRecorder` API with a 3-second countdown, live 3-minute timer, local blob preview, and retake option. Upload uses `XMLHttpRequest` to stream directly to Supabase Storage with byte-accurate progress.

13. **How does the AI Learning Assistant stay grounded and avoid hallucinating videos?**
    The `/api/assistant` route gives Gemini 5 read-only tools (`search_videos`, `recommend_videos`, `get_my_credits`, `get_my_progress`, `explain_how_it_works`) executed with the user's own Supabase SSR client so RLS applies. The system prompt forbids inventing videos, and clickable video cards are rendered strictly from tool-returned `video_refs`.

14. **How do you defend against prompt injection and API abuse on `/api/assistant`?**
    Inputs are Zod-validated (`max 1500` chars), the system prompt isolates user text and tool data as untrusted data, and the assistant is strictly read-only with no write tools. Server-side `check_and_increment_assistant_usage(20)` enforces a 20 messages/hour cap per user in PostgreSQL.

15. **What happens if `GEMINI_API_KEY` is missing or the Gemini API is unreachable?**
    The API route catches missing keys or HTTP errors and invokes `buildFallbackReply()`, which runs the exact same PostgreSQL tools (`recommend_videos`, `get_my_credits`, `get_my_progress`) and streams a helpful response with clickable video cards. The Dashboard recommendation carousel also runs purely in SQL.

16. **How is the `GEMINI_API_KEY` kept secret?**
    It is stored in `.env.local` without a `NEXT_PUBLIC_` prefix, read exclusively in the Node.js route handler `app/api/assistant/route.ts`, sent via the `x-goog-api-key` request header (not URL params), and never logged or bundled into client JavaScript.

17. **How is the Admin Control Centre secured against unauthorized access?**
    Defense-in-depth at three layers: Next.js `middleware.ts` redirects non-admins away from `/admin/*`, `app/(app)/admin/layout.tsx` re-verifies `profiles.role === 'admin'` server-side, and every admin RPC (`approve_video`, `reject_video`, `score_explanation`, `admin_set_user_role`) checks `public.is_admin()` inside PostgreSQL.

18. **Why use Next.js App Router with Server Components plus `@supabase/ssr`?**
    Server Components fetch initial profiles, lessons, and stats directly on the server using HTTP-only auth cookies, reducing client waterfall requests and preventing flash of unauthenticated content. Client components handle rich interactivity like timers, drag-drop uploads, Recharts, and SSE chat streaming.

19. **How did you ensure good performance and accessibility?**
    All frequent filter/join columns are indexed, lists are paginated, heavy UI modules (Recharts charts and AI drawer) are dynamically lazy-loaded via `next/dynamic`, and every view includes skeletons, empty/error states, visible focus rings, ARIA roles, keyboard shortcuts (`Cmd+K`, `1–4`, `←/→`), and `prefers-reduced-motion` support.

20. **How can the platform scale its economy without redeploying code?**
    All economy parameters (`test_pass_reward`, `unlock_cost`, `upload_held_reward`, `release_min_avg`, `release_min_count`, `uploader_share_pct`) live in the `credit_rules` table and are read dynamically by PostgreSQL functions and triggers. Admins can tune any rule live from `/admin/credits`.
