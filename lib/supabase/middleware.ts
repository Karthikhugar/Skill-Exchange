import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE_NAME, verifyAdminSession } from "@/lib/admin-auth";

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
  "/doubts",
  "/sessions",
  "/messages",
  "/referrals",
  "/report",
  "/notifications",
  "/admin",
];

const AUTH_ROUTES = ["/login", "/signup"];

export async function updateSession(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip middleware work on prefetches and public landing/API/static routes
  const isPrefetch =
    request.headers.get("purpose") === "prefetch" ||
    request.headers.get("next-router-prefetch") === "1";
  if (isPrefetch) {
    return NextResponse.next({ request });
  }

  // Public shareable progress report route must never redirect to login
  if (pathname.startsWith("/report/share")) {
    return NextResponse.next({ request });
  }

  const isProtected = PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
  const isAuthRoute = AUTH_ROUTES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );

  // Public routes (including "/") never touch Supabase in middleware
  if (!isProtected && !isAuthRoute) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "")
    .trim()
    .replace(/^['"]|['"]$/g, "");
  const supabaseKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "")
    .trim()
    .replace(/^['"]|['"]$/g, "");
  if (!supabaseUrl || !supabaseKey) {
    return supabaseResponse;
  }

  // Relative same-origin redirect helper (never redirects hosted apps to localhost)
  const redirectTo = (targetPath: string, search?: Record<string, string>) => {
    const url = request.nextUrl.clone();
    url.pathname = targetPath;
    url.search = "";
    if (search) {
      Object.entries(search).forEach(([k, v]) => url.searchParams.set(k, v));
    }
    return NextResponse.redirect(url);
  };

  // Fast path: if no Supabase auth cookie exists on a protected route, redirect immediately with zero network RTT
  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));

  if (!hasAuthCookie && isProtected) {
    return redirectTo("/login", { next: pathname });
  }
  if (!hasAuthCookie && isAuthRoute) {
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

  // Single auth verification call — ZERO DB queries in middleware!
  // Onboarding & DB role checks run in Server Component layouts with React.cache().
  let user = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } catch {
    user = null;
  }

  if (!user && isProtected) {
    return redirectTo("/login", { next: pathname });
  }

  if (user && isAuthRoute) {
    return redirectTo("/dashboard");
  }

  // Fast local HMAC check for /admin/* (zero DB round-trip; admin/layout.tsx also verifies DB role='admin')
  if (user && (pathname === "/admin" || pathname.startsWith("/admin/"))) {
    const adminCookie = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
    const validCookie = await verifyAdminSession(adminCookie, user.id).catch(
      () => false
    );
    if (!validCookie) {
      return redirectTo("/dashboard");
    }
  }

  return supabaseResponse;
}
