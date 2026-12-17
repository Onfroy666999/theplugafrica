// The apps' review prompts (#219): "Did you go ahead?" and "How was it?" cards, and reviews with quick tags.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE, clearEmails, db, emails, visitor } from "./helpers";

const tag = Math.random().toString(36).slice(2, 8);
const EMAIL = `e2e-prompts-${tag}@example.test`;
const OTHER = `e2e-prompts-other-${tag}@example.test`;
const SLUG = `e2e-prompts-business-${tag}`;
const EXAMPLE = `e2e-prompts-example-${tag}`;
const DAY = 86_400_000;

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(method: string, path: string, o: { body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { "x-forwarded-for": visitor() };
  if (o.body !== undefined) headers["content-type"] = "application/json";
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  const res = await fetch(`${BASE}/api/v1${path}`, { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Json };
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
let other = "";
let userId = "";
let ids: string[] = [];
const refs: Record<string, string> = {};
const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const four = () => Array.from({ length: 4 }, () => CHARS[Math.floor(Math.random() * CHARS.length)]).join("");
const ref = () => `PLG-${four()}-${four()}`;

beforeAll(async () => {
  await clearEmails();
  const base = { category: "rentals", kind: "Apartment", city: "Accra", area: "Osu", blurb: "x", about: "x", images: "[]", phone: "+233 20 555 0219", status: "verified" };
  ids = [
    (await db.business.create({ data: { ...base, slug: SLUG, name: "E2E Prompts Business" } })).id,
    (await db.business.create({ data: { ...base, slug: EXAMPLE, name: "E2E Prompts Example", isExample: true } })).id,
  ];
  token = await signIn(EMAIL);
  other = await signIn(OTHER);
  userId = (await db.user.findUniqueOrThrow({ where: { email: EMAIL } })).id;
  const at = (days: number) => new Date(Date.now() - days * DAY);
  const make = async (key: string, days: number, data: Record<string, unknown> = {}) => {
    refs[key] = ref();
    await db.enquiry.create({ data: { ref: refs[key], businessId: ids[0], userId, createdAt: at(days), ...data } });
  };
  await make("fresh", 1);
  await make("ask", 4);
  await make("old", 40);
  await make("no", 5, { followUpAnswer: "no", followUpAnsweredAt: at(1) });
  await make("talkingRecent", 6, { followUpAnswer: "talking", followUpAnsweredAt: at(2) });
  await make("talkingOld", 12, { followUpAnswer: "talking", followUpAnsweredAt: at(8) });
  await make("yes", 8, { followUpAnswer: "yes", followUpAnsweredAt: at(3) });
  await make("hidden", 4, { promptHiddenAt: at(1) });
  refs.example = ref();
  await db.enquiry.create({ data: { ref: refs.example, businessId: ids[1], userId, createdAt: at(4) } });
});

afterAll(async () => {
  const enquiries = await db.enquiry.findMany({ where: { businessId: { in: ids } }, select: { id: true } });
  await db.conciergeDeal.deleteMany({ where: { enquiryId: { in: enquiries.map((e) => e.id) } } });
  await db.review.deleteMany({ where: { businessId: { in: ids } } });
  await db.enquiry.deleteMany({ where: { businessId: { in: ids } } });
  await db.user.deleteMany({ where: { email: { startsWith: "e2e-prompts-" } } });
  await db.signInCode.deleteMany({ where: { email: { startsWith: "e2e-prompts-" } } });
  await db.business.deleteMany({ where: { id: { in: ids } } });
  await db.rateLimit.deleteMany({ where: { OR: [{ key: { contains: ":u:" } }, { key: { startsWith: "signin" } }, { key: { startsWith: "api-" } }] } });
});

const asks = async (t = token) => Object.fromEntries(((await call("GET", "/me/prompts", { token: t })).body.results as Json[]).map((p) => [p.ref, p.ask]));

describe("API v1: review prompts", () => {
  it("needs sign-in and lists only this person's contacts that are due", async () => {
    expect((await call("GET", "/me/prompts")).status).toBe(401);
    const r = await call("GET", "/me/prompts", { token });
    expect(r.status).toBe(200);
    expect(r.body.results[0]).toMatchObject({ listing: { slug: SLUG } });
    expect(await asks()).toEqual({ [refs.ask]: "went_ahead", [refs.talkingOld]: "went_ahead", [refs.yes]: "review" });
    expect(await asks(other)).toEqual({});
  });

  it("answers: not yet, no, hide, and yes records the deal like the follow-up page", async () => {
    expect((await call("POST", `/me/prompts/${refs.ask}`, { token: other, body: { answer: "no" } })).status).toBe(404);
    expect((await call("POST", `/me/prompts/${refs.ask}`, { token, body: { answer: "maybe" } })).body.error.code).toBe("invalid");
    expect((await call("POST", `/me/prompts/${refs.ask}`, { token, body: { answer: "yes", description: "Two-bed flat", value: "lots" } })).status).toBe(422);

    expect((await call("POST", `/me/prompts/${refs.ask}`, { token, body: { answer: "yes", description: "Two-bed flat, first month", value: "3,500" } })).status).toBe(200);
    const deal = await db.conciergeDeal.findFirstOrThrow({ where: { enquiry: { ref: refs.ask } } });
    expect(deal).toMatchObject({ kind: "direct", source: "customer", businessStatus: "awaiting", valuePesewas: 350_000 });
    expect((await call("POST", `/me/prompts/${refs.ask}`, { token, body: { answer: "yes", description: "Again", value: "1" } })).status).toBe(409);

    expect((await call("POST", `/me/prompts/${refs.talkingOld}`, { token, body: { answer: "talking" } })).status).toBe(200);
    expect((await call("POST", `/me/prompts/${refs.yes}`, { token, body: { answer: "hide" } })).status).toBe(200);
    expect(await asks()).toEqual({ [refs.ask]: "review" });
  });

  it("takes a review with tags and no words, and shows the tags once approved", async () => {
    expect((await call("GET", "/review-tags")).body.tags[0]).toEqual({ key: "on_time", label: "On time" });
    const bad = await call("POST", `/listings/${SLUG}/reviews`, { token, body: { ref: refs.ask, rating: 5, body: "Great" } });
    expect(bad.body.error.code).toBe("invalid");
    expect((await call("POST", `/listings/${SLUG}/reviews`, { token, body: { ref: refs.ask, rating: 5, tags: ["nope"] } })).body.error.code).toBe("invalid");
    const r = await call("POST", `/listings/${SLUG}/reviews`, { token, body: { ref: refs.ask, rating: 5, name: "Ama O.", tags: ["would_use_again", "on_time", "on_time"] } });
    expect(r.status).toBe(201);
    expect(await db.review.findUniqueOrThrow({ where: { ref: refs.ask } })).toMatchObject({ body: "", tags: ["on_time", "would_use_again"] });
    expect(await asks()).toEqual({});
    await db.review.update({ where: { ref: refs.ask }, data: { status: "approved" } });
    expect((await call("GET", `/listings/${SLUG}`)).body.reviews[0]).toMatchObject({ rating: 5, body: "", tags: ["On time", "Would use again"] });
  });
});

