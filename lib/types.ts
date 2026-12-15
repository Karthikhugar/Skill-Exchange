export type UserRole = "learner" | "contributor" | "admin";
export type CategoryType =
  | "board"
  | "level"
  | "university"
  | "scheme"
  | "branch"
  | "semester"
  | "subject"
  | "module"
  | "topic";
export type VideoStatus = "pending" | "approved" | "rejected";
export type VideoKind = "lesson" | "explanation";
export type VideoAccessVia = "trial" | "credits";
export type AttemptStatus = "in_progress" | "pending_review" | "passed" | "failed";
export type CreditTxType =
  | "test_reward"
  | "upload_reward"
  | "unlock_spend"
  | "uploader_earning"
  | "purchase"
  | "escrow_hold"
  | "escrow_refund"
  | "bounty_payout"
  | "session_payout"
  | "chat_payout"
  | "referral_reward";
export type CreditTxStatus = "held" | "released" | "frozen";

export interface Profile {
  id: string;
  full_name: string;
  role: UserRole;
  education_level: string | null;
  language_pref: string;
  onboarded: boolean;
  created_at: string;
}

export interface Category {
  id: string;
  parent_id: string | null;
  name: string;
  type: CategoryType;
  slug: string;
  subject_code?: string | null;
  scheme?: string | null;
  semester?: number | null;
  credits?: number | null;
  source_url?: string | null;
  ancestors?: string[];
  has_children?: boolean;
  breadcrumb?: string;
}

export interface CategoryTreeNode extends Category {
  children: CategoryTreeNode[];
}

export interface VideoStats {
  video_id: string;
  avg_rating: number;
  rating_count: number;
  credibility_score: number;
}

export interface UploaderProfile {
  id: string;
  full_name: string;
  role: UserRole;
  approved_video_count: number;
  uploader_credibility: number;
}

export interface VideoRecord {
  id: string;
  uploader_id: string;
  category_id: string;
  title: string;
  description: string;
  language: string;
  storage_path: string;
  thumbnail_url: string | null;
  duration_sec: number;
  status: VideoStatus;
  kind?: VideoKind;
  created_at: string;
}

export interface TestRecord {
  id: string;
  category_id: string;
  title: string;
  pass_mark: number;
  difficulty: string;
  time_limit_min: number;
  created_at: string;
}

export interface QuestionClient {
  id: string;
  test_id: string;
  text: string;
  options: string[];
}

export interface QuestionAdmin extends QuestionClient {
  correct_index: number;
}

export interface AttemptRecord {
  id: string;
  user_id: string;
  test_id: string;
  mcq_score: number;
  explanation_video_id: string | null;
  explanation_score: number | null;
  total: number;
  passed: boolean;
  status: AttemptStatus;
  started_at: string;
  submitted_at: string | null;
  admin_note: string | null;
  created_at: string;
}

export interface CreditSummary {
  user_id: string;
  balance: number;
  held: number;
  total_earned: number;
  total_spent: number;
}

export interface CreditTransaction {
  id: string;
  user_id: string;
  amount: number;
  type: CreditTxType;
  status: CreditTxStatus;
  ref_id: string | null;
  created_at: string;
}

export interface CreditEscrow {
  id: string;
  kind: "doubt" | "session" | "chat_pass";
  ref_id: string;
  payer_id: string;
  payee_id: string | null;
  amount: number;
  status: "held" | "released" | "refunded";
  created_at: string;
  resolved_at: string | null;
}

export interface AppNotification {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export interface CreditRule {
  key: string;
  value: number;
  description: string;
  updated_at?: string;
}

export interface LeaderboardEntry {
  user_id: string;
  full_name: string;
  role: UserRole;
  approved_videos: number;
  avg_credibility: number;
  total_ratings: number;
}

export interface VideoRef {
  video_id: string;
  title: string;
  language: string;
  thumbnail_url: string | null;
  duration_sec: number;
  category_name?: string | null;
  uploader_name?: string | null;
  avg_rating?: number;
  credibility_score?: number;
  reason?: string;
}

export interface RecommendedVideo extends VideoRef {
  description: string;
  category_id: string;
  subject_name: string | null;
  root_name: string | null;
  rating_count: number;
  score: number;
}

export interface ChatConversation {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  video_refs: VideoRef[];
  created_at: string;
}

export interface UserStats {
  user_id: string;
  xp: number;
  level: number;
  current_streak: number;
  longest_streak: number;
  last_active_date: string | null;
}

export interface XpEvent {
  id: string;
  user_id: string;
  type: string;
  xp: number;
  ref_id: string | null;
  created_at: string;
}

export interface BadgeProgress {
  badge_id: string;
  code: string;
  name: string;
  description: string;
  icon: string;
  criteria_text: string;
  target_value: number;
  current_value: number;
  unlocked: boolean;
  awarded_at: string | null;
}

export interface XpLeaderboardRow {
  rank: number;
  rank_change: number;
  user_id: string;
  full_name: string;
  level: number;
  xp: number;
}

export type FraudFlagType =
  | "suspicious_rating_pair"
  | "rapid_rater"
  | "concentrated_rater";

export type FraudFlagStatus = "open" | "dismissed" | "actioned";

export interface FraudFlag {
  id: string;
  type: FraudFlagType;
  user_id: string;
  details: Record<string, unknown>;
  status: FraudFlagStatus;
  created_at: string;
  resolved_at: string | null;
}

export type AccessState = "unlocked" | "trial_eligible" | "locked";

export interface EnrichedVideo extends VideoRecord {
  stats: VideoStats;
  uploader: UploaderProfile | null;
  category: Category | null;
  subject: Category | null;
  root: Category | null;
  access_state: AccessState;
  access_via: VideoAccessVia | null;
}

export interface Playlist {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
}

export interface PlaylistWithCount extends Playlist {
  video_ids: string[];
}

export interface CertificateRecord {
  id: string;
  user_id: string;
  attempt_id: string;
  test_id: string;
  code: string;
  score: number;
  issued_at: string;
  revoked: boolean;
  revoked_reason: string | null;
  revoked_at: string | null;
  revoked_by: string | null;
  test_title?: string;
  topic_name?: string;
  recipient_name?: string;
}

export interface PublicCertificateVerification {
  status: "valid" | "revoked" | "not_found";
  code?: string;
  recipient_name?: string;
  skill_title?: string;
  score?: number;
  issued_at?: string;
}

export interface ContributorAnalyticsSummary {
  total_views: number;
  period_views: number;
  total_watch_seconds: number;
  period_watch_seconds: number;
  avg_rating: number;
  total_ratings: number;
  credits_earned: number;
  credits_held: number;
  total_videos: number;
  approved_videos: number;
}

export interface ContributorVideoAnalytics {
  id: string;
  title: string;
  status: VideoStatus;
  language: string;
  duration_sec: number;
  created_at: string;
  views: number;
  period_views: number;
  watch_seconds: number;
  avg_watch_seconds: number;
  avg_rating: number;
  rating_count: number;
  credibility_score: number;
  credits_earned: number;
  credits_held: number;
  daily_views: { date: string; views: number }[];
  rating_breakdown: { star: number; count: number }[];
}

export interface ContributorAnalytics {
  days: number;
  summary: ContributorAnalyticsSummary;
  views_by_day: { date: string; views: number; watch_seconds: number }[];
  rating_distribution: { star: number; count: number }[];
  earnings_by_week: { week: string; credits: number }[];
  videos: ContributorVideoAnalytics[];
}

export interface ExplanationAiRubric {
  clarity: number;
  accuracy: number;
  structure: number;
  depth: number;
}

export interface ExplanationAiFeedback {
  id?: string;
  attempt_id: string;
  suggested_score: number;
  rubric: ExplanationAiRubric;
  strengths: string[];
  improvements: string[];
  summary: string;
  model: string;
  created_at: string;
}
