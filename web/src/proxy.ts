import { type NextRequest, NextResponse } from "next/server";

import { loginUrl } from "@/lib/login-url";
import { SESSION_COOKIE } from "@/lib/types";

/**
 * Optimistic check only: without a session cookie there is no point rendering the app.
 * Whether the session is valid is decided by the API (see lib/server/session.ts).
 */
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname + request.nextUrl.search;
  if (!request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL(loginUrl(path), request.url));
  }
  // Lets the server send the person back here if the session turns out to have ended.
  const forwarded = new Headers(request.headers);
  forwarded.set("x-forgesight-path", path);
  return NextResponse.next({ request: { headers: forwarded } });
}

export const config = {
  // Everything except sign-in, the API proxy, Next.js assets, the icon and the dev-only design page.
  matcher: ["/((?!login|api/|_next/|icon\\.svg|favicon\\.ico|design).*)"],
};
