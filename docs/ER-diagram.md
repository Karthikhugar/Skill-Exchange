# SkillExchange — Entity-Relationship Diagram

Complete final relational schema across all 27 `public` tables (plus `auth.users` managed by Supabase Auth).

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1:1 id"
    PROFILES ||--|| CREDIT_WALLETS : "1:1 user_id"
    PROFILES ||--o{ USER_TOPICS : "picks max 2"
    CATEGORIES ||--o{ CATEGORIES : "parent_id tree"
    CATEGORIES ||--o{ USER_TOPICS : "category_id"
    PROFILES ||--o{ VIDEOS : "uploads"
    CATEGORIES ||--o{ VIDEOS : "topic category_id"
    PROFILES ||--o{ VIDEO_RATINGS : "rates"
    VIDEOS ||--o{ VIDEO_RATINGS : "rated by"
    PROFILES ||--o{ VIDEO_ACCESS : "unlocks"
    VIDEOS ||--o{ VIDEO_ACCESS : "granted via trial/credits"
    PROFILES ||--o{ PLAYLISTS : "owns"
    PLAYLISTS ||--o{ PLAYLIST_ITEMS : "contains"
    VIDEOS ||--o{ PLAYLIST_ITEMS : "saved in"
    CATEGORIES ||--o{ TESTS : "assesses topic"
    TESTS ||--o{ QUESTIONS : "has MCQs"
    PROFILES ||--o{ ATTEMPTS : "takes"
    TESTS ||--o{ ATTEMPTS : "attempted"
    VIDEOS ||--o{ ATTEMPTS : "explanation_video_id"
    PROFILES ||--o{ CREDIT_TRANSACTIONS : "ledger entries"
    VIDEOS ||--o{ VIDEO_REVIEWS : "reviewed"
    PROFILES ||--o{ VIDEO_REVIEWS : "admin_id"
    PROFILES ||--o{ CHAT_CONVERSATIONS : "owns"
    CHAT_CONVERSATIONS ||--o{ CHAT_MESSAGES : "contains"
    PROFILES ||--o{ ASSISTANT_USAGE : "hourly rate limit"
    PROFILES ||--|| USER_STATS : "1:1 XP & streaks"
    PROFILES ||--o{ XP_EVENTS : "earns XP"
    XP_RULES ||--o{ XP_EVENTS : "rule key"
    PROFILES ||--o{ USER_BADGES : "earns"
    BADGES ||--o{ USER_BADGES : "awarded as"
    PROFILES ||--o{ FRAUD_FLAGS : "flagged user_id"
    PROFILES ||--o{ FRAUD_FLAGS : "resolved_by admin"
    PROFILES ||--o{ CERTIFICATES : "earns"
    ATTEMPTS ||--o| CERTIFICATES : "1:1 passed attempt"
    TESTS ||--o{ CERTIFICATES : "certifies"
    PROFILES ||--o{ CERTIFICATES : "revoked_by admin"
    VIDEOS ||--o{ VIDEO_VIEWS : "watched in"
    PROFILES ||--o{ VIDEO_VIEWS : "viewer_id"
    ATTEMPTS ||--o| EXPLANATION_AI_FEEDBACK : "1:1 AI rubric"

    PROFILES {
        uuid id PK
        text full_name
        user_role role
        text education_level
        text language_pref
        boolean onboarded
        timestamptz created_at
    }
    CATEGORIES {
        uuid id PK
        uuid parent_id FK
        text name
        category_type type
        text slug UK
    }
    USER_TOPICS {
        uuid user_id PK,FK
        uuid category_id PK,FK
    }
    VIDEOS {
        uuid id PK
        uuid uploader_id FK
        uuid category_id FK
        text title
        text language
        text storage_path
        int duration_sec
        video_status status
        video_kind kind
    }
    VIDEO_RATINGS {
        uuid id PK
        uuid user_id FK
        uuid video_id FK
        smallint rating
        timestamptz created_at
    }
    VIDEO_ACCESS {
        uuid id PK
        uuid user_id FK
        uuid video_id FK
        video_access_via via
        timestamptz created_at
    }
    PLAYLISTS {
        uuid id PK
        uuid user_id FK
        text name
    }
    PLAYLIST_ITEMS {
        uuid playlist_id PK,FK
        uuid video_id PK,FK
    }
    TESTS {
        uuid id PK
        uuid category_id FK
        text title
        int pass_mark
        text difficulty
        int time_limit_min
    }
    QUESTIONS {
        uuid id PK
        uuid test_id FK
        text text
        jsonb options
        smallint correct_index
    }
    ATTEMPTS {
        uuid id PK
        uuid user_id FK
        uuid test_id FK
        uuid explanation_video_id FK
        numeric mcq_score
        numeric explanation_score
        numeric total
        boolean passed
        attempt_status status
    }
    CREDIT_WALLETS {
        uuid user_id PK,FK
        int balance
        timestamptz updated_at
    }
    CREDIT_TRANSACTIONS {
        uuid id PK
        uuid user_id FK
        int amount
        credit_tx_type type
        credit_tx_status status
        uuid ref_id
    }
    CREDIT_RULES {
        text key PK
        numeric value
        text description
    }
    VIDEO_REVIEWS {
        uuid id PK
        uuid video_id FK
        uuid admin_id FK
        video_status decision
        text note
    }
    CHAT_CONVERSATIONS {
        uuid id PK
        uuid user_id FK
        text title
    }
    CHAT_MESSAGES {
        uuid id PK
        uuid conversation_id FK
        text role
        text content
        jsonb video_refs
    }
    ASSISTANT_USAGE {
        uuid user_id PK,FK
        timestamptz window_start PK
        int count
    }
    XP_RULES {
        text key PK
        int xp
        text description
    }
    XP_EVENTS {
        uuid id PK
        uuid user_id FK
        text type FK
        int xp
        uuid ref_id
        date day_key
        timestamptz created_at
    }
    USER_STATS {
        uuid user_id PK,FK
        int xp
        int level
        int current_streak
        int longest_streak
        date last_active_date
    }
    BADGES {
        uuid id PK
        text code UK
        text name
        text icon
        text criteria_text
        int target_value
    }
    USER_BADGES {
        uuid user_id PK,FK
        uuid badge_id PK,FK
        timestamptz awarded_at
    }
    FRAUD_FLAGS {
        uuid id PK
        text type
        uuid user_id FK
        jsonb details
        text status
        text fingerprint UK
        uuid resolved_by FK
    }
    CERTIFICATES {
        uuid id PK
        uuid user_id FK
        uuid attempt_id UK,FK
        uuid test_id FK
        text code UK
        numeric score
        timestamptz issued_at
        boolean revoked
        text revoked_reason
        uuid revoked_by FK
    }
    VIDEO_VIEWS {
        uuid id PK
        uuid video_id FK
        uuid viewer_id FK
        int watched_seconds
        text session_id
        timestamptz created_at
        timestamptz updated_at
    }
    EXPLANATION_AI_FEEDBACK {
        uuid id PK
        uuid attempt_id UK,FK
        int suggested_score
        jsonb rubric
        text[] strengths
        text[] improvements
        text summary
        text model
        timestamptz created_at
    }
```
