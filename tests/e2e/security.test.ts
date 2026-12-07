// Security hardening (issue #191): headers on every response, and admin sign-out that ends the session on the server.
import bcrypt from "bcryptjs";
import { afterAll, describe, expect, it } from "vitest";
import { BASE, act, db, page, signIn, visitor } from "./helpers";

const tag = Math.random().toString(36).slice(2, 8);
const EMAIL = `e2e-security-${tag}@example.test`;
const PASSWORD = `e2e-only-${tag}-password`;

afterAll(async () => {
  await db.admin.deleteMany({ where: { email: EMAIL } });
});

describe("security headers", () => {
  it("are sent with public pages, the admin sign-in and not-found pages", async () => {
    for (const path of ["/", "/admin/login", "/account/sign-in", `/no-such-page-${tag}`]) {
      const h = (await fetch(BASE + path, { redirect: "manual" })).headers;
      expect(h.get("strict-transport-security"), path).toContain("max-age=63072000");
      expect(h.get("x-content-type-options"), path).toBe("nosniff");
      expect(h.get("x-frame-options"), path).toBe("DENY");
      expect(h.get("referrer-policy"), path).toBe("strict-origin-when-cross-origin");
      expect(h.get("content-security-policy"), path).toContain("frame-ancestors 'none'");
      expect(h.get("permissions-policy"), path).toContain("geolocation=()");
      expect(h.get("x-powered-by"), path).toBeNull();
    }
  });
});

describe("admin sign-out", () => {
  it("ends the session on the server, so a copied cookie stops working", async () => {
    // Its own account: signing out ends that account's sessions everywhere, and other tests share the seeded owner.
    await db.admin.create({ data: { email: EMAIL, name: "E2E Security", role: "viewer", passwordHash: await bcrypt.hash(PASSWORD, 4) } });
    const { cookie } = await signIn(EMAIL, PASSWORD, visitor());
    expect((await page("/admin", cookie)).status).toBe(200);
    await act("logout", [], { cookie, at: "/admin", ip: visitor() });
    expect((await page("/admin", cookie)).status).not.toBe(200);
    // Signing in again works a moment later.
    await new Promise((r) => setTimeout(r, 2600));
    const again = await signIn(EMAIL, PASSWORD, visitor());
    expect((await page("/admin", again.cookie)).status).toBe(200);
  });
});
