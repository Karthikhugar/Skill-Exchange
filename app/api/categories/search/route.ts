import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_TYPES = new Set([
  "board",
  "level",
  "university",
  "scheme",
  "branch",
  "semester",
  "subject",
  "module",
  "topic",
]);

export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") || "").trim();
  const typesRaw = request.nextUrl.searchParams.get("types") || "";
  const limitRaw = Number(request.nextUrl.searchParams.get("limit") || "25");
  const limit = Number.isFinite(limitRaw)
    ? Math.max(1, Math.min(50, Math.floor(limitRaw)))
    : 25;

  if (q.length < 2) {
    return NextResponse.json({ items: [] });
  }

  const types = typesRaw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => ALLOWED_TYPES.has(s));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_categories", {
    p_query: q,
    p_types: types.length > 0 ? types : null,
    p_limit: limit,
  });

  if (error) {
    return NextResponse.json(
      { error: error.message || "Search failed" },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { items: data ?? [] },
    {
      headers: {
        "Cache-Control": "public, max-age=60, stale-while-revalidate=180",
      },
    }
  );
}
