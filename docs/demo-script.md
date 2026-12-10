# SkillExchange — 5-Minute Live Demo Script

## Accounts to Prepare Before Presenting
1. **Fresh Learner account** (sign up live, or pre-created `learner@demo.test` — `role = 'learner'`, `onboarded = false` or `true` with `0` credits).
2. **Admin account** (`admin@demo.test` — promoted via `UPDATE public.profiles ... SET role = 'admin'`, opened in a second browser profile or Incognito window so you don't waste time logging out/in).
3. One short sample `.mp4` clip (5–15 seconds, ~2 MB) on your Desktop for instant upload demonstration.

---

## Click-by-Click Walkthrough (5 Minutes)

### 0:00 – 0:45 | Landing, Onboarding & Personalization
- **Path:** `/` → **Get started** (`/signup`) → `/onboarding`
- **Action:** Show the animated hero ("Learn a skill. Prove it. Earn by teaching it."), toggle Dark/Light mode briefly, then sign up a fresh learner. Complete the 3-step stepper: select track (`Engineering`), language (`English`), and pick 2 trial topics (e.g., *Dynamic Programming Patterns* + *SQL Joins & Indexing*).
- **Say:** *"Every learner starts with 2 free trial topics enforced at the PostgreSQL trigger layer—no subscriptions up front."*

### 0:45 – 1:40 | Dashboard, Skill Library & Free Trial Gate
- **Path:** `/dashboard` → `/library` → `/video/[id]`
- **Action:** Point out animated stats (`0` credits, `0/2` trials), Top-5 Leaderboard, and the SQL-powered **"Recommended for you"** carousel. Press **`Ctrl/Cmd + K`** to jump to a Dynamic Programming lesson. Click **"Use free trial (2/2 left)"** → video unlocks instantly, switch playback speed to `1.25x`, click a 5-star rating (optimistic update), and save to a new playlist.
- **Say:** *"Private videos stream via 1-hour signed URLs. Ratings from the last 90 days carry 2× weight in the credibility score."*

### 1:40 – 2:30 | AI Learning Assistant (Topic Help & Recommendations)
- **Path:** Video page → **"Ask AI about this topic"** → `/assistant`
- **Action:** Click **"Ask AI about this topic"** on the video page (highlight the honest notice: answers about the topic/metadata, not audio). Send the prefilled prompt, then click quick-reply chip **"Recommend my next video"** to show clickable lesson cards rendered directly inside the streaming chat.
- **Say:** *"Gemini runs strictly server-side with 5 read-only tools bound to the user's Supabase RLS session, capped at 20 messages/hour, with an automatic rule-based fallback."*

### 2:30 – 3:30 | Skill Assessment → Contributor Promotion & Credits
- **Path:** `/tests` → `/tests/[id]` → `/tests/[id]/explain` → (Admin window) `/admin/review`
- **Action:** Open a Skill Test, demonstrate keyboard shortcuts (`1–4`, `←/→`, `F` flag, review grid), submit MCQs → show animated score ring + post-submit answer reveal. On `/explain`, show webcam `MediaRecorder` or upload your short sample clip → submit → show the 4-step **"Pending admin review"** timeline. Switch to Admin window → `/admin/review` → **Explanations** tab → slide score to `45/50` → submit. Refresh Learner window to show **"You're now a Contributor 🎉"** + `+50` credits!
- **Say:** *"Correct MCQ answers are hidden behind RLS until submission. Passing atomically upgrades the learner to Contributor and awards +50 credits once per test."*

### 3:30 – 4:25 | Credit Wallet, Atomic Unlock & Upload Studio
- **Path:** `/wallet` → `/video/[locked-id]` → `/upload`
- **Action:** Show the `+50` `test_reward` entry in `/wallet` (and demo **Buy credits** modal). Open a locked lesson outside the 2 trial topics → click **"Unlock for 10 credits"** → confirm balance-after dialog → instant unlock (`-10` learner, `+7` uploader earning). Open `/upload` (now unlocked!) to show drag-drop, frame thumbnail capture, and cascading Board→Subject→Topic selects.
- **Say:** *"Clients can never write `credit_wallets` directly; `unlock_video()` locks the row with `FOR UPDATE` so double-spends or negative balances are impossible."*

### 4:25 – 5:00 | Admin Control Centre
- **Path:** (Admin window) `/admin` → `/admin/tests` → `/admin/users` → `/admin/credits`
- **Action:** Show the 4 live Recharts analytics charts on `/admin`, open `/admin/credits` to show live editable `credit_rules` (`unlock_cost`, `uploader_share_pct`, etc.), and close on the security guarantee.
- **Say:** *"All 18 tables and storage buckets enforce RLS, verified across anon, learner, contributor, and admin roles."*

---

## Offline / Internet-Failure Backup Plan
1. **If Gemini API fails or quota hits:** Keep going seamlessly—`/api/assistant` automatically switches to `buildFallbackReply()` using live PostgreSQL tools (`recommend_videos`, `get_my_credits`, `get_my_progress`), and the Dashboard carousel works 100% in SQL.
2. **If venue Wi-Fi drops completely:**
   - Have a **2-minute pre-recorded screen capture** (`demo-backup.mp4`) saved locally showing the live flow end-to-end.
   - Keep **screenshots** of `/admin` charts, `/tests/[id]` score ring, `/wallet` ledger, and Supabase RLS policy tables in a local slide deck.
   - Present the codebase & architecture directly using `docs/ER-diagram.md`, `docs/architecture.md`, `docs/sql-showcase.sql`, and `supabase/migrations/001–003.sql` in your editor.
