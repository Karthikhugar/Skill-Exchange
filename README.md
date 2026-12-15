# SkillExchange

**Learn a skill. Prove it. Earn by teaching it.**

Full-stack peer-verified learning platform with a hierarchical Indian curriculum library, EN/HI/KN multi-language UI, timed MCQ + video explanation assessments with human-in-the-loop AI rubric feedback, verifiable PDF/QR certificates, an atomic credit economy, gamification (XP, streaks, 10 badges, leaderboards), fraud detection, Contributor Studio analytics, installable PWA support, an Admin Control Centre, and a streaming Gemini Study Assistant.

Built with **Next.js App Router (TypeScript)**, **Tailwind CSS**, **Radix UI / shadcn**, **Framer Motion**, **Recharts**, **Lucide Icons**, **Sonner**, **cmdk**, **Zod**, **pdf-lib**, **qrcode**, **@supabase/ssr**, and **Google Gemini API**.

---

## 5-Step Local Setup

1. **Create a Supabase project** at [supabase.com](https://supabase.com) and open **SQL Editor**.
2. **Run migrations & seed** in order:
   - [`supabase/migrations/001_init.sql`](supabase/migrations/001_init.sql) — core tables, RLS, triggers, views, storage buckets.
   - [`supabase/seed.sql`](supabase/seed.sql) — 114-node category tree, 6 demo accounts, 15 approved EN/HI/KN lessons, weighted demo ratings.
   - [`supabase/migrations/002_assessment_credits_admin.sql`](supabase/migrations/002_assessment_credits_admin.sql) — assessments, `credit_rules`, wallet sync & rating-release triggers, `SECURITY DEFINER` RPCs, leaderboard, 6×8 original MCQs.
   - [`supabase/migrations/003_ai.sql`](supabase/migrations/003_ai.sql) — chat tables, 20/hr rate-limit RPC, and rule-based `recommend_videos()` engine.
   - [`supabase/migrations/004_gamification_fraud.sql`](supabase/migrations/004_gamification_fraud.sql) — XP rules/events, streaks, 10 badges, weekly/all-time `RANK()` leaderboards, self-rating/unlock guards, fraud detection views/flags, and held-credit freezing.
   - [`supabase/migrations/005_certificates_analytics.sql`](supabase/migrations/005_certificates_analytics.sql) — verifiable serial `certificates` (`issue_certificate`, anon-safe `verify_certificate`, `revoke_certificate`) and `video_views` playback heartbeat + `contributor_analytics()` RPC.
   - [`supabase/migrations/006_ai_feedback.sql`](supabase/migrations/006_ai_feedback.sql) — `explanation_ai_feedback` table with admin-only write RLS and post-scoring learner visibility.
3. **Configure environment variables**: copy `.env.local.example` to `.env.local` and set:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `GEMINI_API_KEY` *(optional: if omitted, AI falls back gracefully to rule-based recommendations)*
   - `GEMINI_MODEL` *(optional, defaults to `gemini-2.5-flash`)*
4. **Install & run**:
   ```bash
   npm install
   npm run dev
   ```
5. Open [http://localhost:3000](http://localhost:3000).

---

## Promote a User to Admin or Contributor (SQL)

```sql
UPDATE public.profiles p
SET role = 'admin' -- or 'contributor'
FROM auth.users u
WHERE p.id = u.id
  AND u.email = 'your-email@example.com';
```

---

## Documentation & College Evaluation Pack

- [docs/ER-diagram.md](docs/ER-diagram.md) — Mermaid ER diagram of all 27 tables
- [docs/schema-normalization.md](docs/schema-normalization.md) — PK/FK inventory and 1NF/2NF/3NF justification
- [docs/sql-showcase.sql](docs/sql-showcase.sql) — 20 advanced SQL queries (recursive CTE, window functions, fraud views, certificates, analytics, AI rubric calibration) + trigger/RPC demos
- [docs/viva-qa.md](docs/viva-qa.md) — 40 project-specific viva questions & answers
- [docs/demo-script.md](docs/demo-script.md) — 6-minute click-by-click live demo script + offline backup plan
- [docs/architecture.md](docs/architecture.md) — System architecture & user flow diagrams
- [DEPLOY.md](DEPLOY.md) — Vercel + Supabase production deployment guide

### Key Routes
- Public: `/`, `/login`, `/signup`, `/verify/[code]`, `/offline`
- Learners & Contributors: `/dashboard`, `/library`, `/video/[id]`, `/tests`, `/certificates`, `/wallet`, `/achievements`, `/leaderboard`, `/studio`, `/playlists`, `/upload`, `/assistant`, `/profile`
- Admin Control Centre *(requires `role = 'admin'` + access key at `/login`)*: `/admin`, `/admin/review`, `/admin/tests`, `/admin/users`, `/admin/credits`, `/admin/certificates`, `/admin/fraud`


---

## SkillExchange v2 Upgrade Features (Stages 1–9)
- **Speed & Hosting Readiness:** Static landing (`/`), zero middleware DB calls, `React.cache()` + `unstable_cache()`, 12 partial indexes + `(SELECT auth.uid())` RLS initPlan across all 44 tables, Turbopack dev (`npm run dev`), `npm run demo` (production mode), and production-safe `getSiteUrl()` (`NEXT_PUBLIC_SITE_URL` → `VERCEL_PROJECT_PRODUCTION_URL` → `VERCEL_URL`).
- **Official VTU Engineering Curriculum:** 3,290 verified subjects, 11,861 modules, and 33,071 topics across VTU **2022 Scheme** (1st–8th Sem) and **2025 Scheme** (1st–4th Sem) extracted from `vtu.ac.in` (`supabase/data/vtu/*.json`), idempotent importer `scripts/import-vtu.mjs`, lazy `<CategoryTreePicker />` with `pg_trgm` code search, and `/admin/curriculum` CSV uploader.
- **Doubt Bounties (`/doubts`):** Escrowed credit bounties, contributor-only answers, voting, atomic accept/payout, cancel-with-refund, automatic expiry resolution, and `/admin/doubts` moderation.
- **1:1 Mentoring Sessions (`/sessions`):** `btree_gist` non-overlapping contributor slots with weekly recurrence, atomic booking, auto-generated Jitsi Meet rooms (or custom HTTPS links), `.ics` calendar export, free/late/mentor cancellation rules, disputes, and `/admin/sessions`.
- **Contributor–Learner Paid Chat (`/messages`):** 30-day escrowed chat passes, first-reply 70% payout, 72h no-reply auto-refund, live Supabase Realtime messages + typing indicator + read receipts, read-only history after expiry with manual renewal, block/report with 20-message snapshot, and privacy-scoped RLS (admins see reported threads only at `/admin/chat-reports`).
- **Referral Codes (`/referrals`):** Unambiguous 8-char codes, `/signup?ref=CODE` auto-claim, dual `+25` credit reward after onboarding + first lesson, monthly cap, WhatsApp sharing, `referral_burst` fraud scan, and `/admin/referrals`.
- **Progress Reports (`/report` & `/report/share/[token]`):** 30d/90d/all-time learner & contributor analytics, strengths/weak topics, server-side A4 PDF export (`/api/report/pdf`), and revocable `noindex` parent/teacher share links with privacy modes.
- **Realtime Notifications (`/notifications` + Navbar Bell):** Live unread badge & dropdown backed by Supabase Realtime.
