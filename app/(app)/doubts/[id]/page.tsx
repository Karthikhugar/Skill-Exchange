import { notFound, redirect } from "next/navigation";
import {
  getCachedProfile,
  getCachedServerClient,
  getCachedUser,
} from "@/lib/supabase/request-cache";
import { fetchCategoriesWithAncestors } from "@/lib/cache/reference-data";
import { getCategoryAncestry, indexCategories } from "@/lib/categories";
import { DoubtDetailView } from "@/components/doubts/doubt-detail-view";

export const metadata = { title: "Doubt Details" };

export default async function DoubtDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [supabase, user] = await Promise.all([
    getCachedServerClient(),
    getCachedUser(),
  ]);
  if (!user) redirect("/login");

  const [
    profile,
    { data: doubt },
    { data: answers },
    { data: myVotes },
    { data: profiles },
  ] = await Promise.all([
    getCachedProfile(user.id),
    supabase.from("doubts").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("doubt_answers")
      .select("*")
      .eq("doubt_id", id)
      .order("votes_count", { ascending: false })
      .order("created_at", { ascending: true }),
    supabase
      .from("doubt_votes")
      .select("answer_id, value")
      .eq("user_id", user.id),
    supabase.rpc("get_public_profiles", { p_ids: null }),
  ]);

  if (!doubt) notFound();

  const cats = await fetchCategoriesWithAncestors(supabase, [doubt.category_id]);
  const catMap = indexCategories(cats);
  const { chain } = getCategoryAncestry(doubt.category_id, catMap);
  const breadcrumb = chain.map((c) => c.name).join(" › ");

  const profileMap = new Map<string, { name: string; role: string }>();
  ((profiles ?? []) as { id: string; full_name: string; role: string }[]).forEach((p) =>
    profileMap.set(p.id, { name: p.full_name || "Member", role: p.role })
  );

  const voteMap: Record<string, number> = {};
  (myVotes ?? []).forEach((v) => {
    voteMap[v.answer_id] = v.value;
  });

  return (
    <DoubtDetailView
      userId={user.id}
      userRole={profile?.role ?? "learner"}
      doubt={{
        ...doubt,
        asker_name: profileMap.get(doubt.asker_id)?.name ?? "Learner",
        breadcrumb,
      }}
      initialAnswers={(answers ?? []).map((a) => ({
        ...a,
        author_name: profileMap.get(a.author_id)?.name ?? "Contributor",
        author_role: profileMap.get(a.author_id)?.role ?? "contributor",
      }))}
      initialVotes={voteMap}
    />
  );
}
