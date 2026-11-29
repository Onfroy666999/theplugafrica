import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { OAUTH_COOKIE, finishGoogle } from "@/lib/google";
import { safeNext } from "@/lib/signin-code";
import { startUserSession } from "@/lib/users";

export const dynamic = "force-dynamic";

/**
 * Google sends the visitor back here (issue #136). The same account as the email code when the email matches: Google
 * has verified the address, as our code would. A Google account already linked keeps its account if its email changes.
 */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const q = req.nextUrl.searchParams;
  const done = await finishGoogle({ code: q.get("code"), state: q.get("state"), cookie: req.cookies.get(OAUTH_COOKIE)?.value, redirectUri: `${origin}/account/google/callback` });

  const back = (path: string) => {
    const res = NextResponse.redirect(new URL(path, origin));
    res.cookies.set(OAUTH_COOKIE, "", { path: "/account/google", maxAge: 0 });
    return res;
  };
  if (!done.ok) {
    // Cancelled on Google's page, or anything else: back to sign-in with a plain message. The reason goes to the log.
    if (!q.get("error")) console.error("Google sign-in refused:", done.reason);
    return back("/account/sign-in?error=google");
  }

  const { sub, email, name } = done.profile;
  const now = new Date();
  const linked = await db.user.findUnique({ where: { googleSub: sub }, select: { id: true } });
  const user = linked
    ? await db.user.update({ where: { id: linked.id }, data: { lastSignInAt: now, lastSignInWith: "google" } })
    : await db.user.upsert({
        where: { email },
        create: { email, name, googleSub: sub, lastSignInAt: now, lastSignInWith: "google" },
        update: { googleSub: sub, lastSignInAt: now, lastSignInWith: "google" },
      });
  // Keep a name they set themselves; fill it from Google only when there's none.
  if (!user.name && name) await db.user.update({ where: { id: user.id }, data: { name } });

  await startUserSession(user.id);
  return back(safeNext(done.next));
}
