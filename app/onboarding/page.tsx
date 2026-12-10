import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Category, Profile } from "@/lib/types";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";

export const metadata = { title: "Onboarding" };

export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [{ data: profile }, { data: categories }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("categories").select("id, parent_id, name, type, slug"),
  ]);

  if (profile?.onboarded) {
    redirect("/dashboard");
  }

  const fallbackProfile: Profile = (profile as Profile) ?? {
    id: user.id,
    full_name: user.user_metadata?.full_name ?? "",
    role: "learner",
    education_level: null,
    language_pref: "English",
    onboarded: false,
    created_at: new Date().toISOString(),
  };

  return (
    <OnboardingWizard
      profile={fallbackProfile}
      categories={(categories ?? []) as Category[]}
    />
  );
}
