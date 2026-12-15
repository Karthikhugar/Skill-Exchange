# SkillExchange — Production Deployment Guide (Vercel + Supabase)

## 1. Prepare Supabase Project
1. Create or open your production project on [supabase.com](https://supabase.com).
2. In **SQL Editor**, run these scripts in exact order:
   - `supabase/migrations/001_init.sql`
   - `supabase/seed.sql`
   - `supabase/migrations/002_assessment_credits_admin.sql`
   - `supabase/migrations/003_ai.sql`
   - `supabase/migrations/004_gamification_fraud.sql`
   - `supabase/migrations/005_certificates_analytics.sql`
   - `supabase/migrations/006_ai_feedback.sql`
   - `supabase/migrations/007_perf_indexes_rls.sql`
3. Verify under **Storage** that two buckets exist: `videos` (**Private**) and `thumbnails` (**Public**).
4. **Demo Email Setting:** Under **Authentication → Providers → Email**, toggle **Confirm email** OFF if you want instant frictionless signups during live college demos (keep ON for public production).

## 2. Push Code to GitHub
```bash
git init
git add .
git commit -m "Initial SkillExchange release (Prompts 1-3)"
git branch -M main
git remote add origin https://github.com/<your-username>/skillexchange.git
git push -u origin main
```
> Verify `.env.local` is NOT tracked (`git status` must not show `.env.local`; it is excluded in `.gitignore`).

## 3. Import & Configure on Vercel
1. Go to [vercel.com/new](https://vercel.com/new) and import your GitHub repository.
2. Framework preset: **Next.js** (auto-detected). Keep default build command `npm run build`.
3. Add the following **Environment Variables** (Production & Preview):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_SITE_URL` *(e.g. `https://skillexchange.vercel.app` — required for absolute email redirects, certificate QR codes, and referral links; falls back to `VERCEL_PROJECT_PRODUCTION_URL` / `VERCEL_URL` on Vercel)*
   - `ADMIN_ACCESS_KEY` *(Server-only — second-factor key for `/admin` login)*
   - `ADMIN_SESSION_SECRET` *(Server-only — HMAC secret for signed 8h admin cookies)*
   - `GEMINI_API_KEY` *(Server-only — NEVER prefix with `NEXT_PUBLIC_`; optional fallback if omitted)*
   - `GEMINI_MODEL` *(Optional, defaults to `gemini-2.5-flash`)*
4. Click **Deploy**.

## 4. Configure Supabase Auth URLs & Storage CORS
1. Copy your deployed Vercel domain (e.g. `https://skillexchange.vercel.app`).
2. In **Supabase → Authentication → URL Configuration**:
   - **Site URL:** `https://skillexchange.vercel.app`
   - **Redirect URLs:** add:
     - `https://skillexchange.vercel.app/auth/callback`
     - `http://localhost:3000/auth/callback`
3. **Storage CORS:** Supabase Storage allows browser uploads with Bearer JWTs from any origin by default. If you configure a custom domain or strict CORS policy, allow `POST`, `PUT`, `GET`, `HEAD`, `OPTIONS` from `https://skillexchange.vercel.app`.

## 5. Promote Your Admin Account
Sign up with your admin email on the deployed app, complete onboarding, then run in **Supabase → SQL Editor**:
```sql
UPDATE public.profiles p
SET role = 'admin'
FROM auth.users u
WHERE p.id = u.id AND u.email = 'your-admin@example.com';
```

## 6. Post-Deploy Verification Checklist
- [ ] `/` loads cleanly with dark mode default, Open Graph metadata, and security headers (`X-Frame-Options: DENY`, CSP).
- [ ] Signup → `/onboarding` → `/dashboard` works without console or network errors.
- [ ] `/library` search/filters/pagination & `Cmd/Ctrl+K` work; only `kind='lesson'` videos appear.
- [ ] Free trial unlock plays video via `/api/videos/[id]/play`; credit unlock updates wallet atomically.
- [ ] `/tests` MCQ submission + `/tests/[id]/explain` webcam/file upload → `/admin/review` grading promotes learner & awards `+50` credits.
- [ ] Floating AI drawer & `/assistant` stream responses with clickable video cards (and fall back cleanly if `GEMINI_API_KEY` is unset).
- [ ] Non-admin visiting `/admin` is redirected to `/dashboard`.
