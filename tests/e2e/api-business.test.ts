// The apps' business mode (#221): an owner's Today, leads, deals and reviews, and what they can do with them.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE, clearEmails, db, emails, visitor } from "./helpers";

const tag = Math.random().toString(36).slice(2, 8);
const OWNER = `e2e-bizapi-owner-${tag}@example.test`;
const RIVAL = `e2e-bizapi-rival-${tag}@example.test`;
const NOBODY = `e2e-bizapi-nobody-${tag}@example.test`;
const CUSTOMER_EMAIL = `e2e-bizapi-customer-${tag}@example.test`;
const CUSTOMER_PHONE = "+233 24 555 0221";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(method: string, path: string, o: { body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { "x-forwarded-for": visitor() };
  if (o.body !== undefined) headers["content-type"] = "application/json";
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  const res = await fetch(`${BASE}/api/v1${path}`, { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) });
  const text = await res.text();
  return { status: res.status, text, body: (text ? JSON.parse(text) : {}) as Json };
}

async function signIn(email: string) {
  const mine = (l: { to: string[]; subject: string }[]) => l.filter((e) => e.to.includes(email) && /verification code/.test(e.subject));
  const before = mine(await emails()).length;
  expect((await call("POST", "/auth/code", { body: { email } })).status).toBe(200);
  const list = mine(await emails((l) => mine(l).length > before));
  const r = await call("POST", "/auth/verify", { body: { email, code: list[list.length - 1].subject.match(/^(\d{6}) /)![1] } });
  expect(r.status).toBe(200);
  return r.body.accessToken as string;
}

const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const four = () => Array.from({ length: 4 }, () => CHARS[Math.floor(Math.random() * CHARS.length)]).join("");
const ref = () => `PLG-${four()}-${four()}`;

let owner = "";
let rival = "";
let nobody = "";
const ids: string[] = [];
const lead: Record<string, string> = {};
let reportedDeal = "";

beforeAll(async () => {
  await clearEmails();
  owner = await signIn(OWNER);
  rival = await signIn(RIVAL);
  nobody = await signIn(NOBODY);
  const user = async (email: string) => (await db.user.findUniqueOrThrow({ where: { email } })).id;
  const base = { category: "special-services", kind: "Cleaning company", city: "Accra", area: "East Legon", blurb: "Cleans", about: "Home cleans.", phone: "0240001221", status: "verified" };
  const mine = await db.business.create({ data: { ...base, slug: `e2e-bizapi-${tag}`, name: "E2E Sparkle Cleaning", ownerId: await user(OWNER), images: JSON.stringify(["/images/homecare-cleaning.jpg"]) } });
  const theirs = await db.business.create({ data: { ...base, slug: `e2e-bizapi-rival-${tag}`, name: "E2E Rival Cleaning", ownerId: await user(RIVAL) } });
  ids.push(mine.id, theirs.id);
  const enquiry = async (key: string, data: Record<string, unknown>) => {
    lead[key] = (await db.enquiry.create({ data: { ref: ref(), businessId: mine.id, name: "Kwame Mensah", message: "Move-out clean for a 2-bed flat", ...data } })).id;
  };
  await enquiry("withEmail", { email: CUSTOMER_EMAIL, phone: CUSTOMER_PHONE });
  await enquiry("noEmail", { phone: CUSTOMER_PHONE, name: "Esi" });
  await enquiry("reported", { email: CUSTOMER_EMAIL, name: "Ama", createdAt: new Date(Date.now() - 4 * 86_400_000) });
  reportedDeal = (
    await db.conciergeDeal.create({
      data: { kind: "direct", enquiryId: lead.reported, businessId: mine.id, businessName: mine.name, description: "Deep clean, 3 rooms", valuePesewas: 80_000, customerRate: 0, businessRate: 1000, customerName: "Ama Owusu", customerEmail: CUSTOMER_EMAIL, customerStatus: "confirmed", source: "customer", businessStatus: "awaiting" },
    })
  ).id;
  await db.review.createMany({
    data: [
      { businessId: mine.id, ref: ref(), name: "Efua", rating: 5, body: "", tags: ["on_time", "good_work"], status: "approved" },
      { businessId: mine.id, ref: ref(), name: "Kofi", rating: 4, body: "Very thorough. Came an hour late but called ahead.", tags: ["good_work"], status: "approved" },
      { businessId: mine.id, ref: ref(), name: "Pending", rating: 1, body: "Not approved yet, so never counted.", tags: ["honest"], status: "pending" },
    ],
  });
});

afterAll(async () => {
  const enquiries = await db.enquiry.findMany({ where: { businessId: { in: ids } }, select: { id: true } });
  const deals = await db.conciergeDeal.findMany({ where: { businessId: { in: ids } }, select: { id: true } });
  await db.quote.deleteMany({ where: { businessId: { in: ids } } });
  await db.conciergeFee.deleteMany({ where: { dealId: { in: deals.map((d) => d.id) } } });
  await db.dealIssue.deleteMany({ where: { dealId: { in: deals.map((d) => d.id) } } });
  await db.conciergeDeal.deleteMany({ where: { id: { in: deals.map((d) => d.id) } } });
  await db.review.deleteMany({ where: { businessId: { in: ids } } });
  await db.enquiry.deleteMany({ where: { id: { in: enquiries.map((e) => e.id) } } });
  await db.business.deleteMany({ where: { id: { in: ids } } });
  await db.user.deleteMany({ where: { email: { startsWith: "e2e-bizapi-" } } });
  await db.signInCode.deleteMany({ where: { email: { startsWith: "e2e-bizapi-" } } });
  await db.rateLimit.deleteMany({ where: { OR: [{ key: { contains: ":u:" } }, { key: { startsWith: "signin" } }, { key: { startsWith: "api-" } }, { key: { startsWith: "owner-" } }] } });
});

describe("API v1: business mode", () => {
  it("is for signed-in owners only", async () => {
    expect((await call("GET", "/business")).status).toBe(401);
    const r = await call("GET", "/business", { token: nobody });
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe("not_an_owner");
  });

  it("gives the owner their business and what needs them", async () => {
    const r = await call("GET", "/business", { token: owner });
    expect(r.status).toBe(200);
    expect(r.body.business).toMatchObject({ name: "E2E Sparkle Cleaning", verified: true, live: true, availability: { value: "available" } });
    expect(r.body.business.image).toMatch(/homecare-cleaning\.jpg$/);
    expect(r.body.business.completeness.percent).toBeGreaterThanOrEqual(0);
    expect(r.body.month.bars).toHaveLength(6);
    expect(r.body.needs.toConfirm).toHaveLength(1);
    expect(r.body.needs.toConfirm[0]).toMatchObject({ customerName: "Ama", description: "Deep clean, 3 rooms", value: { pesewas: 80_000 }, feeWouldBe: { pesewas: 8_000 } });
    expect(r.body.needs.newLeads.count).toBe(2);
    // Never a customer's contact details.
    expect(r.text).not.toContain(CUSTOMER_EMAIL);
    expect(r.text).not.toContain("555 0221");
  });

  it("lists leads by name only", async () => {
    const r = await call("GET", "/business/leads", { token: owner });
    expect(r.status).toBe(200);
    const byId = Object.fromEntries((r.body.results as Json[]).map((l) => [l.id, l]));
    expect(byId[lead.withEmail]).toMatchObject({ name: "Kwame Mensah", via: "contact", state: "new", canQuote: true, canSetState: true });
    expect(byId[lead.noEmail].canQuote).toBe(false);
    expect(byId[lead.reported].deal.businessStatus).toBe("awaiting");
    expect(r.text).not.toContain(CUSTOMER_EMAIL);
    expect(r.text).not.toContain("555 0221");
  });

  it("changes a lead's state, but never another business's", async () => {
    expect((await call("POST", `/business/leads/${lead.noEmail}/state`, { token: rival, body: { state: "closed" } })).status).toBe(422);
    expect((await call("POST", `/business/leads/${lead.noEmail}/state`, { token: owner, body: { state: "sold" } })).status).toBe(422);
    expect((await call("POST", `/business/leads/${lead.noEmail}/state`, { token: owner, body: { state: "replied" } })).status).toBe(200);
    expect((await db.enquiry.findUniqueOrThrow({ where: { id: lead.noEmail } })).businessState).toBe("replied");
  });

  it("sends a quote to a customer who left an email", async () => {
    const no = await call("POST", `/business/leads/${lead.noEmail}/quote`, { token: owner, body: { description: "Move-out clean", value: "650", days: 14 } });
    expect(no.status).toBe(422);
    const bad = await call("POST", `/business/leads/${lead.withEmail}/quote`, { token: owner, body: { description: "Move-out clean", value: "lots", days: 14 } });
    expect(bad.body.error.field).toBe("value");
    const r = await call("POST", `/business/leads/${lead.withEmail}/quote`, { token: owner, body: { description: "Move-out clean, 2-bed flat", value: "650", days: 14, details: "Includes the oven." } });
    expect(r.status).toBe(200);
    const q = await db.quote.findFirstOrThrow({ where: { enquiryId: lead.withEmail } });
    expect(q).toMatchObject({ pricePesewas: 65_000, status: "sent" });
    await emails((l) => l.some((e) => e.to.includes(CUSTOMER_EMAIL) && /quote/i.test(e.subject)));
    const leads = await call("GET", "/business/leads", { token: owner });
    expect((leads.body.results as Json[]).find((l) => l.id === lead.withEmail)!.state).toBe("quoted");
    expect((await call("POST", `/business/quotes/${q.id}/withdraw`, { token: rival })).status).toBe(422);
    expect((await call("POST", `/business/quotes/${q.id}/withdraw`, { token: owner })).status).toBe(200);
  });

  it("records a deal the business agreed", async () => {
    const r = await call("POST", `/business/leads/${lead.noEmail}/deal`, { token: owner, body: { description: "Office clean, weekly", value: "1,200" } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, thanked: false });
    expect((await db.conciergeDeal.findFirstOrThrow({ where: { enquiryId: lead.noEmail } })).valuePesewas).toBe(120_000);
  });

  it("confirms a deal the customer reported, and needs a note to say it's not right", async () => {
    expect((await call("POST", `/business/deals/${reportedDeal}/answer`, { token: owner, body: { response: "disputed" } })).status).toBe(422);
    expect((await call("POST", `/business/deals/${reportedDeal}/answer`, { token: rival, body: { response: "confirmed" } })).status).toBe(422);
    expect((await call("POST", `/business/deals/${reportedDeal}/answer`, { token: owner, body: { response: "confirmed" } })).status).toBe(200);
    const deals = await call("GET", "/business/deals", { token: owner });
    const d = (deals.body.results as Json[]).find((x) => x.id === reportedDeal)!;
    expect(d.businessStatus).toBe("confirmed");
    expect(d.fee).toMatchObject({ amount: { pesewas: 8_000 }, status: "due" });
    expect(d.fee.payUrl).toMatch(/\/pay\/[\w-]+$/);
    expect(deals.text).not.toContain(CUSTOMER_EMAIL);
  });

  it("summarises approved reviews", async () => {
    const r = await call("GET", "/business/reviews", { token: owner });
    expect(r.status).toBe(200);
    expect(r.body.summary).toMatchObject({ count: 2, average: 4.5 });
    expect(r.body.summary.spread).toEqual([{ stars: 5, count: 1 }, { stars: 4, count: 1 }, { stars: 3, count: 0 }, { stars: 2, count: 0 }, { stars: 1, count: 0 }]);
    expect(r.body.summary.tags[0]).toEqual({ key: "good_work", label: "Good work", count: 2 });
    expect(r.body.results.map((x: Json) => x.name)).not.toContain("Pending");
  });

  it("sets availability", async () => {
    expect((await call("POST", "/business/availability", { token: owner, body: { availability: "closed" } })).status).toBe(422);
    expect((await call("POST", "/business/availability", { token: owner, body: { availability: "limited" } })).status).toBe(200);
    expect((await db.business.findUniqueOrThrow({ where: { id: ids[0] } })).availability).toBe("limited");
  });
});
