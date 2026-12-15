import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const parentId = request.nextUrl.searchParams.get("parentId");
  if (parentId && !UUID_RE.test(parentId)) {
    return NextResponse.json(
      { error: "Invalid parentId" },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_category_children", {
    p_parent_id: parentId || null,
  });

  if (error) {
    return NextResponse.json(
      { error: error.message || "Failed to load categories" },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { items: data ?? [] },
    {
      headers: {
        "Cache-Control": "public, max-age=120, stale-while-revalidate=300",
      },
    }
  );
}
