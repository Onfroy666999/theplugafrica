// Signing in from the app with Google (issue #229), against the stand-in Google in setup.ts.
import { afterAll, describe, expect, it } from "vitest";
import { BASE, db, visitor } from "./helpers";
import { GOOGLE_PORT } from "./setup";

const tag = Math.random().toString(36).slice(2, 8);
const NEW_EMAIL = `app-google-new-${tag}@example.test`;
const OLD_EMAIL = `app-google-old-${tag}@example.test`;

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

afterAll(async () => {
  await db.user.deleteMany({ where: { email: { in: [NEW_EMAIL, OLD_EMAIL] } } });
  await db.$disconnect();
});

/** An ID token as the phone's Google sign-in would hand it over. */
async function idToken(claims: Record<string, unknown>) {
  const res = await fetch(`http://localhost:${GOOGLE_PORT}/__idtoken`, { method: "POST", body: JSON.stringify(claims) });
  return ((await res.json()) as { idToken: string }).idToken;
}

async function google(body: unknown) {
  const res = await fetch(`${BASE}/api/v1/auth/google`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": visitor() }, body: JSON.stringify(body) });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Json };
}

describe("app sign-in with Google", () => {
  it("creates an account for a new Google user and returns the app's tokens", async () => {
    const r = await google({ idToken: await idToken({ sub: `ga-new-${tag}`, email: NEW_EMAIL, email_verified: true, name: "Kofi Google", jti: `j1-${tag}` }), device: "Android app" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ tokenType: "Bearer", user: { email: NEW_EMAIL, name: "Kofi Google" } });
    expect(typeof r.body.accessToken).toBe("string");
    expect(r.body.refreshToken).toMatch(/^[0-9a-f]{64}$/);
    const u = await db.user.findUniqueOrThrow({ where: { email: NEW_EMAIL } });
    expect(u).toMatchObject({ googleSub: `ga-new-${tag}`, lastSignInWith: "google" });

    const me = await fetch(`${BASE}/api/v1/me`, { headers: { authorization: `Bearer ${r.body.accessToken}`, "x-forwarded-for": visitor() } });
    expect(me.status).toBe(200);
  });

  it("uses the existing account when the email matches, and keeps the name they set", async () => {
    await db.user.create({ data: { email: OLD_EMAIL, name: "Set By Me" } });
    const r = await google({ idToken: await idToken({ sub: `ga-old-${tag}`, email: OLD_EMAIL.toUpperCase(), email_verified: true, name: "From Google", jti: `j2-${tag}` }) });
    expect(r.status).toBe(200);
    expect(r.body.user).toMatchObject({ email: OLD_EMAIL, name: "Set By Me" });
    expect(await db.user.count({ where: { email: OLD_EMAIL } })).toBe(1);
    expect((await db.user.findUniqueOrThrow({ where: { email: OLD_EMAIL } })).googleSub).toBe(`ga-old-${tag}`);
  });

  it("accepts a token made for an app's own client ID", async () => {
    const r = await google({ idToken: await idToken({ sub: `ga-new-${tag}`, email: NEW_EMAIL, email_verified: true, audience: "e2e-google-ios", jti: `j3-${tag}` }) });
    expect(r.status).toBe(200);
    expect(r.body.user.email).toBe(NEW_EMAIL);
  });

  it("refuses a token for someone else's app, an unverified email, a wrong issuer or an expired token", async () => {
    const bad = [
      { sub: `ga-x-${tag}`, email: NEW_EMAIL, email_verified: true, audience: "someone-elses-app", jti: `j4-${tag}` },
      { sub: `ga-x-${tag}`, email: NEW_EMAIL, email_verified: false, jti: `j5-${tag}` },
      { sub: `ga-x-${tag}`, email: NEW_EMAIL, email_verified: true, issuer: "https://evil.example", jti: `j6-${tag}` },
      { sub: `ga-x-${tag}`, email: NEW_EMAIL, email_verified: true, expiresIn: "-1m", jti: `j7-${tag}` },
    ];
    for (const claims of bad) {
      const r = await google({ idToken: await idToken(claims) });
      expect(r.status).toBe(401);
      expect(r.body.error.code).toBe("google_refused");
    }
    expect(await db.user.count({ where: { googleSub: `ga-x-${tag}` } })).toBe(0);
  });

  it("refuses a token that isn't one, and the same token twice", async () => {
    expect((await google({ idToken: "not-a-token" })).status).toBe(401);
    expect((await google({})).status).toBe(400);
    const once = await idToken({ sub: `ga-new-${tag}`, email: NEW_EMAIL, email_verified: true, jti: `j8-${tag}` });
    expect((await google({ idToken: once })).status).toBe(200);
    expect((await google({ idToken: once })).status).toBe(401);
  });
});
