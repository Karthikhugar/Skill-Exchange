import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE_NAME, verifyAdminSession } from "@/lib/admin-auth";
import { buildSiteUrl } from "@/lib/site-url";

const PROTECTED_PREFIXES = [
  "/onboarding",
  "/dashboard",
  "/library",
  "/video",
  "/tests",
  "/wallet",
  "/achievements",
  "/leaderboard",
  "/certificates",
  "/studio",
  "/assistant",
  "/upload",
  "/playlists",
  "/profile",
  "/admin",
];

const AUTH_ROUTES = ["/login", "/signup"];

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: {
          name: string;
          value: string;
          options?: Record<string, unknown>;
        }[]
      ) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(
            name,
            value,
            options as Parameters<typeof supabaseResponse.cookies.set>[2]
          )
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
  const isAuthRoute = AUTH_ROUTES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );

  // Unauthenticated access to protected route -> /login
  if (!user && isProtected) {
    const loginUrl = new URL(buildSiteUrl("/login"));
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (user && (isProtected || isAuthRoute)) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, onboarded")
      .eq("id", user.id)
      .maybeSingle();

    const onboarded = Boolean(profile?.onboarded);
    const role = profile?.role ?? "learner";

    if (isAuthRoute) {
      return NextResponse.redirect(
        buildSiteUrl(onboarded ? "/dashboard" : "/onboarding")
      );
    }

    if (!onboarded && pathname !== "/onboarding") {
      return NextResponse.redirect(buildSiteUrl("/onboarding"));
    }

    if (onboarded && pathname === "/onboarding") {
      return NextResponse.redirect(buildSiteUrl("/dashboard"));
    }

    // /admin requires BOTH DB role='admin' AND valid signed admin session cookie
    if (pathname === "/admin" || pathname.startsWith("/admin/")) {
      const adminCookie = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
      const hasValidAdminCookie =
        role === "admin" && (await verifyAdminSession(adminCookie, user.id));
      if (!hasValidAdminCookie) {
        return NextResponse.redirect(buildSiteUrl("/dashboard"));
      }
    }
  }

  return supabaseResponse;
}
