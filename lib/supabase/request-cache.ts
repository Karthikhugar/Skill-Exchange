import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Profile, UserStats } from "@/lib/types";

/**
 * Per-request deduplicated Supabase auth + profile + stats loaders.
 * Prevents layout.tsx and page.tsx from issuing redundant auth/profile round-trips.
 */
export const getCachedServerClient = cache(async () => {
  return createClient();
});

export const getCachedUser = cache(async () => {
  const supabase = await getCachedServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ?? null;
});

export const getCachedProfile = cache(async (userId: string) => {
  const supabase = await getCachedServerClient();
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  return (data as Profile | null) ?? null;
});

export const getCachedUserStats = cache(async (userId: string) => {
  const supabase = await getCachedServerClient();
  const { data } = await supabase
    .from("user_stats")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  return (data as UserStats | null) ?? null;
});
