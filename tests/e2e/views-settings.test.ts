// Listing views and the business's Settings (issue #171): one view per visitor per day, never bots, the owner or
// the team; settings change the listing's availability and where request emails go.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE, act, adminCredentials, db, emails, form, page, signIn, visitor } from "./helpers";

const tag = Math.random().toString(36).slice(2, 8);
const OWNER = `e2e-vs-owner-${tag}@example.test`;
const REQUESTS = `e2e-vs-requests-${tag}@example.test`;
const SLUG = `e2e-vs-${tag}`;
const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
let owner: string | null = null;
let admin: string | null = null;
let businessId = "";

async function codeFor(email: string) {
  const list = await emails((l) => l.some((e) => e.to.includes(email) && /verification code/.test(e.subject)));
  const mine = list.filter((e) => e.to.includes(email) && /verification code/.test(e.subject));
  return mine[mine.length - 1].subject.match(/^(\d{6}) /)![1];
}
const beacon = (o: { ip: string; ua?: string; cookie?: string | null }) =>
  fetch(`${BASE}/api/listing-view`, { method: "POST", body: SLUG, headers: { "x-forwarded-for": o.ip, "user-agent": o.ua ?? BROWSER, ...(o.cookie ? { Cookie: o.cookie } : {}) } });
const views = async () => (await db.listingViewDay.aggregate({ where: { businessId }, _sum: { views: true } }))._sum.views ?? 0;

beforeAll(async () => {
  admin = (await signIn(adminCredentials().email, adminCredentials().password, visitor())).cookie;
  await act("requestSignInCode", [form({ email: OWNER })], { at: "/account/sign-in", ip: visitor() });
  owner = (await act("verifySignInCode", [form({ email: OWNER, code: await codeFor(OWNER), next: "/business" }, { human: false })], { at: "/account/sign-in", ip: visitor() })).cookie;
  const u = await db.user.findUniqueOrThrow({ where: { email: OWNER } });
  businessId = (
    await db.business.create({
      data: { name: `VS Tutors ${tag}`, slug: SLUG, category: "education", kind: "Tutors", city: "Accra", area: "Osu", blurb: "Maths tutors", about: "Maths tutors.", status: "verified", phone: "0240001710", ownerId: u.id },
    })
  ).id;
});

afterAll(async () => {
  await db.enquiry.deleteMany({ where: { businessId } });
  await db.business.deleteMany({ where: { id: businessId } });
  await db.user.deleteMany({ where: { email: OWNER } });
});

describe("listing views", () => {
  it("count each person once a day, and never bots, the owner or the team", async () => {
    const ip = visitor();
    expect((await beacon({ ip })).status).toBe(204);
    await beacon({ ip });
    expect(await views()).toBe(1);
    await beacon({ ip: visitor() });
    expect(await views()).toBe(2);
    await beacon({ ip: visitor(), ua: "Mozilla/5.0 (compatible; Googlebot/2.1)" });
    await beacon({ ip: visitor(), ua: "WhatsApp/2.23" });
    await beacon({ ip: visitor(), cookie: owner });
    await beacon({ ip: visitor(), cookie: admin });
    expect(await views()).toBe(2);
    await fetch(`${BASE}/api/listing-view`, { method: "POST", body: "../nope", headers: { "x-forwarded-for": visitor(), "user-agent": BROWSER } });
    expect(await views()).toBe(2);
  });

  it("show on the dashboard", async () => {
    const html = (await page("/business", owner)).html;
    expect(html).toContain("Listing views");
    expect((await page(`/listing/${SLUG}`)).status).toBe(200);
  });
});

describe("settings", () => {
  it("refuse a bad email, then save availability and where emails go", async () => {
    expect((await page("/business/settings", owner)).status).toBe(200);
    const bad = await act("saveBusinessSettings", [form({ availability: "limited", requestEmail: "not-an-email", alertEmail: "" }, { human: false })], { cookie: owner, at: "/business/settings", ip: visitor() });
    expect(bad.result).toMatchObject({ ok: false });
    const ok = await act("saveBusinessSettings", [form({ availability: "unavailable", requestEmail: REQUESTS, alertEmail: "" }, { human: false })], { cookie: owner, at: "/business/settings", ip: visitor() });
    expect(ok.result).toEqual({ ok: true });
    expect(await db.business.findUniqueOrThrow({ where: { id: businessId } })).toMatchObject({ availability: "unavailable", requestEmail: REQUESTS, alertEmail: null });
    expect((await page(`/listing/${SLUG}`)).html).toContain("Not taking");
  });

  it("send customer requests to the address chosen", async () => {
    const r = await act("sendBusinessRequest", [SLUG, form({ name: "E2E Parent", phone: "0240001711", email: `e2e-vs-parent-${tag}@example.test`, city: "Accra", message: "Can you start maths lessons next week?", serviceMode: "my_place", area: "Osu" })], { ip: visitor() });
    expect(r.result).toMatchObject({ ok: true });
    await emails((l) => l.some((e) => e.to.includes(REQUESTS) && e.subject.includes("request")));
  });

  it("is read-only for the team viewing as the business", async () => {
    const html = (await page("/business/settings", `${admin}; plug_view_as=${businessId}`)).html;
    expect(html).toContain(REQUESTS);
    expect(html).not.toContain("Save settings");
  });
});
