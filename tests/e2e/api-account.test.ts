// The API for the mobile apps, signed in (issue #213): emailed-code sign-in, tokens, the account and saved businesses.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE, clearEmails, db, emails, visitor } from "./helpers";

const tag = Math.random().toString(36).slice(2, 8);
const EMAIL = `e2e-app-${tag}@example.test`;
const OTHER = `e2e-app-other-${tag}@example.test`;
const SLUG = `e2e-app-business-${tag}`;
const DRAFT = `e2e-app-draft-${tag}`;

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** One call to the API, each from its own address unless told otherwise, so the per-caller limits don't meet. */
async function call(method: string, path: string, o: { body?: unknown; token?: string; ip?: string; raw?: string; type?: string } = {}) {
  const headers: Record<string, string> = { "x-forwarded-for": o.ip ?? visitor() };
  if (o.body !== undefined || o.raw !== undefined) headers["content-type"] = o.type ?? "application/json";
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  const res = await fetch(`${BASE}/api/v1${path}`, { method, headers, body: o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body)) });
  return { status: res.status, headers: res.headers, body: (await res.json().catch(() => ({}))) as Json };
}

/** The newest sign-in code emailed to an address. */
async function codeFor(email: string, after = 0) {
  const mine = (l: { to: string[]; subject: string }[]) => l.filter((e) => e.to.includes(email) && /verification code/.test(e.subject));
  const list = mine(await emails((l) => mine(l).length > after));
  return list[list.length - 1].subject.match(/^(\d{6}) /)![1];
}

async function signIn(email: string) {
  const before = (await emails()).filter((e) => e.to.includes(email)).length;
  expect((await call("POST", "/auth/code", { body: { email } })).status).toBe(200);
  const r = await call("POST", "/auth/verify", { body: { email, code: await codeFor(email, before), device: "E2E phone" } });
  expect(r.status).toBe(200);
  return r.body as { accessToken: string; refreshToken: string; expiresIn: number; user: Json };
}

let me: Awaited<ReturnType<typeof signIn>>;

beforeAll(async () => {
  await clearEmails();
  const base = { category: "rentals", kind: "Apartment", city: "Accra", area: "Osu", blurb: "x", about: "x", images: "[]", phone: "+233 20 000 0000" };
  await db.business.create({ data: { ...base, slug: SLUG, name: "E2E App Business", status: "verified" } });
  await db.business.create({ data: { ...base, slug: DRAFT, name: "E2E App Draft", status: "draft" } });
});

afterAll(async () => {
  await db.user.deleteMany({ where: { email: { startsWith: "e2e-app-" } } });
  await db.signInCode.deleteMany({ where: { email: { startsWith: "e2e-app-" } } });
  await db.business.deleteMany({ where: { slug: { in: [SLUG, DRAFT] } } });
  await db.rateLimit.deleteMany({ where: { OR: [{ key: { startsWith: "signin" } }, { key: { startsWith: "api-" } }] } });
});

describe("API v1: signing in from the app", () => {
  it("emails a code and answers the same for any address", async () => {
    const r = await call("POST", "/auth/code", { body: { email: EMAIL.toUpperCase() } });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ sent: true, email: EMAIL });
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await codeFor(EMAIL)).toMatch(/^\d{6}$/);
    expect(await db.user.count({ where: { email: EMAIL } })).toBe(0);
    expect((await call("POST", "/auth/code", { body: { email: "not-an-email" } })).body.error.code).toBe("invalid");
  });

  it("refuses a wrong code, counts the tries, then signs in with the right one", async () => {
    const code = await codeFor(EMAIL);
    const wrong = code === "000000" ? "000001" : "000000";
    const bad = await call("POST", "/auth/verify", { body: { email: EMAIL, code: wrong } });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("code_wrong");
    expect(bad.body.error.message).toContain("4 tries left");
    expect((await call("POST", "/auth/verify", { body: { email: EMAIL, code: "12" } })).body.error.code).toBe("invalid");

    const r = await call("POST", "/auth/verify", { body: { email: EMAIL, code: `${code.slice(0, 3)} ${code.slice(3)}`, device: "E2E phone" } });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.body).toMatchObject({ tokenType: "Bearer", expiresIn: 1800, user: { email: EMAIL, name: null, conciergeMember: false } });
    expect(r.body.refreshToken).toMatch(/^[0-9a-f]{64}$/);
    me = r.body as typeof me;
    // A code works once.
    expect((await call("POST", "/auth/verify", { body: { email: EMAIL, code } })).body.error.code).toBe("code_expired");
    // Only a hash of the refresh token is kept.
    const s = await db.appSession.findFirstOrThrow({ where: { user: { email: EMAIL } } });
    expect(s.tokenHash).not.toBe(me.refreshToken);
    expect(s.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(s.device).toBe("E2E phone");
  });

  it("opens the account only with a good access token", async () => {
    const r = await call("GET", "/me", { token: me.accessToken });
    expect(r.status).toBe(200);
    expect(r.body.user.email).toBe(EMAIL);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(JSON.stringify(r.body)).not.toContain('"id"');

    const none = await call("GET", "/me");
    expect(none.status).toBe(401);
    expect(none.body.error.code).toBe("sign_in_required");
    expect(none.headers.get("www-authenticate")).toBe("Bearer");
    // Not a token, a token with its last part changed, the refresh token, and an unsigned token naming the account.
    const [h, p] = me.accessToken.split(".");
    const unsigned = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${p}.`;
    for (const token of ["nonsense-nonsense-nonsense", `${h}.${p}.${"A".repeat(43)}`, me.refreshToken, unsigned]) expect((await call("GET", "/me", { token })).status, token.slice(0, 12)).toBe(401);
    // The token isn't accepted anywhere but the Authorization header.
    expect((await fetch(`${BASE}/api/v1/me?access_token=${me.accessToken}`, { headers: { Cookie: `plug_user=${me.accessToken}` } })).status).toBe(401);
    // And an app token doesn't open the website's account pages.
    expect((await fetch(`${BASE}/account`, { redirect: "manual", headers: { Cookie: `plug_user=${me.accessToken}` } })).status).toBe(307);
  });

  it("gives a new access token for the refresh token", async () => {
    const r = await call("POST", "/auth/refresh", { body: { refreshToken: me.refreshToken } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ tokenType: "Bearer", expiresIn: 1800 });
    expect(r.body.refreshToken).toBeUndefined();
    expect((await call("GET", "/me", { token: r.body.accessToken })).status).toBe(200);
    for (const refreshToken of ["f".repeat(64), me.accessToken, 12, null]) expect((await call("POST", "/auth/refresh", { body: { refreshToken } })).status).toBe(401);
  });

  it("only takes JSON, of a sensible size", async () => {
    expect((await call("POST", "/auth/code", { raw: `email=${EMAIL}`, type: "application/x-www-form-urlencoded" })).body.error.code).toBe("bad_json");
    expect((await call("POST", "/auth/code", { raw: "[1,2]" })).body.error.code).toBe("bad_json");
    expect((await call("POST", "/auth/code", { raw: "{not json" })).body.error.code).toBe("bad_json");
    expect((await call("POST", "/auth/code", { raw: JSON.stringify({ email: EMAIL, pad: "x".repeat(25_000) }) })).body.error.code).toBe("bad_json");
  });

  it("stops sending codes to one address after five in an hour", async () => {
    const email = `e2e-app-flood-${tag}@example.test`;
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await call("POST", "/auth/code", { body: { email } })).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    // And one caller can't ask for codes for many addresses.
    const ip = visitor();
    const many: number[] = [];
    for (let i = 0; i < 11; i++) many.push((await call("POST", "/auth/code", { ip, body: { email: `e2e-app-many-${i}-${tag}@example.test` } })).status);
    expect(many.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(many[10]).toBe(429);
  });
});

describe("API v1: the account and saved businesses", () => {
  it("changes the name and phone number", async () => {
    const r = await call("PATCH", "/me", { token: me.accessToken, body: { name: "  Ama App  ", phone: "+233 24 111 2222" } });
    expect(r.body.user).toMatchObject({ name: "Ama App", phone: "+233 24 111 2222" });
    // A field left out stays; an empty one is cleared.
    expect((await call("PATCH", "/me", { token: me.accessToken, body: { phone: "" } })).body.user).toMatchObject({ name: "Ama App", phone: null });
    expect((await call("PATCH", "/me", { token: me.accessToken, body: { name: "x".repeat(81) } })).body.error.code).toBe("invalid");
    expect((await call("PATCH", "/me", { token: me.accessToken, body: { name: { $ne: null } } })).body.error.code).toBe("invalid");
    expect((await call("PATCH", "/me", { body: { name: "Nobody" } })).status).toBe(401);
    // Nothing else about the account can be changed this way.
    await call("PATCH", "/me", { token: me.accessToken, body: { email: OTHER, id: "x", sessionsSince: "2000-01-01" } });
    expect((await call("GET", "/me", { token: me.accessToken })).body.user.email).toBe(EMAIL);
  });

  it("saves and unsaves a business, for this person only", async () => {
    expect((await call("PUT", `/me/saved/${SLUG}`)).status).toBe(401);
    expect((await call("PUT", `/me/saved/${SLUG}`, { token: me.accessToken })).body).toEqual({ slug: SLUG, saved: true });
    expect((await call("PUT", `/me/saved/${SLUG}`, { token: me.accessToken })).status).toBe(200);
    const list = await call("GET", "/me/saved", { token: me.accessToken });
    expect(list.body.results.map((l: Json) => l.slug)).toEqual([SLUG]);
    expect(JSON.stringify(list.body)).not.toContain("+233 20 000 0000");
    expect(list.headers.get("cache-control")).toBe("no-store");
    // A business that isn't public, or doesn't exist, can't be saved.
    expect((await call("PUT", `/me/saved/${DRAFT}`, { token: me.accessToken })).status).toBe(404);
    expect((await call("PUT", "/me/saved/no-such-business", { token: me.accessToken })).status).toBe(404);

    const other = await signIn(OTHER);
    expect((await call("GET", "/me/saved", { token: other.accessToken })).body.results).toEqual([]);
    expect((await call("DELETE", `/me/saved/${SLUG}`, { token: other.accessToken })).status).toBe(200);
    expect((await call("GET", "/me/saved", { token: me.accessToken })).body.results).toHaveLength(1);

    expect((await call("DELETE", `/me/saved/${SLUG}`, { token: me.accessToken })).body).toEqual({ slug: SLUG, saved: false });
    expect((await call("GET", "/me/saved", { token: me.accessToken })).body.results).toEqual([]);
  });

  it("signs one device out without touching another", async () => {
    const second = await signIn(EMAIL);
    expect((await call("POST", "/auth/sign-out", { token: second.accessToken })).body).toEqual({ signedOut: true });
    expect((await call("GET", "/me", { token: second.accessToken })).status).toBe(401);
    expect((await call("POST", "/auth/refresh", { body: { refreshToken: second.refreshToken } })).status).toBe(401);
    expect((await call("GET", "/me", { token: me.accessToken })).status).toBe(200);
    // With only the refresh token left (the access token ran out), signing out still works.
    const third = await signIn(EMAIL);
    await call("POST", "/auth/sign-out", { body: { refreshToken: third.refreshToken } });
    expect((await call("GET", "/me", { token: third.accessToken })).status).toBe(401);
    // Signing out with nothing, or with rubbish, answers the same.
    expect((await call("POST", "/auth/sign-out")).body).toEqual({ signedOut: true });
  });

  it("deletes the account only when asked plainly, and every token stops", async () => {
    expect((await call("DELETE", "/me", { token: me.accessToken })).body.error.code).toBe("confirm_needed");
    expect((await call("DELETE", "/me", { token: me.accessToken, body: { confirm: "yes" } })).body.error.code).toBe("confirm_needed");
    expect(await db.user.count({ where: { email: EMAIL } })).toBe(1);
    expect((await call("DELETE", "/me", { token: me.accessToken, body: { confirm: "DELETE" } })).body).toEqual({ deleted: true });
    expect(await db.user.count({ where: { email: EMAIL } })).toBe(0);
    expect(await db.appSession.count({ where: { user: { email: EMAIL } } })).toBe(0);
    expect((await call("GET", "/me", { token: me.accessToken })).status).toBe(401);
    expect((await call("POST", "/auth/refresh", { body: { refreshToken: me.refreshToken } })).status).toBe(401);
  });
});
