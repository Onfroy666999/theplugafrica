import { NextResponse, type NextRequest } from "next/server";
import { OAUTH_COOKIE, OAUTH_MINUTES, startGoogle } from "@/lib/google";
import { safeNext } from "@/lib/signin-code";

export const dynamic = "force-dynamic";

/** "Continue with Google" (issue #136): sends the visitor to Google with a fresh state and PKCE challenge. */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  const start = await startGoogle(`${origin}/account/google/callback`, next);
  if (!start) return NextResponse.redirect(new URL(`/account/sign-in?next=${encodeURIComponent(next)}`, origin));
  const res = NextResponse.redirect(start.url);
  res.cookies.set(OAUTH_COOKIE, start.cookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax", // sent back on Google's top-level redirect to the callback
    path: "/account/google",
    maxAge: OAUTH_MINUTES * 60,
  });
  return res;
}
