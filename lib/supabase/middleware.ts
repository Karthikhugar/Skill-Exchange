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

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "")
    .trim()
    .replace(/^['"]|['"]$/g, "");
  const supabaseKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "")
    .trim()
    .replace(/^['"]|['"]$/g, "");
  if (!supabaseUrl || !supabaseKey) {
    return supabaseResponse;
  }

  const safeRedirect = (path: string, search?: Record<string, string>) => {
    const base = process.env.NEXT_PUBLIC_SITE_URL?.trim()
      ? buildSiteUrl(path)
      : new URL(
          path,
          request.nextUrl.origin.replace(/\/\/0\.0\.0\.0(?=[:/]|$)/g, "//localhost")
        ).toString();
    const url = new URL(base);
    if (search) {
      Object.entries(search).forEach(([k, v]) => url.searchParams.set(k, v));
    }
    return NextResponse.redirect(url);
  };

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

  let user = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } catch {
    user = null;
  }

  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
  const isAuthRoute = AUTH_ROUTES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );

  // Unauthenticated access to protected route -> /login
  if (!user && isProtected) {
    return safeRedirect("/login", { next: pathname });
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
      return safeRedirect(onboarded ? "/dashboard" : "/onboarding");
    }

    if (!onboarded && pathname !== "/onboarding") {
      return safeRedirect("/onboarding");
    }

    if (onboarded && pathname === "/onboarding") {
      return safeRedirect("/dashboard");
    }

    // /admin requires BOTH DB role='admin' AND valid signed admin session cookie
    if (pathname === "/admin" || pathname.startsWith("/admin/")) {
      const adminCookie = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
      const hasValidAdminCookie =
        role === "admin" && (await verifyAdminSession(adminCookie, user.id));
      if (!hasValidAdminCookie) {
        return safeRedirect("/dashboard");
      }
    }
  }

  return supabaseResponse;
}
