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
