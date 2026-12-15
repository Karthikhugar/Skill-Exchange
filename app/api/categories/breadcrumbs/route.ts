import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id");
  if (!id || !UUID_RE.test(id)) {
    return NextResponse.json({ items: [] });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_category_breadcrumbs", {
    p_category_id: id,
  });

  if (error) {
    return NextResponse.json(
      { error: error.message || "Failed to load breadcrumbs" },
      { status: 500 }
    );
  }

  return NextResponse.json(
    { items: data ?? [] },
    {
      headers: {
        "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
      },
    }
  );
}
