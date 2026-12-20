import { NextRequest, NextResponse } from "next/server";

/**
 * Known valid page routes. Anything else gets a 404 (not a redirect — browsers
 * cache permanent redirects and newly added routes can look "broken").
 * Trailing slashes are allowed on valid routes.
 */
const VALID_PATHS = [
  /^\/$/, // homepage
  /^\/enter(\/success)?\/?$/,
  /^\/dashboard\/?$/,
  /^\/admin\/?$/,
  /^\/account(\/confirm(\/continue)?|\/check-email|\/reset-password)?\/?$/,
  // Legacy confirm path (kept for older emails); prefer /account/confirm
  /^\/confirm-email\/?$/,
  /^\/judge\/?$/,
  /^\/past-winners(\/\d{4})?\/?$/,
  /^\/slice-simulator\/?$/,
  /^\/not-found\/?$/,
];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip static files that slipped past the matcher (e.g. /some-image.png)
  if (/\.\w+$/.test(pathname)) return NextResponse.next();

  // Admin UI is the shared /dashboard route (role-gated).
  if (pathname === "/admin" || pathname === "/admin/") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  if (VALID_PATHS.some((pattern) => pattern.test(pathname))) {
    return NextResponse.next();
  }

  // Rewrite to the App Router not-found UI with a real 404 status.
  return NextResponse.rewrite(new URL("/not-found", request.url), {
    status: 404,
  });
}

export const config = {
  matcher: [
    // Run on all paths except API routes, Next.js internals, and obvious static assets
    "/((?!api|_next/static|_next/image|favicon\\.ico|robots\\.txt|sitemap\\.xml).*)",
  ],
};
