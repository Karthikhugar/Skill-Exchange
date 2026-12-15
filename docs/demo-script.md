# SkillExchange — 6-Minute Live Demo Script

## Accounts to Prepare Before Presenting
1. **Fresh Learner account** (sign up live, or pre-created `learner@demo.test` — `role = 'learner'`, `onboarded = false` or `true` with `0` credits).
2. **Admin account** (`admin@demo.test` — promoted via `UPDATE public.profiles ... SET role = 'admin'`, opened in a second browser profile or Incognito window so you don't waste time logging out/in).
3. One short sample `.mp4` clip (5–15 seconds, ~2 MB) on your Desktop for instant upload demonstration.

---

## Click-by-Click Walkthrough (6 Minutes)

### 0:00 – 0:45 | Landing, Language Switcher (EN/HI/KN) & Onboarding
- **Path:** `/` → Language switcher (`EN` → `हिन्दी` → `ಕನ್ನಡ` → `EN`) → `/signup` → `/onboarding`
- **Action:** Toggle Dark/Light mode and switch UI language live on the landing page (highlighting crisp Devanagari & Kannada typography via Noto Sans). Sign up a fresh learner and complete the 3-step onboarding (track, language, 2 trial topics).
- **Say:** *"Learners can switch English, Hindi, or Kannada anytime without route reloads, and every learner gets 2 free trial topics enforced by PostgreSQL triggers."*

### 0:45 – 1:40 | Dashboard, Skill Library & Free Trial Gate
- **Path:** `/dashboard` → `/library` → `/video/[id]`
- **Action:** Point out animated stats (`0` credits, `0/2` trials), Top-5 Leaderboard, and the SQL-powered **"Recommended for you"** carousel. Press **`Ctrl/Cmd + K`** to jump to a Dynamic Programming lesson. Click **"Use free trial (2/2 left)"** → video unlocks instantly, switch playback speed to `1.25x`, click a 5-star rating (optimistic update), and save to a new playlist.
- **Say:** *"Private videos stream via 1-hour signed URLs. Ratings from the last 90 days carry 2× weight in the credibility score."*

### 1:40 – 2:30 | AI Learning Assistant (Topic Help & Recommendations)
- **Path:** Video page → **"Ask AI about this topic"** → `/assistant`
- **Action:** Click **"Ask AI about this topic"** on the video page (highlight the honest notice: answers about the topic/metadata, not audio). Send the prefilled prompt, then click quick-reply chip **"Recommend my next video"** to show clickable lesson cards rendered directly inside the streaming chat.
- **Say:** *"Gemini runs strictly server-side with 5 read-only tools bound to the user's Supabase RLS session, capped at 20 messages/hour, with an automatic rule-based fallback."*

### 2:30 – 3:45 | Skill Assessment, AI Explanation Feedback & Verifiable Certificate
- **Path:** `/tests` → `/tests/[id]` → `/tests/[id]/explain` → (Admin window) `/admin/review` → `/certificates` → (Incognito) `/verify/[code]`
- **Action:** Open a Skill Test, demonstrate keyboard shortcuts (`1–4`, `←/→`, `F` flag), submit MCQs → show score ring + post-submit answer reveal. Submit an explanation clip. In the Admin window (`/admin/review` → **Explanations**), click **"Generate AI feedback"** to display the 4-criterion rubric, strengths, improvements, and **"Apply suggestion"** (emphasizing *"AI suggestion. Admin decision is final."*), then submit the final score. Refresh the Learner window to show Contributor promotion, `+50` credits, AI strengths/improvements feedback, and click **"Get certificate"** → download the A4 PDF with QR code and verify it in Incognito at `/verify/[code]` (**VALID**, no login).
- **Say:** *"AI assists the reviewer with a Zod-validated rubric, but only the human admin submits grades. Passed attempts mint tamper-proof serial certificates verifiable publicly without login."*

### 3:45 – 4:45 | Credit Wallet, Atomic Unlock, Gamification & Contributor Studio
- **Path:** `/wallet` → `/video/[locked-id]` → `/achievements` → `/leaderboard` → `/studio`
- **Action:** Show `+50` `test_reward` in `/wallet`, unlock a locked lesson (`-10` learner, `+7` uploader), open `/achievements` (10 badges + XP progress) and `/leaderboard` (Weekly/All-time `RANK()`), then open `/studio` to show Contributor Analytics (30d views via 15s playback heartbeat, rating distribution, weekly earnings, per-video drill-down).
- **Say:** *"Clients can never mutate wallets or XP directly—atomic `SECURITY DEFINER` RPCs handle unlocks, idempotent XP, and contributor analytics."*

### 4:45 – 6:00 | Admin Control Centre (Fraud, Certificates, Rules) & Installable PWA
- **Path:** (Admin window) `/admin` → `/admin/fraud` → `/admin/certificates` → `/admin/credits` + Navbar **"Install app"**
- **Action:** Show `/admin` overview charts, run **"Run scan"** on `/admin/fraud` (explaining rating ring detection + held-credit freeze), show `/admin/certificates` revocation, edit `credit_rules` on `/admin/credits`, and point out the installable PWA button + `/offline` fallback.
- **Say:** *"All 27 tables and storage buckets enforce RLS across anon, learner, contributor, and admin roles, with strict CSP headers and installable PWA support."*

---

## Offline / Internet-Failure Backup Plan
1. **If Gemini API fails or quota hits:** Keep going seamlessly—`/api/assistant` automatically switches to `buildFallbackReply()` using live PostgreSQL tools (`recommend_videos`, `get_my_credits`, `get_my_progress`), and the Dashboard carousel works 100% in SQL.
2. **If venue Wi-Fi drops completely:**
   - Have a **2-minute pre-recorded screen capture** (`demo-backup.mp4`) saved locally showing the live flow end-to-end.
   - Keep **screenshots** of `/admin` charts, `/tests/[id]` score ring, `/wallet` ledger, and Supabase RLS policy tables in a local slide deck.
   - Present the codebase & architecture directly using `docs/ER-diagram.md`, `docs/architecture.md`, `docs/sql-showcase.sql`, and `supabase/migrations/001–006.sql` in your editor.


---

## 6-Minute v2 Full Feature Demo Script

1. **0:00–0:45 — Instant Static Landing & Official VTU Curriculum (`/`, `/library`):**
   - Show instant static landing render (`10ms`), switch language EN/HI/KN, log in as learner.
   - Open `/library` → search **`BCS303`** or drill `Engineering › VTU › 2022 Scheme › Computer Science & Engineering › Semester 3` in the lazy tree picker (zero full-tree fetch!).
2. **0:45–1:45 — Doubt Bounty Escrow (`/doubts`):**
   - Click **Post a doubt**, choose a VTU subject (`BCS401`), set bounty slider to 20 credits (show live balance-after preview), submit → 20 credits held in `credit_escrows`.
   - Switch to contributor account → submit answer → switch back to asker → upvote & **Accept answer** → show instant `+20` credit payout + Realtime bell notification!
3. **1:45–2:45 — 1:1 Mentoring Sessions (`/sessions`):**
   - As contributor (with ≥1 approved lesson), open **My Availability** → publish a recurring weekly slot (mention PostgreSQL `btree_gist` non-overlap constraint!).
   - As learner, browse slots → book slot → show auto-generated **Jitsi Meet** room link + click **`.ics`** calendar download → show **Complete & Rate** releasing 90% payout!
4. **2:45–3:45 — Contributor–Learner Paid Chat (`/messages`):**
   - From a video page, click **Chat with contributor** → unlock 30-day pass (100 credits escrowed; 72h auto-refund if unreplied).
   - Send a live message → watch Realtime delivery + typing indicator + read receipts → contributor replies (first reply releases 70% payout!). Highlight the privacy note (admins cannot view unreported chats).
5. **3:45–4:45 — Referrals & Progress Report (`/referrals`, `/report`):**
   - Open `/referrals` → show 8-char code, `getSiteUrl()` invite link, WhatsApp share button, and monthly cap progress bar (`x/10`).
   - Open `/report` → toggle `30d / 90d / All time`, click **Download PDF** (open the server-generated A4 PDF with page numbers), then click **Share link** (7d, First name only) and open `/report/share/[token]` in an Incognito window!
6. **4:45–6:00 — Admin Control Centre (`/admin`):**
   - Sign in with the collapsed **"Have an access key?"** 2FA field → open `/admin` → click **Run maintenance**, inspect `/admin/curriculum` (VTU CSV import), `/admin/doubts`, `/admin/sessions`, `/admin/chat-reports` (reported threads only), `/admin/referrals`, `/admin/fraud`, and `/admin/credits` (live rule editor).
