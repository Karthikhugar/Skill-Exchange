# SkillExchange — College Viva Q&A (40 Questions)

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

21. **How is XP idempotency guaranteed so users cannot farm XP by repeating actions?**
    `xp_events` enforces two partial unique indexes: `uq_xp_events_ref(user_id, type, ref_id)` prevents duplicate XP for the same video unlock, rating, test pass, or approved upload, and `uq_xp_events_daily(user_id, type, day_key)` guarantees `touch_activity()` awards daily check-in XP at most once per calendar day.

22. **How are streaks and levels calculated and protected from client tampering?**
    `touch_activity()` increments `current_streak` when `last_active_date = CURRENT_DATE - 1`, resets it to `1` after a gap while preserving `longest_streak`, and computes `level = FLOOR(SQRT(xp / 50.0)) + 1` via `calc_level()`. `user_stats`, `xp_events`, and `user_badges` have read-only client RLS so only `SECURITY DEFINER` triggers/RPCs can mutate them.

23. **How does SkillExchange detect and mitigate rating fraud rings?**
    Database triggers first block self-rating and self-unlocking outright (`trg_block_self_rating`, `trg_block_self_unlock`). Three SQL views (`suspicious_rating_pairs`, `rapid_raters`, `concentrated_raters`) detect mutual 5-star rings, burst raters (>10 ratings in 10 min), and concentrated raters; `scan_fraud()` records idempotent `fraud_flags` using a unique `fingerprint`, and once an admin marks a flag `actioned`, `video_stats` automatically excludes all ratings from that user.

24. **What does "Freeze held credits" do when fraud is confirmed?**
    The admin-only RPC `freeze_held_credits(user_id)` atomically updates all `status = 'held'` rows in `credit_transactions` for that user to `status = 'frozen'` (an added `credit_tx_status` enum value). Frozen credits cannot be released by the rating trigger and never count toward `credit_wallets.balance`.

25. **How are verifiable certificates secured against forgery and PII leaks?**
    `issue_certificate(attempt_id)` is a `SECURITY DEFINER` RPC that verifies `attempt.user_id = auth.uid()` and `passed = TRUE`, mints a unique 10-character code from an unambiguous 31-char alphabet (excluding `0/O/1/I/L`), and enforces `UNIQUE(attempt_id)`. Public verification (`verify_certificate(code)`) is executable by `anon` and returns strictly public fields (`status`, `code`, `recipient_name`, `skill_title`, `score`, `issued_at`) — never user IDs, emails, or internal revocation reasons — and `/verify/[code]` is IP rate-limited.

26. **How are certificate PDFs and QR codes generated?**
    `/api/certificates/[code]/pdf` generates a landscape A4 PDF entirely server-side using `pdf-lib` and embeds a scannable PNG QR code created with `qrcode` pointing to `{NEXT_PUBLIC_SITE_URL}/verify/{code}`. Revoked or non-existent codes are rejected before PDF generation.

27. **How does Contributor Studio track watch time without counting self-views or leaking other creators' data?**
    The video player sends a playback heartbeat every 15 seconds to `record_video_view(video_id, session_id, watched_seconds)`, which upserts `video_views` on `(video_id, viewer_id, session_id)` and immediately returns `self_view_ignored` when `viewer_id = video.uploader_id`. RLS on `video_views` restricts `SELECT` strictly to the video's uploader or admins, and `contributor_analytics(user_id, days)` rejects cross-user calls by non-admins.

28. **How does the PWA stay safe with authentication and strict CSP?**
    `public/sw.js` caches only static assets (`/_next/static/*`, `/icons/*`, `/manifest.webmanifest`) and the `/offline` fallback page, while explicitly bypassing `/api/*`, `/auth/*`, `/admin/*`, `/login`, `/signup`, and cross-origin Supabase requests so authenticated or dynamic data is never cached stale. `next.config.ts` keeps strict CSP intact by adding `worker-src 'self'` and `manifest-src 'self'`.

29. **How does AI feedback on explanation videos keep a human admin in the loop?**
    `/api/explanation-feedback` generates a suggested score (`0–50`), 4 rubric scores (`clarity`, `accuracy`, `structure`, `depth`), strengths, and improvements, and saves them to `explanation_ai_feedback`. In `/admin/review`, clicking `"Apply suggestion"` only fills the slider—it never auto-submits, and the UI states `"AI suggestion. Admin decision is final."`

30. **How does `/api/explanation-feedback` handle large explanation videos?**
    Videos up to `~19 MB` are base64-encoded inline in the Gemini `generateContent` request for lowest latency. Larger videos (up to `100 MB`) automatically use the resumable Gemini Files API, poll until `state === "ACTIVE"`, run evaluation, and delete the remote file in a `finally` block.

31. **How do you prevent malformed or prompt-injected AI grading responses?**
    The prompt explicitly isolates video speech/visuals as untrusted student data, requests `responseMimeType: "application/json"`, and validates the parsed output with a strict Zod schema (`suggested_score` 0–50, each rubric criterion 0–10, bounded string arrays) before writing to PostgreSQL.

32. **When can a learner see AI feedback on their explanation video?**
    RLS on `explanation_ai_feedback` allows learners to `SELECT` only rows whose joined `attempts` record belongs to `auth.uid()` AND has `status IN ('passed', 'failed')`. While `pending_review`, only admins can view the AI suggestion.

33. **What happens to explanation grading if `GEMINI_API_KEY` is missing or the API times out?**
    `/api/explanation-feedback` returns a clear non-fatal error message (`503`/`502`/`504`) displayed as an inline notice in `/admin/review`, while the manual 0–50 slider, feedback textarea, and `score_explanation()` submission continue working normally.

34. **Why did you build a custom lightweight i18n layer instead of URL-prefixed locale routes?**
    A dictionary-based `lib/i18n/{en,hi,kn}.ts` system with `useT()` and server `getT()` switches English, Hindi, and Kannada instantaneously without duplicating routes, breaking deep links (`/verify/[code]`, `/video/[id]`), or complicating middleware auth redirects.

35. **How is the user's selected UI language persisted across sessions and devices?**
    Selecting a language in the navbar or landing switcher updates React context immediately, writes the `se_locale` cookie (1-year `SameSite=Lax`) for instant SSR/unauthenticated persistence, and silently syncs `profiles.language_pref` in Supabase when signed in.

36. **How do you ensure Hindi (Devanagari) and Kannada scripts render crisply across OSes?**
    `app/layout.tsx` loads `Noto_Sans_Devanagari` and `Noto_Sans_Kannada` via `next/font/google` (self-hosted at build time with `display: "swap"`) and appends their CSS variables to `--font-sans` and `--font-display` in `app/globals.css`.

37. **How does switching the UI language affect the Study Assistant?**
    `/api/assistant` checks the `se_locale` cookie (falling back to `profiles.language_pref`) and injects the active language into the Gemini system prompt so answers naturally switch to English, Hindi, or Kannada.

38. **How is the Admin Control Centre protected beyond a database role flag?**
    Signing into `/admin` requires two factors: `profiles.role = 'admin'` in PostgreSQL AND entering the server-only `ADMIN_ACCESS_KEY` in the collapsed `"Have an access key?"` login field, which mints an HMAC-signed `httpOnly` 8-hour cookie verified in both `middleware.ts`, `admin/layout.tsx`, and `/api/explanation-feedback`.

39. **How did you verify Row Level Security across all 27 tables?**
    A transactional PostgreSQL audit script queries `pg_tables` to confirm `rowsecurity = true` on all 27 public tables, then switches roles (`SET LOCAL ROLE anon` / `authenticated` with learner, contributor, and admin JWT claims) to assert blocked cross-user reads, blocked wallet/role tampering, and blocked admin RPCs before rolling back.

40. **How do you prevent secret leaks in Next.js client bundles and Git history?**
    All sensitive values (`GEMINI_API_KEY`, `ADMIN_ACCESS_KEY`, `ADMIN_SESSION_SECRET`) omit the `NEXT_PUBLIC_` prefix, live strictly in `.env.local` (confirmed gitignored via `git check-ignore`), are read only inside Node.js route handlers/server modules, and are never logged or sent in query strings.


---

## v2 Upgrade Viva Questions (41–55)

41. **How did you diagnose and fix 1–2 minute page clicks in SkillExchange?**
    We measured cold/warm TTFB, Postgres RTT (27ms, BLR region), and `EXPLAIN ANALYZE` before editing: removing middleware DB queries, adding 12 partial indexes + `(SELECT auth.uid())` RLS initPlan optimization, caching reference data with `React.cache()`/`unstable_cache()`, switching dev to Turbopack, and lazy-loading Recharts/Framer reduced prod warm TTFB to 10–339ms.

42. **Why did you add an `ancestors UUID[]` column with a GIN index to `categories`?**
    Our VTU curriculum tree spans 7 levels (`Engineering > VTU > Scheme > Branch > Semester > Subject > Module > Topic`) and 48,000+ nodes. Storing a trigger-maintained `ancestors[]` array lets PostgreSQL answer "all videos under CSE or BCS303" in ~11ms via a single GIN index lookup (`id = ANY(ancestors)`) without recursive joins at query time.

43. **How do you prevent the client from ever downloading all 48,000 VTU categories?**
    Every picker (`Library`, `Onboarding`, `Upload`, `Doubts`, `Sessions`, `Admin Tests`) uses a lazy `<CategoryTreePicker />` that fetches direct children on demand via `/api/categories/children?parentId=...` and runs server-side `pg_trgm` fuzzy search over `name` and `subject_code` via `/api/categories/search`.

44. **How is the VTU syllabus data verified and kept maintainable?**
    All 3,290 subjects, 11,861 modules, and 33,071 topics across VTU 2022 & 2025 schemes were extracted strictly from official `vtu.ac.in` syllabus PDFs with `source_url` stored per subject, versioned under `supabase/data/vtu/*.json`, imported via idempotent batched `scripts/import-vtu.mjs`, and extensible via `/admin/curriculum` CSV upload.

45. **How does the shared `credit_escrows` system prevent double-spending or double-payouts under concurrency?**
    `hold_credits()`, `release_escrow()`, and `refund_escrow()` are internal `SECURITY DEFINER` functions (revoked from `anon`/`authenticated`) that acquire `SELECT ... FOR UPDATE` row locks on `credit_wallets` and `credit_escrows`, enforce `UNIQUE(kind, ref_id)` idempotency, and trigger `CHECK (balance >= 0)` on every ledger write.

46. **How do you keep bounty limits, payout splits, and cancellation windows configurable without code redeploys?**
    Every numeric parameter (`bounty_min/max`, `bounty_expiry_days`, `session_free_cancel_hours`, `session_payout_pct`, `chat_pass_cost/days/reply_deadline_hours/payout_pct`, `referral_reward/monthly_cap`) lives in `credit_rules`, read inside SQL RPCs via `get_credit_rule()` and editable inline in `/admin/credits`.

47. **What happens if a Doubt Bounty expires without the asker choosing an answer?**
    Our idempotent `run_maintenance()` job calls `maintain_doubts()` with `FOR UPDATE SKIP LOCKED`: if 0 answers exist, the escrow is refunded in full; if ≥1 answer exists, the top-voted answer (earliest timestamp on ties) is automatically accepted and paid.

48. **How do you prevent a contributor from creating overlapping 1:1 mentoring slots?**
    We enabled `btree_gist` and added a PostgreSQL exclusion constraint `EXCLUDE USING gist (contributor_id WITH =, tstzrange(start_at, end_at, '[)') WITH &&) WHERE (status <> 'cancelled')` on `session_slots`, guaranteeing zero overlaps even under concurrent requests.

49. **How do you prevent two learners from booking the exact same 1:1 session slot simultaneously?**
    `book_slot()` locks the slot row with `SELECT ... FOR UPDATE`, verifies `status = 'open'`, and inserts into `session_bookings` which enforces a `UNIQUE(slot_id)` constraint — the second concurrent transaction fails atomically with no credits debited.

50. **How are 1:1 meeting links and calendar invites handled without paid third-party APIs?**
    When a learner books a slot, `book_slot()` generates an unguessable Jitsi Meet room URL (`https://meet.jit.si/SkillExchange-<24-hex>`) unless the contributor supplied a custom `https://` link, and the UI exports standards-compliant `.ics` calendar files directly in the browser.

51. **How does Paid Chat enforce privacy so even admins cannot snoop on private learner–contributor conversations?**
    RLS policies on `dm_threads`, `dm_passes`, and `dm_messages` grant admin SELECT access *only* when `is_reported_dm_thread(thread_id)` is true (`EXISTS (SELECT 1 FROM dm_reports)`). Unreported private threads return 0 rows even to admins.

52. **How do you guarantee a learner cannot bypass the UI and send messages after a 30-day chat pass expires?**
    Clients have zero direct `INSERT` RLS permission on `dm_messages`. All sends pass through `send_dm_message()`, which checks for a non-expired `active`/`pending_reply` pass, block status, and a 30 msg/min rate limit directly inside PostgreSQL.

53. **How does the Referral system prevent self-referrals, duplicate claims, and referral farming?**
    `referrals` enforces `CHECK (referrer_id <> referee_id)` and `UNIQUE(referee_id)`; dual `+25` rewards trigger only after the referee completes onboarding AND watches/unlocks their first lesson; `referral_monthly_cap` caps monthly payouts per referrer; and `scan_fraud()` flags `referral_burst` patterns (≥5 referrals in 24h).

54. **How are parent/teacher Progress Report share links secured against data leaks and search engine indexing?**
    Each link uses a random 64-hex token stored in `report_share_tokens` with configurable expiry (7/30d), revocation, and name privacy (`first_name`/`hidden`/`full`). Public `/report/share/[token]` sets `robots: noindex, nofollow` and reads strictly through `get_shared_progress_report(token)`, never exposing `user_id` or raw tables.

55. **How does `getSiteUrl()` eliminate localhost redirect bugs across local development and Vercel production?**
    `getSiteUrl()` resolves `NEXT_PUBLIC_SITE_URL` → `VERCEL_PROJECT_PRODUCTION_URL` → `VERCEL_URL` → normalized request origin, fails loudly in Vercel production if resolving to `localhost`, and is used only where absolute URLs are required (auth email redirects, QR codes, referral & share links), while all internal navigation uses relative `<Link>` routes.
