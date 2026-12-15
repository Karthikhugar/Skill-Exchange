import { unstable_cache } from "next/cache";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Category, CreditRule } from "@/lib/types";
import { getCachedServerClient } from "@/lib/supabase/request-cache";
import { cache } from "react";

const CATEGORY_SELECT =
  "id, parent_id, name, type, slug, subject_code, scheme, semester, credits, source_url, ancestors";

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
 * Cross-request cached root categories (parent_id IS NULL). Small (~14 rows).
 */
export const getCachedRootCategories = unstable_cache(
  async (): Promise<Category[]> => {
    const sb = createPublicReadClient();
    const { data, error } = await sb.rpc("get_category_children", {
      p_parent_id: null,
    });
    if (error || !data) return [];
    return data as Category[];
  },
  ["skillexchange-root-categories-v2"],
  { revalidate: 300, tags: ["categories"] }
);

/**
 * Cross-request cached lightweight top-level categories (excludes deep VTU modules/topics
 * so callers never accidentally pull thousands of nodes).
 */
export const getCachedCategories = unstable_cache(
  async (): Promise<Category[]> => {
    const sb = createPublicReadClient();
    const { data, error } = await sb
      .from("categories")
      .select(CATEGORY_SELECT)
      .in("type", ["board", "level", "university", "scheme"])
      .order("name");
    if (error || !data) return [];
    return data as Category[];
  },
  ["skillexchange-top-categories-v2"],
  { revalidate: 300, tags: ["categories"] }
);

/**
 * Fetch only the exact category rows needed for a set of IDs PLUS all of their ancestors.
 * Scales cleanly to 10,000+ VTU categories without ever fetching the full tree.
 */
export async function fetchCategoriesWithAncestors(
  supabase: SupabaseClient,
  categoryIds: string[]
): Promise<Category[]> {
  const uniqueIds = Array.from(new Set(categoryIds.filter(Boolean)));
  if (uniqueIds.length === 0) return [];

  const { data: primaryRows } = await supabase
    .from("categories")
    .select(CATEGORY_SELECT)
    .in("id", uniqueIds);

  const rows = (primaryRows ?? []) as Category[];
  const have = new Set(rows.map((r) => r.id));
  const missingAncestors = new Set<string>();

  for (const r of rows) {
    for (const aid of r.ancestors ?? []) {
      if (!have.has(aid)) missingAncestors.add(aid);
    }
    if (r.parent_id && !have.has(r.parent_id)) {
      missingAncestors.add(r.parent_id);
    }
  }

  if (missingAncestors.size > 0) {
    const { data: ancRows } = await supabase
      .from("categories")
      .select(CATEGORY_SELECT)
      .in("id", Array.from(missingAncestors));
    if (ancRows) {
      rows.push(...(ancRows as Category[]));
    }
  }

  return rows;
}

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
