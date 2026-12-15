import { unstable_cache } from "next/cache";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Category, CreditRule } from "@/lib/types";
import { getCachedServerClient } from "@/lib/supabase/request-cache";
import { cache } from "react";

function createPublicReadClient() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "")
    .trim()
    .replace(/^['"]|['"]$/g, "");
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "")
    .trim()
    .replace(/^['"]|['"]$/g, "");
  return createSupabaseClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Cross-request cached categories reference list (revalidated every 5 min or via revalidateTag("categories")).
 * Falls back to authenticated server client if anon read is unavailable.
 */
export const getCachedCategories = unstable_cache(
  async (): Promise<Category[]> => {
    const sb = createPublicReadClient();
    const { data, error } = await sb
      .from("categories")
      .select("id, parent_id, name, type, slug")
      .order("name");
    if (error || !data) return [];
    return data as Category[];
  },
  ["skillexchange-categories-v1"],
  { revalidate: 300, tags: ["categories"] }
);

/**
 * Per-request cached credit_rules (respects authenticated RLS on credit_rules).
 */
export const getRequestCreditRules = cache(async (): Promise<CreditRule[]> => {
  const supabase = await getCachedServerClient();
  const { data } = await supabase
    .from("credit_rules")
    .select("key, value, description")
    .order("key");
  return (data ?? []) as CreditRule[];
});
