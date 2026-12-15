# SkillExchange — System Architecture & User Flow

## System Architecture

```mermaid
flowchart TB
    subgraph Client["Browser (Next.js App Router + React 19 + PWA + i18n)"]
        UI["UI Pages & Components\nTailwind · Radix · Framer Motion · Recharts · EN/HI/KN i18n"]
        REC["Webcam Recorder\nMediaRecorder API + XHR Upload"]
        AIUI["Study Assistant Drawer & /assistant\nSSE Stream Reader + Markdown"]
        SW["Service Worker (public/sw.js)\nStatic Shell Cache + /offline Fallback"]
    end

    subgraph Server["Next.js Server (Vercel / Node.js)"]
        MW["middleware.ts\nAuth, Onboarding & Admin 2FA Cookie Guard"]
        RSC["Server Components\nSSR Data Loading via @supabase/ssr + getT()"]
        PLAY["GET /api/videos/[id]/play\nAccess Check -> 1h Signed URL"]
        CERTPDF["GET /api/certificates/[code]/pdf\npdf-lib A4 Landscape + QR Code"]
        AIFB["POST /api/explanation-feedback\nAdmin 2FA · Inline <=19MB / Files API · Zod"]
        AIAPI["POST /api/assistant\nZod · 20/hr Rate Limit · Tool Loop · SSE"]
    end

    subgraph Supabase["Supabase Platform"]
        AUTH["Supabase Auth (JWT Cookies)"]
        DB["PostgreSQL + RLS (27 Tables)\nTriggers · Views · SECURITY DEFINER RPCs"]
        STG["Supabase Storage\nvideos (private) · thumbnails (public)"]
    end

    subgraph External["AI Provider (Server-Only)"]
        GEM["Google Gemini REST API\nGEMINI_API_KEY (header-only)"]
    end

    UI --> MW --> RSC
    UI --> PLAY
    UI --> CERTPDF
    UI --> SW
    REC -->|Bearer JWT XHR| STG
    AIUI -->|POST + SSE| AIAPI

    RSC --> AUTH
    RSC --> DB
    PLAY --> DB
    PLAY --> STG
    CERTPDF -->|verify_certificate RPC| DB
    UI -->|Admin Review| AIFB
    AIFB -->|Signed URL + Save Rubric| STG
    AIFB -->|Multimodal JSON| GEM
    AIFB --> DB
    AIAPI -->|User Session RLS| DB
    AIAPI -->|Function Calling + Stream| GEM
    AIAPI -.->|Fallback if key missing/error| DB
```

---

## Core User Journey Flow

```mermaid
flowchart LR
    A["Landing /"] --> B["Signup / Login"]
    B --> C["3-Step Onboarding\nTrack · Language · 2 Trial Topics"]
    C --> D["Dashboard\nStats · Leaderboard · Recommendations"]
    D --> E["Skill Library /library\nTree Filter · Search · Credibility"]
    E --> F["Video Player /video/[id]"]
    F -->|Topic match & <2 trials| G["Free Trial Unlock"]
    F -->|Has credits| H["Atomic Credit Unlock\n-10 Learner / +7 Uploader"]
    F -->|Need topic help| I["AI Assistant Drawer\nStreaming + Video Cards"]
    D --> J["Skill Tests /tests"]
    J --> K["Timed MCQs (50 pts)\nServer-Graded"]
    K --> L["Explanation Clip (50 pts)\nWebcam or Upload"]
    L --> M["Admin Review /admin/review"]
    M -->|Pass >= 60| N["Contributor Role + 50 Credits"]
    N --> O["Upload Studio /upload & Analytics /studio\n+30 Held -> Released at 5 ratings >= 3.5"]
    N --> P["Certificates /certificates\nA4 PDF + QR -> Public /verify/code"]
```

## Key Architectural Decisions
- **Zero Trust Client:** Credit balances, test answers (`questions.correct_index`), role upgrades, and private videos are never trusted to client state—enforced in PostgreSQL RLS + `SECURITY DEFINER` RPCs.
- **Session-Scoped AI Tools:** Every assistant tool runs through the authenticated user's `@supabase/ssr` client, ensuring the AI can never read another user's credits, chats, or private explanation videos.
- **Graceful Degradation:** Rule-based SQL `recommend_videos()` powers both the Dashboard carousel and the AI assistant's offline fallback mode.


## v2 Architecture Additions (Stages 1–8)
- **Shared Escrow Engine (`009`):** `credit_escrows` + row-locked `SECURITY DEFINER` `hold_credits` / `release_escrow` / `refund_escrow` (revoked from client roles) unify Doubt Bounties, 1:1 Sessions, and Paid Chat Passes under one auditable `credit_transactions` ledger driven by `credit_rules`.
- **Lazy VTU Curriculum Engine (`008`):** 48,000+ official `vtu.ac.in` nodes (`2022` & `2025` schemes) stored with trigger-maintained `ancestors UUID[]` (GIN index) + `pg_trgm` fuzzy search APIs (`/api/categories/{children,search,breadcrumbs}`) so clients never load the full tree.
- **Realtime Layer (`009`, `012`):** Supabase Realtime `postgres_changes` powers live navbar notifications (`notifications`), live mentor chat (`dm_messages`, `dm_passes`), and ephemeral typing broadcasts (`typing:<threadId>`).
- **Idempotent Maintenance (`009`–`012`):** `run_maintenance()` (60s-throttled lazy trigger + Admin button) expires/auto-resolves doubts, sends 1h session reminders, auto-releases undisputed sessions, and refunds unreplied 72h chat passes.
- **Parent/Teacher Reporting (`014`):** Server-side portrait A4 PDF export (`/api/report/pdf` via `pdf-lib`) + revocable, non-indexed `/report/share/[token]` links served strictly through anon-safe `get_shared_progress_report()`.
