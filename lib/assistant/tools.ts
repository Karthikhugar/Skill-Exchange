import type { SupabaseClient } from "@supabase/supabase-js";
import type { Category, CreditRule, RecommendedVideo, VideoRef } from "@/lib/types";
import { fetchCategoriesWithAncestors } from "@/lib/cache/reference-data";
import { getCategoryAncestry, indexCategories } from "@/lib/categories";

export interface ToolExecutionContext {
  supabase: SupabaseClient;
  userId: string;
  collectedVideos: Map<string, VideoRef>;
}

export const GEMINI_TOOL_DECLARATIONS = [
  {
    name: "search_videos",
    description:
      "Search approved SkillExchange lesson videos by keyword, board/level, subject, language, or minimum rating.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: {
          type: "STRING",
          description: "Search keyword for title, description, or topic name.",
        },
        board_or_level: {
          type: "STRING",
          description:
            "Optional board or level name (e.g. CBSE, ICSE, State, 10th, 12th, Commerce, Law, Engineering).",
        },
        subject: {
          type: "STRING",
          description: "Optional subject name (e.g. Data Structures, NCERT Mathematics).",
        },
        language: {
          type: "STRING",
          description: "Optional language filter: English, Hindi, or Kannada.",
        },
        min_rating: {
          type: "NUMBER",
          description: "Optional minimum weighted average rating (0 to 5).",
        },
      },
    },
  },
  {
    name: "recommend_videos",
    description:
      "Get personalized rule-based lesson recommendations for the current user based on their chosen topics, language preference, credibility scores, and excluding already unlocked videos.",
    parameters: {
      type: "OBJECT",
      properties: {
        n: {
          type: "INTEGER",
          description: "Number of recommendations to return (1 to 6, default 4).",
        },
      },
    },
  },
  {
    name: "get_my_credits",
    description:
      "Read the current user's credit balance, held credits, total earned/spent, and current platform credit_rules.",
  },
  {
    name: "get_my_progress",
    description:
      "Read the current user's selected trial topics, available skill tests, and their assessment attempt statuses/scores.",
  },
  {
    name: "explain_how_it_works",
    description:
      "Return accurate SkillExchange platform rules about free trials, credits, held rewards, skill tests, and becoming a contributor.",
  },
];

export async function runAssistantTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<unknown> {
  const { supabase, userId, collectedVideos } = ctx;

  if (name === "recommend_videos") {
    const n = Math.min(6, Math.max(1, Number(args.n ?? 4) || 4));
    const { data, error } = await supabase.rpc("recommend_videos", {
      p_user_id: userId,
      p_n: n,
    });
    if (error) return { error: error.message };
    const list = (data ?? []) as RecommendedVideo[];
    list.forEach((v) => {
      collectedVideos.set(v.video_id, {
        video_id: v.video_id,
        title: v.title,
        language: v.language,
        thumbnail_url: v.thumbnail_url,
        duration_sec: v.duration_sec,
        category_name: v.category_name,
        uploader_name: v.uploader_name,
        avg_rating: Number(v.avg_rating ?? 0),
        credibility_score: Number(v.credibility_score ?? 0),
        reason: v.reason,
      });
    });
    return {
      recommendations: list.map((v) => ({
        video_id: v.video_id,
        title: v.title,
        topic: v.category_name,
        subject: v.subject_name,
        board_or_level: v.root_name,
        language: v.language,
        avg_rating: Number(v.avg_rating ?? 0),
        credibility_score: v.credibility_score,
        reason: v.reason,
      })),
    };
  }

  if (name === "search_videos") {
    const q = String(args.query ?? "").trim().toLowerCase();
    const board = String(args.board_or_level ?? "").trim().toLowerCase();
    const subject = String(args.subject ?? "").trim().toLowerCase();
    const language = String(args.language ?? "").trim().toLowerCase();
    const minRating = Number(args.min_rating ?? 0) || 0;

    const [{ data: videos }, { data: stats }, { data: uploaders }] =
      await Promise.all([
        supabase
          .from("videos")
          .select("id, title, description, language, thumbnail_url, duration_sec, category_id, uploader_id")
          .eq("status", "approved")
          .eq("kind", "lesson")
          .limit(60),
        supabase.from("video_stats").select("*"),
        supabase.from("uploader_profiles").select("id, full_name"),
      ]);

    const categories = await fetchCategoriesWithAncestors(
      supabase,
      (videos ?? []).map((v) => v.category_id)
    );
    const catMap = indexCategories(categories);
    const statMap = new Map<string, { avg_rating: number; rating_count: number; credibility_score: number }>();
    (stats ?? []).forEach((s) => statMap.set(s.video_id, s));
    const uploaderMap = new Map<string, string>();
    (uploaders ?? []).forEach((u) => uploaderMap.set(u.id, u.full_name));

    const matches = (videos ?? [])
      .map((v) => {
        const { topic, subject: subj, root } = getCategoryAncestry(v.category_id, catMap);
        const st = statMap.get(v.id);
        return {
          video_id: v.id,
          title: v.title,
          description: v.description,
          language: v.language,
          thumbnail_url: v.thumbnail_url,
          duration_sec: v.duration_sec,
          category_name: topic?.name ?? null,
          subject_name: subj?.name ?? null,
          root_name: root?.name ?? null,
          uploader_name: uploaderMap.get(v.uploader_id) ?? "Verified Contributor",
          avg_rating: Number(st?.avg_rating ?? 0),
          credibility_score: Number(st?.credibility_score ?? 0),
        };
      })
      .filter((v) => {
        if (language && v.language.toLowerCase() !== language) return false;
        if (minRating > 0 && v.avg_rating < minRating) return false;
        if (board && !(v.root_name?.toLowerCase().includes(board))) return false;
        if (subject && !(v.subject_name?.toLowerCase().includes(subject))) return false;
        if (q) {
          const hay = [v.title, v.description, v.category_name, v.subject_name, v.root_name]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.credibility_score - a.credibility_score || b.avg_rating - a.avg_rating)
      .slice(0, 5);

    matches.forEach((v) => {
      collectedVideos.set(v.video_id, {
        video_id: v.video_id,
        title: v.title,
        language: v.language,
        thumbnail_url: v.thumbnail_url,
        duration_sec: v.duration_sec,
        category_name: v.category_name,
        uploader_name: v.uploader_name,
        avg_rating: v.avg_rating,
        credibility_score: v.credibility_score,
        reason: `${v.root_name ?? "Lesson"} · ${v.language} · ${v.avg_rating > 0 ? `${v.avg_rating.toFixed(1)}★` : "New"}`,
      });
    });

    return { count: matches.length, videos: matches };
  }

  if (name === "get_my_credits") {
    const [{ data: summary }, { data: rules }] = await Promise.all([
      supabase.from("user_credit_summary").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("credit_rules").select("key, value, description"),
    ]);

    const rulesObj: Record<string, number> = {};
    ((rules ?? []) as CreditRule[]).forEach((r) => {
      rulesObj[r.key] = Number(r.value);
    });

    return {
      balance: summary?.balance ?? 0,
      held: summary?.held ?? 0,
      total_earned: summary?.total_earned ?? 0,
      total_spent: summary?.total_spent ?? 0,
      rules: rulesObj,
    };
  }

  if (name === "get_my_progress") {
    const [{ data: topicRows }, { data: tests }, { data: attempts }, { data: trialAccess }] =
      await Promise.all([
        supabase.from("user_topics").select("category_id").eq("user_id", userId),
        supabase.from("tests").select("id, title, category_id, pass_mark, difficulty"),
        supabase
          .from("attempts")
          .select("id, test_id, mcq_score, explanation_score, total, passed, status, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
        supabase
          .from("video_access")
          .select("id")
          .eq("user_id", userId)
          .eq("via", "trial"),
      ]);

    const categories = await fetchCategoriesWithAncestors(
      supabase,
      (topicRows ?? []).map((r) => r.category_id)
    );
    const catMap = indexCategories(categories);
    const myTopics = (topicRows ?? []).map((r) => catMap.get(r.category_id)?.name).filter(Boolean);
    const testMap = new Map<string, { title: string; pass_mark: number }>();
    (tests ?? []).forEach((t) => testMap.set(t.id, { title: t.title, pass_mark: t.pass_mark }));

    return {
      selected_trial_topics: myTopics,
      trial_unlocks_used: (trialAccess ?? []).length,
      trial_unlocks_limit: 2,
      available_tests_count: (tests ?? []).length,
      attempts: (attempts ?? []).map((a) => ({
        test_title: testMap.get(a.test_id)?.title ?? "Assessment",
        pass_mark: testMap.get(a.test_id)?.pass_mark ?? 60,
        mcq_score: Number(a.mcq_score ?? 0),
        explanation_score: a.explanation_score !== null ? Number(a.explanation_score) : null,
        total: Number(a.total ?? 0),
        status: a.status,
        passed: a.passed,
      })),
    };
  }

  if (name === "explain_how_it_works") {
    return {
      free_trial:
        "During onboarding you choose 2 trial topics and receive up to 2 free trial video unlocks restricted to approved lessons in those 2 topics.",
      skill_tests:
        "Each assessment is 100 points: 50 points from timed MCQs (server-graded) + 50 points from a 1–3 minute explanation video graded by an admin. Scoring ≥ pass mark (default 60) upgrades Learners to Contributor and awards +50 released credits once per test.",
      credits_economy:
        "Unlocking a locked lesson costs 10 credits (giving permanent access) and pays 70% (7 credits) to the uploader. Approved lesson uploads grant +30 held credits that release automatically once the video reaches 5+ ratings with a weighted average ≥ 3.5★. Demo credit packs (50/150/500) are also available in /wallet.",
      credibility:
        "Video ratings from the last 90 days are weighted 2×. Videos with fewer than 3 ratings display 'New' (score 0); 3+ ratings produce a 0–100 credibility score.",
    };
  }

  return { error: `Unknown tool: ${name}` };
}

/**
 * Rule-based fallback responder when GEMINI_API_KEY is missing or Gemini API fails.
 */
export async function buildFallbackReply(
  message: string,
  ctx: ToolExecutionContext,
  videoContext?: { title?: string; category?: string; description?: string },
  reason: "missing_key" | "api_error" = "api_error"
): Promise<string> {
  const lower = message.toLowerCase();
  const statusNote =
    reason === "missing_key"
      ? "*(Note: `GEMINI_API_KEY` is empty in `.env.local`, so the chatbot is running in offline rule-based mode. Add a valid Gemini API key in `.env.local` and restart `npm run dev` to enable full conversational AI answers.)*"
      : "*(Note: The Gemini API returned an error or rate limit, so I switched to SkillExchange's built-in offline helper.)*";

  if (lower.includes("credit") || lower.includes("wallet") || lower.includes("earn") || lower.includes("balance")) {
    const cr = (await runAssistantTool("get_my_credits", {}, ctx)) as {
      balance: number;
      held: number;
      rules: Record<string, number>;
    };
    return [
      "**Your Credit Summary**",
      `- **Available balance:** ${cr.balance} credits`,
      `- **Held credits:** ${cr.held} credits`,
      "",
      "**How to earn & use credits:**",
      `- Pass any Skill Test: **+${cr.rules.test_pass_reward ?? 50} released credits** + Contributor role`,
      `- Get an uploaded lesson approved: **+${cr.rules.upload_held_reward ?? 30} held credits** (releases at ${cr.rules.release_min_count ?? 5}+ ratings with avg ≥ ${cr.rules.release_min_avg ?? 3.5}★)`,
      `- Unlock a locked lesson: **-${cr.rules.unlock_cost ?? 10} credits** (${cr.rules.uploader_share_pct ?? 70}% goes to the teacher)`,
      "",
      statusNote,
    ].join("\n");
  }

  if (lower.includes("test") || lower.includes("status") || lower.includes("attempt") || lower.includes("progress")) {
    const prog = (await runAssistantTool("get_my_progress", {}, ctx)) as {
      selected_trial_topics: string[];
      trial_unlocks_used: number;
      attempts: { test_title: string; status: string; total: number; mcq_score: number }[];
    };
    const attemptLines =
      prog.attempts.length === 0
        ? ["- No skill test attempts yet. Visit **/tests** to take your first assessment."]
        : prog.attempts.slice(0, 5).map(
            (a) =>
              `- **${a.test_title}**: \`${a.status}\` (MCQ ${a.mcq_score}/50, Total ${a.total}/100)`
          );
    return [
      "**Your Learning & Test Progress**",
      `- **Trial topics:** ${prog.selected_trial_topics.join(", ") || "None"}`,
      `- **Free trial unlocks used:** ${prog.trial_unlocks_used}/2`,
      "",
      "**Recent Attempts:**",
      ...attemptLines,
      "",
      statusNote,
    ].join("\n");
  }

  if (lower.includes("certificate") || lower.includes("verify") || lower.includes("qr") || lower.includes("pdf")) {
    return [
      "**Verifiable Certificates**",
      "- Pass any Skill Test (MCQ + explanation video) to claim a serial-numbered PDF certificate on **/certificates**.",
      "- Each certificate includes a QR code and public link (`/verify/<code>`) anyone can verify without signing in.",
      "",
      statusNote,
    ].join("\n");
  }

  if (lower.includes("how") && (lower.includes("work") || lower.includes("trial") || lower.includes("contributor"))) {
    const info = (await runAssistantTool("explain_how_it_works", {}, ctx)) as Record<string, string>;
    return [
      "**How SkillExchange Works**",
      `- **Free Trial:** ${info.free_trial}`,
      `- **Skill Tests:** ${info.skill_tests}`,
      `- **Credits:** ${info.credits_economy}`,
      "",
      statusNote,
    ].join("\n");
  }

  if (videoContext?.title) {
    await runAssistantTool("recommend_videos", { n: 3 }, ctx);
    return [
      `**Topic Overview: ${videoContext.title}**`,
      videoContext.category ? `Category: *${videoContext.category}*` : "",
      "",
      videoContext.description ||
        "Review the core definitions, work through one solved example step by step, and test yourself with a Skill Test when ready.",
      "",
      statusNote,
    ]
      .filter(Boolean)
      .join("\n");
  }

  // Try searching lessons matching keywords in the user's question before generic recommendations
  const stopWords = new Set([
    "what", "is", "are", "the", "a", "an", "to", "for", "of", "in", "on", "about",
    "me", "my", "can", "you", "explain", "tell", "help", "with", "how", "do", "i",
    "please", "recommend", "next", "video", "lesson", "lessons", "videos",
  ]);
  const keywords = lower
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));

  for (const kw of keywords.slice(0, 3)) {
    const found = (await runAssistantTool("search_videos", { query: kw }, ctx)) as {
      count?: number;
      videos?: { title: string }[];
    };
    if ((found.count ?? 0) > 0) {
      return [
        `I found **${found.count} lesson${found.count === 1 ? "" : "s"}** related to **"${kw}"** below:`,
        "",
        statusNote,
      ].join("\n");
    }
  }

  // Default: personalized recommendations
  const recs = (await runAssistantTool("recommend_videos", { n: 4 }, ctx)) as {
    recommendations?: { title: string; reason: string }[];
  };
  const count = recs.recommendations?.length ?? 0;

  return [
    count > 0
      ? `I couldn't generate a full AI answer for "${message.slice(0, 80)}", but here are **${count} lessons** matched to your topics:`
      : "Explore the **Skill Library** or **Skill Tests** to continue learning.",
    "",
    statusNote,
  ].join("\n");
}
