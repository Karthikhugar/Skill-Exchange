import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AttemptRecord, Category, Profile, TestRecord } from "@/lib/types";
import { ExplainView } from "@/components/tests/explain-view";

export const metadata = { title: "Submit Explanation" };

export default async function ExplainPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ attempt?: string }>;
}) {
  const { id } = await params;
  const { attempt: attemptParam } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { data: test }, { data: attempts }] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).single(),
      supabase.from("tests").select("*").eq("id", id).maybeSingle(),
      supabase
        .from("attempts")
        .select("*")
        .eq("user_id", user.id)
        .eq("test_id", id)
        .order("created_at", { ascending: false }),
    ]);

  if (!test) notFound();

  const typedAttempts = (attempts ?? []) as AttemptRecord[];
  const attempt =
    (attemptParam
      ? typedAttempts.find((a) => a.id === attemptParam)
      : typedAttempts[0]) ?? null;

  if (!attempt) {
    redirect(`/tests/${id}`);
  }

  const { data: topic } = await supabase
    .from("categories")
    .select("id, parent_id, name, type, slug")
    .eq("id", (test as TestRecord).category_id)
    .maybeSingle();

  return (
    <ExplainView
      profile={profile as Profile}
      test={test as TestRecord}
      topic={(topic as Category) ?? null}
      attempt={attempt}
    />
  );
}
