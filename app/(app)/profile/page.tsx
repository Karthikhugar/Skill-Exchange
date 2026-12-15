import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fetchCategoriesWithAncestors } from "@/lib/cache/reference-data";
import { getCategoryAncestry, indexCategories } from "@/lib/categories";
import type { Category, Profile, UserStats } from "@/lib/types";
import { ProfileView } from "@/components/profile/profile-view";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [
    { data: profile },
    { data: userTopicRows },
    { data: stats },
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase.from("user_topics").select("category_id").eq("user_id", user.id),
    supabase.from("user_stats").select("*").eq("user_id", user.id).maybeSingle(),
  ]);

  if (!profile) redirect("/onboarding");

  const categories = await fetchCategoriesWithAncestors(
    supabase,
    (userTopicRows ?? []).map((r) => r.category_id)
  );
  const catMap = indexCategories(categories);
  const topics = (userTopicRows ?? [])
    .map((r) => getCategoryAncestry(r.category_id, catMap))
    .filter(
      (
        x
      ): x is {
        topic: Category;
        subject: Category | null;
        root: Category | null;
        chain: Category[];
      } => Boolean(x.topic)
    );

  const fallbackStats: UserStats = (stats as UserStats) ?? {
    user_id: user.id,
    xp: 0,
    level: 1,
    current_streak: 0,
    longest_streak: 0,
    last_active_date: null,
  };

  return (
    <ProfileView
      profile={profile as Profile}
      email={user.email ?? ""}
      topics={topics}
      stats={fallbackStats}
    />
  );
}
