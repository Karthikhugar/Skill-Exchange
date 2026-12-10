# SkillExchange — Entity-Relationship Diagram

Complete final relational schema across all 18 `public` tables (plus `auth.users` managed by Supabase Auth).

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
```
