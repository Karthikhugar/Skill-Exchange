import { redirect } from "next/navigation";
import {
  getCachedProfile,
  getCachedServerClient,
  getCachedUser,
} from "@/lib/supabase/request-cache";
import { getRequestCreditRules } from "@/lib/cache/reference-data";
import { MessagesView } from "@/components/messages/messages-view";

export const metadata = { title: "Messages" };

export default async function MessagesPage() {
  const [supabase, user] = await Promise.all([
    getCachedServerClient(),
    getCachedUser(),
  ]);
  if (!user) redirect("/login");

  // Lazy maintenance trigger (60s-throttled)
  void supabase.rpc("run_maintenance", { p_source: "lazy" });

  const [
    profile,
    rules,
    { data: wallet },
    { data: threads },
    { data: passes },
    { data: messages },
    { data: blocks },
    { data: profiles },
  ] = await Promise.all([
    getCachedProfile(user.id),
    getRequestCreditRules(),
    supabase
      .from("credit_wallets")
      .select("balance")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("dm_threads")
      .select("*")
      .order("updated_at", { ascending: false }),
    supabase
      .from("dm_passes")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("dm_messages")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(500),
    supabase.from("dm_blocks").select("*"),
    supabase.rpc("get_public_profiles", { p_ids: null }),
  ]);

  const ruleMap = new Map(rules.map((r) => [r.key, Number(r.value)]));
  const typedProfiles = (profiles ?? []) as {
    id: string;
    full_name: string;
    role: string;
    accepting_chats: boolean;
  }[];
  const profileMap = new Map(
    typedProfiles.map((p) => [
      p.id,
      {
        id: p.id,
        full_name: p.full_name || "Member",
        role: p.role,
        accepting_chats: p.accepting_chats ?? true,
      },
    ])
  );

  const contributors = typedProfiles
    .filter(
      (p) =>
        (p.role === "contributor" || p.role === "admin") &&
        p.id !== user.id &&
        (p.accepting_chats ?? true)
    )
    .map((p) => ({
      id: p.id,
      full_name: p.full_name || "Contributor",
      role: p.role as string,
    }));

  const myProfile = profileMap.get(user.id);

  return (
    <MessagesView
      userId={user.id}
      userRole={profile?.role ?? "learner"}
      initialAcceptingChats={myProfile?.accepting_chats ?? true}
      initialBalance={Number(wallet?.balance ?? 0)}
      chatRules={{
        cost: ruleMap.get("chat_pass_cost") ?? 100,
        days: ruleMap.get("chat_pass_days") ?? 30,
        replyDeadlineHours: ruleMap.get("chat_reply_deadline_hours") ?? 72,
        payoutPct: ruleMap.get("chat_payout_pct") ?? 70,
      }}
      initialThreads={(threads ?? []).map((t) => {
        const otherId = t.learner_id === user.id ? t.contributor_id : t.learner_id;
        const other = profileMap.get(otherId);
        return {
          ...t,
          other_id: otherId,
          other_name: other?.full_name ?? "User",
          other_role: other?.role ?? "contributor",
        };
      })}
      initialPasses={passes ?? []}
      initialMessages={messages ?? []}
      initialBlocks={blocks ?? []}
      contributors={contributors}
    />
  );
}
