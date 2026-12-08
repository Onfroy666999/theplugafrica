// The API for the mobile apps, what a signed-in person sends (issue #215): contacting a business, requests, concierge
// requests, reviews, messages, and their own list of requests.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE, REF, clearEmails, db, emails, visitor } from "./helpers";

const tag = Math.random().toString(36).slice(2, 8);
const EMAIL = `e2e-appreq-${tag}@example.test`;
const OTHER = `e2e-appreq-other-${tag}@example.test`;
const SLUG = `e2e-appreq-business-${tag}`;
const MEDIATED = `e2e-appreq-lawyer-${tag}`;
const DRAFT = `e2e-appreq-draft-${tag}`;
const PHONE = "+233 20 555 0101";
const NAME = `E2E App ${tag}`;

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(method: string, path: string, o: { body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { "x-forwarded-for": visitor() };
  if (o.body !== undefined) headers["content-type"] = "application/json";
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  const res = await fetch(`${BASE}/api/v1${path}`, { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, body: (text ? JSON.parse(text) : {}) as Json };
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

let token = "";
let ids: string[] = [];
let contactRef = "";

beforeAll(async () => {
  await clearEmails();
  const base = { category: "rentals", kind: "Apartment", city: "Accra", area: "Osu", blurb: "x", about: "x", images: "[]", phone: PHONE, whatsapp: PHONE, email: `owner-${tag}@example.test`, status: "verified" };
  ids = [
    (await db.business.create({ data: { ...base, slug: SLUG, name: "E2E AppReq Business" } })).id,
    (await db.business.create({ data: { ...base, slug: MEDIATED, name: "E2E AppReq Lawyer", mediated: true } })).id,
    (await db.business.create({ data: { ...base, slug: DRAFT, name: "E2E AppReq Draft", status: "draft" } })).id,
  ];
  token = await signIn(EMAIL);
  await call("PATCH", "/me", { token, body: { name: NAME, phone: "+233 24 000 1111" } });
});

afterAll(async () => {
  await db.review.deleteMany({ where: { businessId: { in: ids } } });
  await db.enquiry.deleteMany({ where: { businessId: { in: ids } } });
  await db.conciergeRequest.deleteMany({ where: { name: { startsWith: NAME } } });
  await db.contactMessage.deleteMany({ where: { name: { startsWith: NAME } } });
  await db.user.deleteMany({ where: { email: { startsWith: "e2e-appreq-" } } });
  await db.signInCode.deleteMany({ where: { email: { startsWith: "e2e-appreq-" } } });
  await db.business.deleteMany({ where: { id: { in: ids } } });
  await db.rateLimit.deleteMany({ where: { OR: [{ key: { contains: ":u:" } }, { key: { startsWith: "signin" } }, { key: { startsWith: "api-" } }] } });
});

describe("API v1: contacting a business", () => {
  it("needs sign-in for everything a person sends", async () => {
    for (const [method, path] of [
      ["POST", `/listings/${SLUG}/contact`], ["POST", `/listings/${SLUG}/requests`], ["POST", `/listings/${SLUG}/reviews`],
      ["POST", "/concierge-requests"], ["POST", "/contact-messages"], ["GET", "/me/requests"], ["GET", "/me/payments"],
    ]) {
      const r = await call(method, path, method === "POST" ? { body: {} } : {});
      expect(r.status, path).toBe(401);
      expect(r.text, path).not.toContain(PHONE);
    }
    expect(await db.enquiry.count({ where: { businessId: { in: ids } } })).toBe(0);
  });

  it("gives the details with a reference, and records the introduction", async () => {
    const r = await call("POST", `/listings/${SLUG}/contact`, { token });
    expect(r.status).toBe(201);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.body.ref).toMatch(REF("PLG"));
    expect(r.body.contact).toEqual({ phone: PHONE, whatsapp: PHONE, email: `owner-${tag}@example.test` });
    expect(r.body.disclaimer).toContain("directory");
    contactRef = r.body.ref;
    const row = await db.enquiry.findUniqueOrThrow({ where: { ref: contactRef }, include: { user: true } });
    expect(row).toMatchObject({ kind: "contact", businessId: ids[0] });
    expect(row.user?.email).toBe(EMAIL);
    // Asking again gives the same reference: codes can't be collected in bulk.
    expect((await call("POST", `/listings/${SLUG}/contact`, { token })).body.ref).toBe(contactRef);
    expect(await db.enquiry.count({ where: { businessId: ids[0] } })).toBe(1);
    // The public listing still shows no details.
    expect((await call("GET", `/listings/${SLUG}`)).text).not.toContain(PHONE);
  });

  it("never gives the details of a business reached through the concierge, or of one that isn't public", async () => {
    const r = await call("POST", `/listings/${MEDIATED}/contact`, { token });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("concierge_only");
    expect(r.text).not.toContain(PHONE);
    const req = await call("POST", `/listings/${MEDIATED}/requests`, { token, body: { city: "Accra", message: "Please help me with a lease." } });
    expect(req.body.error.code).toBe("concierge_only");
    for (const slug of [DRAFT, "no-such-business", "UPPER"]) {
      const d = await call("POST", `/listings/${slug}/contact`, { token });
      expect(d.status, slug).toBe(404);
      expect(d.text, slug).not.toContain(PHONE);
    }
    expect(await db.enquiry.count({ where: { businessId: { in: [ids[1], ids[2]] } } })).toBe(0);
  });

  it("sends a request to a business, with the account's details filled in", async () => {
    const r = await call("POST", `/listings/${SLUG}/requests`, { token, body: { city: "Accra", message: "I'd like to view the flat this weekend.", serviceMode: "their_place", preferredDate: "2027-01-15", timeOfDay: "Morning" } });
    expect(r.status).toBe(201);
    expect(r.body.ref).toMatch(REF("PLG"));
    const row = await db.enquiry.findUniqueOrThrow({ where: { ref: r.body.ref }, include: { user: true } });
    expect(row).toMatchObject({ kind: "request", name: NAME, phone: "+233 24 000 1111", email: EMAIL, city: "Accra", serviceMode: "their_place", preferredDate: "2027-01-15", timeOfDay: "Morning" });
    expect(row.user?.email).toBe(EMAIL);
    for (const body of [{ city: "Accra", message: "short" }, { message: "No city given at all here." }, { city: "Accra", message: { $gt: "" } }, { city: "Accra", message: "A good long message here.", serviceMode: "anywhere" }]) {
      const bad = await call("POST", `/listings/${SLUG}/requests`, { token, body });
      expect(bad.status, JSON.stringify(body)).toBe(400);
      expect(bad.body.error.code).toBe("invalid");
    }
  });

  it("sends a concierge request, linked to the account and the business asked about", async () => {
    const r = await call("POST", "/concierge-requests", { token, body: { category: "business", city: "Accra", details: "I need a lawyer to review a lease.", when: "This week", listing: MEDIATED } });
    expect(r.status).toBe(201);
    expect(r.body.ref).toMatch(REF("CNC"));
    const row = await db.conciergeRequest.findUniqueOrThrow({ where: { ref: r.body.ref }, include: { user: true } });
    expect(row).toMatchObject({ name: NAME, email: EMAIL, businessId: ids[1], fromMember: false });
    expect(row.user?.email).toBe(EMAIL);
    expect((await call("POST", "/concierge-requests", { token, body: { city: "Accra" } })).body.error.code).toBe("invalid");
    // The account a request belongs to comes from the token, never from what is sent.
    const other = await db.user.create({ data: { email: OTHER } });
    const spoof = await call("POST", "/concierge-requests", { token, body: { category: "business", city: "Accra", details: "Trying to file this under someone else.", when: "Soon", userId: other.id, fromMember: true } });
    expect(await db.conciergeRequest.findUniqueOrThrow({ where: { ref: spoof.body.ref } })).toMatchObject({ fromMember: false });
    expect(await db.conciergeRequest.count({ where: { userId: other.id } })).toBe(0);
  });

  it("sends a message to the team", async () => {
    const r = await call("POST", "/contact-messages", { token, body: { topic: "A general question", message: "How do I change my email address?" } });
    expect(r.status).toBe(201);
    expect(r.body.ref).toMatch(REF("MSG"));
    expect((await call("POST", "/contact-messages", { token, body: { topic: "Nonsense", message: "How do I change my email address?" } })).body.error.code).toBe("invalid");
  });
});

describe("API v1: reviews and my requests", () => {
  it("takes one review per reference, for the business it belongs to, and holds it for approval", async () => {
    const review = { rating: 5, body: "Quick to reply and the flat was as described." };
    expect((await call("POST", `/listings/${SLUG}/reviews`, { token, body: { ...review, ref: "PLG-AAAA-BBBB" } })).body.error.code).toBe("ref_unknown");
    expect((await call("POST", `/listings/${MEDIATED}/reviews`, { token, body: { ...review, ref: contactRef } })).body.error.code).toBe("ref_unknown");
    expect((await call("POST", `/listings/${SLUG}/reviews`, { token, body: { ...review, rating: 9, ref: contactRef } })).body.error.code).toBe("invalid");
    const r = await call("POST", `/listings/${SLUG}/reviews`, { token, body: { ...review, ref: contactRef.toLowerCase() } });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ ref: contactRef, status: "awaiting_approval" });
    expect(await db.review.findUniqueOrThrow({ where: { ref: contactRef } })).toMatchObject({ status: "pending", name: NAME, rating: 5 });
    const again = await call("POST", `/listings/${SLUG}/reviews`, { token, body: { ...review, ref: contactRef } });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("ref_used");
    // Not public until approved.
    expect((await call("GET", `/listings/${SLUG}`)).body.reviews).toEqual([]);
  });

  it("lists a person's own requests, and nobody else's", async () => {
    const r = await call("GET", "/me/requests", { token });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.body.results.map((x: Json) => x.kind).sort()).toEqual(["concierge", "concierge", "contact", "request"]);
    const contact = r.body.results.find((x: Json) => x.kind === "contact");
    expect(contact).toMatchObject({ ref: contactRef, listingSlug: SLUG, status: "Shared with you" });
    expect(r.text).not.toContain(PHONE);
    const otherToken = await signIn(OTHER);
    expect((await call("GET", "/me/requests", { token: otherToken })).body.results).toEqual([]);
    expect((await call("GET", "/me/payments", { token })).body).toEqual({ results: [] });
  });

  it("limits how many requests one person can send in an hour, whatever address they come from", async () => {
    const t = await signIn(`e2e-appreq-flood-${tag}@example.test`);
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await call("POST", `/listings/${SLUG}/requests`, { token: t, body: { name: NAME, phone: "+233 24 000 2222", city: "Accra", message: `Request number ${i} from the same person.` } })).status);
    expect(statuses).toEqual([201, 201, 201, 201, 201, 201, 429]);
  });
});
