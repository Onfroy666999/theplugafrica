// The app's settings, push notifications and data copy (issue #227).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE, clearEmails, clearPushes, db, emails, pushes, visitor } from "./helpers";
import { CRON_TEST_SECRET } from "./setup";

const tag = Math.random().toString(36).slice(2, 8);
const CUSTOMER = `e2e-push-c-${tag}@example.test`;
const OWNER = `e2e-push-o-${tag}@example.test`;
const SLUG = `e2e-push-business-${tag}`;
const FRESH = `e2e-push-fresh-${tag}`;
const OWNER_TOKEN = `ExponentPushToken[e2eOwner${tag}]`;
const CUSTOMER_TOKEN = `ExponentPushToken[e2eCustomer${tag}]`;
const GONE_TOKEN = `ExponentPushToken[e2eGone${tag}]`;

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(method: string, path: string, o: { body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { "x-forwarded-for": visitor() };
  if (o.body !== undefined) headers["content-type"] = "application/json";
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  const res = await fetch(`${BASE}/api/v1${path}`, { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Json };
}

async function signIn(email: string) {
  const mine = (l: { to: string[]; subject: string }[]) => l.filter((e) => e.to.includes(email) && /verification code/.test(e.subject));
  const before = mine(await emails()).length;
  expect((await call("POST", "/auth/code", { body: { email } })).status).toBe(200);
  const list = mine(await emails((l) => mine(l).length > before));
  const code = list[list.length - 1].subject.match(/^(\d{6}) /)![1];
  const r = await call("POST", "/auth/verify", { body: { email, code } });
  expect(r.status).toBe(200);
  return r.body.accessToken as string;
}

const cron = (job: "daily" | "hourly") => fetch(`${BASE}/api/cron/${job}`, { method: "POST", headers: { "x-plug-cron": CRON_TEST_SECRET } }).then((r) => r.json() as Promise<Json>);
/** Quiet hours that are never now, so pushes go at once. */
const awake = { on: false };

let customer: string;
let owner: string;

beforeAll(async () => {
  await clearEmails();
  await clearPushes();
  customer = await signIn(CUSTOMER);
  owner = await signIn(OWNER);
  const ownerUser = await db.user.findUniqueOrThrow({ where: { email: OWNER } });
  const base = { category: "rentals", kind: "Apartment", city: "Accra", area: "Osu", blurb: "x", about: "x", images: "[]", phone: "+233 20 000 0000" };
  await db.business.create({ data: { ...base, slug: SLUG, name: "E2E Push Homes", status: "verified", ownerId: ownerUser.id } });
});

afterAll(async () => {
  await db.business.deleteMany({ where: { slug: { in: [SLUG, FRESH] } } });
  await db.user.deleteMany({ where: { email: { in: [CUSTOMER, OWNER] } } });
  await db.signInCode.deleteMany({ where: { email: { in: [CUSTOMER, OWNER] } } });
  await db.rateLimit.deleteMany({ where: { OR: [{ key: { startsWith: "signin" } }, { key: { startsWith: "api-" } }, { key: { startsWith: "form:" } }] } });
});

describe("API v1: settings", () => {
  it("starts from the defaults", async () => {
    const r = await call("GET", "/me/settings", { token: customer });
    expect(r.status).toBe(200);
    expect(r.body.settings).toEqual({
      city: null,
      interests: [],
      notifications: {
        kinds: { replies: true, deals: true, followUps: true, newInCity: true, news: false, leads: true, reviews: true, stock: true },
        quiet: { on: true, from: "22:00", until: "07:00" },
      },
    });
  });

  it("changes only what is sent, and refuses what it doesn't know", async () => {
    let r = await call("PATCH", "/me/settings", { token: customer, body: { city: "Accra", interests: ["rentals", "education", "rentals"], notifications: { kinds: { news: true }, quiet: { from: "23:30" } } } });
    expect(r.status).toBe(200);
    expect(r.body.settings.city).toBe("Accra");
    expect(r.body.settings.interests).toEqual(["rentals", "education"]);
    expect(r.body.settings.notifications.kinds.news).toBe(true);
    expect(r.body.settings.notifications.kinds.replies).toBe(true);
    expect(r.body.settings.notifications.quiet).toEqual({ on: true, from: "23:30", until: "07:00" });

    for (const body of [{ city: "Lagos" }, { interests: ["emergency"] }, { notifications: { kinds: { everything: true } } }, { notifications: { quiet: { from: "25:00" } } }, { notifications: { kinds: { news: "yes" } } }]) {
      r = await call("PATCH", "/me/settings", { token: customer, body });
      expect(r.status, JSON.stringify(body)).toBe(400);
    }
    r = await call("PATCH", "/me/settings", { token: customer, body: { city: null } });
    expect(r.body.settings.city).toBeNull();
    expect(r.body.settings.interests).toEqual(["rentals", "education"]);
  });

  it("needs a signed-in person", async () => {
    expect((await call("GET", "/me/settings")).status).toBe(401);
    expect((await call("POST", "/me/devices", { body: { token: OWNER_TOKEN, platform: "android" } })).status).toBe(401);
  });
});

describe("API v1: push notifications", () => {
  it("registers a phone, and refuses what isn't an Expo token", async () => {
    expect((await call("POST", "/me/devices", { token: owner, body: { token: "not-a-token", platform: "android" } })).status).toBe(400);
    expect((await call("POST", "/me/devices", { token: owner, body: { token: OWNER_TOKEN, platform: "windows" } })).status).toBe(400);
    expect((await call("POST", "/me/devices", { token: owner, body: { token: OWNER_TOKEN, platform: "android" } })).status).toBe(200);
    // Repeating it is fine, and doesn't make a second device.
    expect((await call("POST", "/me/devices", { token: owner, body: { token: OWNER_TOKEN, platform: "android" } })).status).toBe(200);
    expect(await db.pushDevice.count({ where: { token: OWNER_TOKEN } })).toBe(1);
    await call("PATCH", "/me/settings", { token: owner, body: { notifications: { quiet: awake } } });
  });

  it("tells the owner about a new request, without the customer's phone or email", async () => {
    await clearPushes();
    const r = await call("POST", `/listings/${SLUG}/requests`, { token: customer, body: { message: "Is the two-bedroom flat still free in January?", city: "Accra", name: "Esi Customer", phone: "0240000123" } });
    expect(r.status).toBe(201);
    const list = await pushes((l) => l.some((p) => p.to === OWNER_TOKEN));
    const p = list.find((x) => x.to === OWNER_TOKEN)!;
    expect(p.title).toMatch(/^New request from /);
    expect(p.data.url).toBe("/leads");
    expect(JSON.stringify(p)).not.toContain("0240000123");
    expect(JSON.stringify(p)).not.toContain(CUSTOMER);
  });

  it("sends nothing for a kind that's switched off", async () => {
    await call("PATCH", "/me/settings", { token: owner, body: { notifications: { kinds: { leads: false } } } });
    await clearPushes();
    expect((await call("POST", `/listings/${SLUG}/requests`, { token: customer, body: { message: "And the three-bedroom one, please?", city: "Accra", name: "Esi Customer", phone: "0240000123" } })).status).toBe(201);
    await new Promise((r) => setTimeout(r, 1500));
    expect((await pushes()).filter((p) => p.to === OWNER_TOKEN)).toHaveLength(0);
    await call("PATCH", "/me/settings", { token: owner, body: { notifications: { kinds: { leads: true } } } });
  });

  it("keeps pushes for after quiet hours, and the hourly job sends them when they're due", async () => {
    // Quiet from a minute ago until a minute before that (so, all day but one minute just past): it's quiet now.
    const hhmm = (ms: number) => new Date(Date.now() - ms).toISOString().slice(11, 16);
    await call("PATCH", "/me/settings", { token: owner, body: { notifications: { quiet: { on: true, from: hhmm(60_000), until: hhmm(120_000) } } } });
    await clearPushes();
    expect((await call("POST", `/listings/${SLUG}/requests`, { token: customer, body: { message: "Can I see the flat on Saturday morning?", city: "Accra", name: "Esi Customer", phone: "0240000123" } })).status).toBe(201);
    const ownerUser = await db.user.findUniqueOrThrow({ where: { email: OWNER } });
    const held = await db.pushMessage.findFirstOrThrow({ where: { userId: ownerUser.id, sentAt: null }, orderBy: { createdAt: "desc" } });
    expect(held.sendAfter.getTime()).toBeGreaterThan(Date.now());
    expect((await cron("hourly")).pushesSent).toBe(0);
    expect((await pushes()).filter((p) => p.to === OWNER_TOKEN)).toHaveLength(0);

    await db.pushMessage.update({ where: { id: held.id }, data: { sendAfter: new Date(Date.now() - 1000) } });
    expect((await cron("hourly")).pushesSent).toBeGreaterThanOrEqual(1);
    expect((await pushes((l) => l.some((p) => p.to === OWNER_TOKEN))).filter((p) => p.to === OWNER_TOKEN)).toHaveLength(1);
    expect(await db.pushMessage.findUniqueOrThrow({ where: { id: held.id } })).toMatchObject({ sentAt: expect.any(Date) });
    await call("PATCH", "/me/settings", { token: owner, body: { notifications: { quiet: awake } } });
  });

  it("forgets a phone Expo says is gone, and one that signs out", async () => {
    expect((await call("POST", "/me/devices", { token: owner, body: { token: GONE_TOKEN, platform: "ios" } })).status).toBe(200);
    expect((await call("POST", `/listings/${SLUG}/requests`, { token: customer, body: { message: "One more question about parking, please.", city: "Accra", name: "Esi Customer", phone: "0240000123" } })).status).toBe(201);
    await pushes((l) => l.some((p) => p.to === GONE_TOKEN));
    for (let i = 0; i < 20 && (await db.pushDevice.count({ where: { token: GONE_TOKEN } })); i++) await new Promise((r) => setTimeout(r, 200));
    expect(await db.pushDevice.count({ where: { token: GONE_TOKEN } })).toBe(0);

    // Someone else can't remove the owner's phone.
    await call("DELETE", "/me/devices", { token: customer, body: { token: OWNER_TOKEN } });
    expect(await db.pushDevice.count({ where: { token: OWNER_TOKEN } })).toBe(1);
    expect((await call("DELETE", "/me/devices", { token: owner, body: { token: OWNER_TOKEN } })).status).toBe(200);
    expect(await db.pushDevice.count({ where: { token: OWNER_TOKEN } })).toBe(0);
  });

  it("tells people in its city about a newly verified business they're into, once", async () => {
    await call("PATCH", "/me/settings", { token: customer, body: { city: "Accra", interests: ["rentals"], notifications: { quiet: awake } } });
    expect((await call("POST", "/me/devices", { token: customer, body: { token: CUSTOMER_TOKEN, platform: "android" } })).status).toBe(200);
    await db.business.create({
      data: { category: "rentals", kind: "Apartment", city: "Accra", area: "Osu", blurb: "x", about: "x", images: "[]", slug: FRESH, name: "E2E Fresh Lets", status: "verified", verifiedAt: new Date() },
    });
    await clearPushes();
    const out = await cron("daily");
    expect(out.cityNews).toBeGreaterThanOrEqual(1);
    const p = (await pushes((l) => l.some((x) => x.to === CUSTOMER_TOKEN))).find((x) => x.to === CUSTOMER_TOKEN)!;
    expect(p.title).toMatch(/^New in Accra/);
    expect(JSON.stringify(p)).toContain("E2E Fresh Lets");

    await clearPushes();
    await cron("daily");
    await new Promise((r) => setTimeout(r, 1000));
    expect((await pushes()).filter((x) => x.to === CUSTOMER_TOKEN && x.body.includes("E2E Fresh Lets"))).toHaveLength(0);
  });
});

describe("API v1: a copy of my data", () => {
  it("emails it as a file, once a day", async () => {
    const r = await call("POST", "/me/export", { token: customer });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ sent: true, email: CUSTOMER });
    const mail = (await emails((l) => l.some((e) => e.to.includes(CUSTOMER) && /copy|data/i.test(e.subject)))).find((e) => e.to.includes(CUSTOMER) && /data/i.test(e.subject)) as unknown as { attachments: { filename: string; content: string }[] };
    expect(mail.attachments[0].filename).toBe("your-plug-data.json");
    const data = JSON.parse(Buffer.from(mail.attachments[0].content, "base64").toString("utf8"));
    expect(data.account.email).toBe(CUSTOMER);
    expect(data.settings.city).toBe("Accra");
    expect(data.requests.length).toBeGreaterThanOrEqual(1);

    expect((await call("POST", "/me/export", { token: customer })).status).toBe(429);
  });
});
