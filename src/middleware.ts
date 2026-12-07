import { NextResponse, type NextRequest } from "next/server";
import { NONCE_HEADER, contentPolicy, newNonce } from "@/lib/content-policy";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // First gate for /admin: no valid session cookie, no admin pages. Pages and actions check again (requireAdmin).
  // Sign-in and invitation links work without a session.
  if (pathname.startsWith("/admin") && pathname !== "/admin/login" && !pathname.startsWith("/admin/invite/")) {
    if (!(await verifySession(req.cookies.get(SESSION_COOKIE)?.value))) {
      const url = req.nextUrl.clone();
      url.pathname = "/admin/login";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }

  // Every page gets a script policy with a nonce made for this request (issue #201). Next.js reads the policy from the
  // request headers and puts the nonce on its own scripts; the root layout reads it for the one inline script there.
  const nonce = newNonce();
  const policy = contentPolicy(nonce);
  const headers = new Headers(req.headers);
  headers.set(NONCE_HEADER, nonce);
  headers.set("content-security-policy", policy);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("content-security-policy", policy);
  return res;
}

// Pages and server actions, not the API routes, Next.js's own files or anything with a file extension (images, icons,
// robots.txt, sitemap.xml): those keep the fixed headers from next.config.ts and public/_headers.
// The admin is always matched, whatever the path looks like.
export const config = { matcher: ["/admin/:path*", "/((?!api/|_next/|[^?]*\\.[a-z0-9]+).*)"] };
