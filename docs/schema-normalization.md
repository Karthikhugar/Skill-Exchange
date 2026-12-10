# SkillExchange — Schema & Normalization Justification (1NF / 2NF / 3NF)

## Table Inventory (Primary Keys & Foreign Keys)

| Table | Primary Key | Foreign Keys | Key Constraints |
|---|---|---|---|
| `profiles` | `id` | `id → auth.users(id)` | `role` enum (`learner\|contributor\|admin`), default `learner` |
| `categories` | `id` | `parent_id → categories(id)` | Self-referencing tree, `slug` UNIQUE, `type` enum |
| `user_topics` | `(user_id, category_id)` | `user_id → profiles(id)`, `category_id → categories(id)` | Trigger enforces max 2 rows per `user_id` |
| `videos` | `id` | `uploader_id → profiles(id)`, `category_id → categories(id)` | `status` enum, `kind` enum (`lesson\|explanation`), `duration_sec >= 0` |
| `video_ratings` | `id` | `user_id → profiles(id)`, `video_id → videos(id)` | `UNIQUE(user_id, video_id)`, `CHECK (rating BETWEEN 1 AND 5)` |
| `video_access` | `id` | `user_id → profiles(id)`, `video_id → videos(id)` | `UNIQUE(user_id, video_id)`, trigger enforces trial rules |
| `playlists` | `id` | `user_id → profiles(id)` | Non-empty `name` check |
| `playlist_items` | `(playlist_id, video_id)` | `playlist_id → playlists(id)`, `video_id → videos(id)` | Pure M:N join table |
| `tests` | `id` | `category_id → categories(id)` | `pass_mark BETWEEN 1 AND 100` (default `60`) |
| `questions` | `id` | `test_id → tests(id)` | `correct_index >= 0`, `options JSONB` |
| `attempts` | `id` | `user_id → profiles(id)`, `test_id → tests(id)`, `explanation_video_id → videos(id)` | `status` enum, `mcq_score`/`explanation_score` 0–50 |
| `credit_wallets` | `user_id` | `user_id → profiles(id)` | `CHECK (balance >= 0)`, trigger-synced from `credit_transactions` |
| `credit_transactions` | `id` | `user_id → profiles(id)` | `type` enum, `status` enum (`held\|released`) |
| `credit_rules` | `key` | — | Parameterized platform economy constants |
| `video_reviews` | `id` | `video_id → videos(id)`, `admin_id → profiles(id)` | Audit trail of admin moderation decisions |
| `chat_conversations` | `id` | `user_id → profiles(id)` | Owner-only RLS |
| `chat_messages` | `id` | `conversation_id → chat_conversations(id)` | `role IN ('user','assistant')`, `video_refs JSONB` |
| `assistant_usage` | `(user_id, window_start)` | `user_id → profiles(id)` | `count >= 0`, hourly rate-limit window |

---

## Normalization Analysis

### First Normal Form (1NF)
- Every table has a clearly defined primary key and atomic scalar attributes (no repeating column groups like `topic1`, `topic2` or `video1`, `video2`).
- Multi-valued relationships are decomposed into junction tables: `user_topics` (user ↔ topics), `playlist_items` (playlist ↔ videos), `video_access` (user ↔ unlocked videos), and `video_ratings` (user ↔ ratings).
- *Intentional pragmatic JSONB*: `questions.options`, `attempts.answers`, and `chat_messages.video_refs` store small, immutable display arrays/snapshots that are never queried relationally via joins.

### Second Normal Form (2NF)
- All tables with composite primary keys (`user_topics(user_id, category_id)`, `playlist_items(playlist_id, video_id)`, `assistant_usage(user_id, window_start)`) contain zero partial dependencies. Every non-key attribute (`created_at`, `count`) depends on the **entire** composite key.
- Single-column surrogate UUID primary keys (`videos`, `tests`, `attempts`, `credit_transactions`, etc.) automatically satisfy 2NF.

### Third Normal Form (3NF)
- Non-key attributes depend *only* on the primary key — no transitive dependencies exist:
  - Category hierarchy (`board/level → subject → topic`) is stored once in `categories` via `parent_id`, rather than duplicating `board_name` and `subject_name` inside `videos` or `tests`.
  - Uploader name/role is stored once in `profiles`, never copied into `videos` or `video_reviews`.
  - Aggregate metrics (`avg_rating`, `rating_count`, `credibility_score`, `total_earned`, `total_spent`, `approved_videos`) are computed dynamically via PostgreSQL **views** (`video_stats`, `uploader_profiles`, `user_credit_summary`, `leaderboard`) rather than stored redundantly, avoiding update anomalies.
  - *Controlled denormalization*: `credit_wallets.balance` caches the sum of released `credit_transactions` to enable `SELECT ... FOR UPDATE` row-level locking and a `CHECK (balance >= 0)` guard against double-spend races. An `AFTER INSERT/UPDATE/DELETE` trigger on `credit_transactions` keeps `credit_wallets.balance` mathematically synchronized at all times.
