// Sign in with Google end to end (issue #136), against the stand-in Google in setup.ts.
import { afterAll, describe, expect, it } from "vitest";
import { BASE, db, page } from "./helpers";
import { GOOGLE_PORT } from "./setup";

const tag = Math.random().toString(36).slice(2, 7);
const NEW_EMAIL = `google-new-${tag}@example.test`;
const OLD_EMAIL = `google-old-${tag}@example.test`;

afterAll(async () => {
  await db.user.deleteMany({ where: { email: { in: [NEW_EMAIL, OLD_EMAIL] } } });
  await db.$disconnect();
});

const as = (identity: Record<string, unknown>) =>
  fetch(`http://localhost:${GOOGLE_PORT}/__identity`, { method: "POST", body: JSON.stringify(identity) });

/** Starts sign-in on the site and returns Google's address it sends you to, and the cookie it set. */
async function start(next = "/account") {
  const res = await fetch(`${BASE}/account/google?next=${encodeURIComponent(next)}`, { redirect: "manual" });
  const location = res.headers.get("location") ?? "";
  const cookie = (res.headers.getSetCookie().find((c) => c.startsWith("plug_oauth=")) ?? "").split(";")[0];
  return { status: res.status, location: new URL(location), cookie };
}

/** Google's redirect back to the site. Returns where the site sends you and the visitor session it set. */
async function callback(q: Record<string, string>, cookie: string) {
  const res = await fetch(`${BASE}/account/google/callback?${new URLSearchParams(q)}`, { redirect: "manual", headers: cookie ? { Cookie: cookie } : {} });
  const session = res.headers.getSetCookie().find((c) => c.startsWith("plug_user="))?.split(";")[0] ?? null;
  return { status: res.status, location: res.headers.get("location") ?? "", session: session && !session.endsWith("=") ? session : null };
}

describe("sign in with Google", () => {
  it("offers Google on the sign-in page", async () => {
    expect((await page("/account/sign-in")).html).toContain("Continue with Google");
  });

  it("sends the visitor to Google with a state and a PKCE challenge", async () => {
    const s = await start();
    expect(s.status).toBe(307);
    expect(s.location.searchParams.get("client_id")).toBe("e2e-google-client");
    expect(s.location.searchParams.get("code_challenge_method")).toBe("S256");
    expect(s.location.searchParams.get("state")).toBeTruthy();
    expect(s.location.searchParams.get("redirect_uri")).toBe(`${BASE}/account/google/callback`);
    expect(s.cookie).toMatch(/^plug_oauth=/);
  });

  it("creates an account for a new Google user and signs them in", async () => {
    await as({ sub: `g-new-${tag}`, email: NEW_EMAIL, email_verified: true, name: "Ama Google" });
    const s = await start("/account/saved");
    const r = await callback({ code: "c1", state: s.location.searchParams.get("state")! }, s.cookie);
    expect(r.status).toBe(307);
    expect(new URL(r.location).pathname).toBe("/account/saved");
    expect(r.session).toBeTruthy();
    const u = await db.user.findUniqueOrThrow({ where: { email: NEW_EMAIL } });
    expect(u).toMatchObject({ googleSub: `g-new-${tag}`, name: "Ama Google", lastSignInWith: "google" });
    const account = await page("/account", r.session);
    expect(account.status).toBe(200);
    expect(account.html).toContain("Signed in with Google");
  });

  it("joins an existing email-code account with the same address, keeping its name", async () => {
    await db.user.create({ data: { email: OLD_EMAIL, name: "Kofi Email" } });
    await as({ sub: `g-old-${tag}`, email: OLD_EMAIL.toUpperCase(), email_verified: true, name: "Someone Else" });
    const s = await start();
    const r = await callback({ code: "c2", state: s.location.searchParams.get("state")! }, s.cookie);
    expect(r.session).toBeTruthy();
    expect(await db.user.count({ where: { email: OLD_EMAIL } })).toBe(1);
    expect(await db.user.findUniqueOrThrow({ where: { email: OLD_EMAIL } })).toMatchObject({ googleSub: `g-old-${tag}`, name: "Kofi Email" });
  });

  it("refuses an email Google hasn't verified", async () => {
    await as({ sub: `g-unverified-${tag}`, email: `unverified-${tag}@example.test`, email_verified: false });
    const s = await start();
    const r = await callback({ code: "c3", state: s.location.searchParams.get("state")! }, s.cookie);
    expect(r.session).toBeNull();
    expect(r.location).toContain("/account/sign-in?error=google");
    expect(await db.user.count({ where: { email: `unverified-${tag}@example.test` } })).toBe(0);
  });

  it("refuses a wrong state, a missing cookie, and a token meant for another app", async () => {
    await as({ sub: `g-x-${tag}`, email: `x-${tag}@example.test`, email_verified: true });
    const s = await start();
    expect((await callback({ code: "c4", state: "not-the-state" }, s.cookie)).session).toBeNull();
    expect((await callback({ code: "c4", state: s.location.searchParams.get("state")! }, "")).session).toBeNull();
    await as({ sub: `g-x-${tag}`, email: `x-${tag}@example.test`, email_verified: true, audience: "some-other-app" });
    const s2 = await start();
    expect((await callback({ code: "c5", state: s2.location.searchParams.get("state")! }, s2.cookie)).session).toBeNull();
    expect(await db.user.count({ where: { email: `x-${tag}@example.test` } })).toBe(0);
  });

  it("only goes back to addresses on this site", async () => {
    await as({ sub: `g-new-${tag}`, email: NEW_EMAIL, email_verified: true });
    const s = await start("https://evil.example/steal");
    const r = await callback({ code: "c6", state: s.location.searchParams.get("state")! }, s.cookie);
    expect(new URL(r.location, BASE).origin).toBe(new URL(BASE).origin);
  });
});
