// Automatic deal recording end to end: quotes (issue #162) and the daily follow-ups (issue #163).
// A business sends a quote, the customer accepts (deal recorded) or declines; the daily job asks "Did you go ahead?"
// at 3 and 10 days, reminds customers about deal summaries, expires quotes, and never sends the same email twice.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE, act, adminCredentials, db, emails, form, page, signIn, visitor } from "./helpers";
import { CRON_TEST_SECRET } from "./setup";

const tag = Math.random().toString(36).slice(2, 8);
const OWNER = `e2e-qf-owner-${tag}@example.test`;
const mail = (n: string) => `e2e-qf-${n}-${tag}@example.test`;
const DAY = 86_400_000;
let owner: string | null = null;
let admin: string | null = null;
let businessId = "";
let ownerlessId = "";
const ids: Record<string, string> = {};

async function codeFor(email: string) {
  const list = await emails((l) => l.some((e) => e.to.includes(email) && /verification code/.test(e.subject)));
  const mine = list.filter((e) => e.to.includes(email) && /verification code/.test(e.subject));
  return mine[mine.length - 1].subject.match(/^(\d{6}) /)![1];
}
const asOwner = (name: string, args: unknown[] = []) => act(name, args, { cookie: owner, at: "/business", ip: visitor() });
const ref = () => `PLG-${tag.slice(0, 4).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
const lead = (key: string, data: { email?: string | null; createdAt?: Date; followUp1At?: Date; business?: string }) =>
  db.enquiry
    .create({ data: { ref: ref(), businessId: data.business ?? businessId, name: `Customer ${key}`, phone: "0200000163", email: data.email === undefined ? mail(key) : data.email, createdAt: data.createdAt, followUp1At: data.followUp1At, followUpToken: data.followUp1At ? `${tag}${"0".repeat(26)}`.slice(0, 32).replace(/[^a-f0-9]/g, "a") : undefined } })
    .then((e) => (ids[key] = e.id));
const runJobs = async (key = CRON_TEST_SECRET) => {
  const res = await fetch(`${BASE}/api/cron/daily`, { method: "POST", headers: { "x-plug-cron": key } });
  return { status: res.status, body: res.status === 200 ? ((await res.json()) as Record<string, number>) : null };
};
const sentTo = async (to: string, subject: RegExp) => (await emails()).filter((e) => e.to.includes(to) && subject.test(e.subject));

beforeAll(async () => {
  admin = (await signIn(adminCredentials().email, adminCredentials().password, visitor())).cookie;
  await act("requestSignInCode", [form({ email: OWNER })], { at: "/account/sign-in", ip: visitor() });
  owner = (await act("verifySignInCode", [form({ email: OWNER, code: await codeFor(OWNER), next: "/business" }, { human: false })], { at: "/account/sign-in", ip: visitor() })).cookie;
  const u = await db.user.findUniqueOrThrow({ where: { email: OWNER } });
  const base = { category: "special-services", kind: "Cleaning company", city: "Accra", area: "Osu", blurb: "Cleans", about: "Home cleans.", status: "verified", phone: "0240001630" };
  businessId = (await db.business.create({ data: { ...base, name: `QF Clean ${tag}`, slug: `e2e-qf-clean-${tag}`, ownerId: u.id } })).id;
  ownerlessId = (await db.business.create({ data: { ...base, name: `QF Ownerless ${tag}`, slug: `e2e-qf-ownerless-${tag}` } })).id;
  const now = Date.now();
  await lead("quote", {});
  await lead("decline", {});
  await lead("noemail", { email: null });
  await lead("first", { createdAt: new Date(now - 4 * DAY) });
  await lead("second", { createdAt: new Date(now - 11 * DAY), followUp1At: new Date(now - 8 * DAY) });
  await lead("old", { createdAt: new Date(now - 40 * DAY) });
  await lead("ownerless", { createdAt: new Date(now - 4 * DAY), business: ownerlessId });
});

afterAll(async () => {
  await db.conciergeDeal.deleteMany({ where: { businessId: { in: [businessId, ownerlessId] } } });
  await db.enquiry.deleteMany({ where: { businessId: { in: [businessId, ownerlessId] } } });
  await db.business.deleteMany({ where: { id: { in: [businessId, ownerlessId] } } });
  await db.user.deleteMany({ where: { email: OWNER } });
});

describe("quotes", () => {
  it("can't go to a customer without an email address", async () => {
    const r = await asOwner("sendQuote", [form({ enquiryId: ids.noemail, description: "Deep clean", value: "900", days: "14" }, { human: false })]);
    expect(r.result).toMatchObject({ ok: false });
  });

  it("emails the customer a link, and shows on the lead as Quote sent", async () => {
    const r = await asOwner("sendQuote", [form({ enquiryId: ids.quote, description: "Move-in deep clean", details: "3 beds, 2 baths", value: "1,500", days: "14" }, { human: false })]);
    expect(r.result).toEqual({ ok: true });
    const q = await db.quote.findFirstOrThrow({ where: { enquiryId: ids.quote } });
    expect(q).toMatchObject({ status: "sent", pricePesewas: 150_000 });
    const list = await emails((l) => l.some((e) => e.to.includes(mail("quote")) && e.subject.includes("sent you a quote")));
    expect(list.find((e) => e.to.includes(mail("quote")) && e.subject.includes("sent you a quote"))?.text).toContain(`/quote/${q.token}`);
    const leads = await page("/business/leads", owner);
    expect(leads.html).toContain("Quote sent");
    expect(leads.html).not.toContain(mail("quote"));
  });

  it("records the deal when the customer accepts, once", async () => {
    const q = await db.quote.findFirstOrThrow({ where: { enquiryId: ids.quote } });
    expect((await page(`/quote/${q.token}`)).html).toContain("GHS 1,500");
    expect((await act("answerQuote", [q.token, "accept", form({})], { at: `/quote/${q.token}`, ip: visitor() })).result).toEqual({ ok: true, status: "accepted" });
    const deal = await db.conciergeDeal.findFirstOrThrow({ where: { enquiryId: ids.quote }, include: { fees: true } });
    expect(deal).toMatchObject({ kind: "direct", source: "quote", customerStatus: "confirmed", businessStatus: "confirmed", valuePesewas: 150_000, customerRate: 0 });
    expect(deal.fees).toEqual([expect.objectContaining({ party: "business", amountPesewas: 15_000, email: OWNER, status: "due" })]);
    expect((await db.quote.findUniqueOrThrow({ where: { id: q.id } })).dealId).toBe(deal.id);
    expect((await act("answerQuote", [q.token, "accept", form({})], { at: `/quote/${q.token}`, ip: visitor() })).result).toMatchObject({ ok: false });
    expect(await db.conciergeDeal.count({ where: { enquiryId: ids.quote } })).toBe(1);
    await emails((l) => l.some((e) => e.to.includes(OWNER) && e.subject.startsWith("Quote accepted")));
  });

  it("tells the business when a quote is declined, and refuses an expired one", async () => {
    await asOwner("sendQuote", [form({ enquiryId: ids.decline, description: "Weekly clean", value: "400", days: "7" }, { human: false })]);
    const q = await db.quote.findFirstOrThrow({ where: { enquiryId: ids.decline } });
    expect((await act("answerQuote", [q.token, "decline", form({ reason: "Over my budget" })], { at: `/quote/${q.token}`, ip: visitor() })).result).toEqual({ ok: true, status: "declined" });
    const list = await emails((l) => l.some((e) => e.to.includes(OWNER) && e.subject.startsWith("Quote declined")));
    expect(list.find((e) => e.to.includes(OWNER) && e.subject.startsWith("Quote declined"))?.text).toContain("Over my budget");

    await asOwner("sendQuote", [form({ enquiryId: ids.decline, description: "Weekly clean, smaller", value: "300", days: "7" }, { human: false })]);
    const late = await db.quote.findFirstOrThrow({ where: { enquiryId: ids.decline, status: "sent" } });
    await db.quote.update({ where: { id: late.id }, data: { validUntil: new Date(Date.now() - DAY) } });
    expect((await act("answerQuote", [late.token, "accept", form({})], { at: `/quote/${late.token}`, ip: visitor() })).result).toMatchObject({ ok: false });
    expect((await db.quote.findUniqueOrThrow({ where: { id: late.id } })).status).toBe("expired");
  });
});

describe("the daily job", () => {
  it("only runs with the key", async () => {
    expect((await runJobs("wrong-key-0123456789abcdef0123456789abcdef")).status).toBe(401);
    expect((await fetch(`${BASE}/api/cron/daily`, { method: "POST" })).status).toBe(401);
  });

  it("asks at 3 days, again at 10, skips old contacts and deals already done, and never twice", async () => {
    const deal = await db.conciergeDeal.findFirstOrThrow({ where: { enquiryId: ids.quote } });
    await db.conciergeDeal.update({ where: { id: deal.id }, data: { customerStatus: "awaiting", thanksSentAt: new Date(Date.now() - 5 * DAY) } });

    const r = await runJobs();
    expect(r.status).toBe(200);
    expect(r.body!.firstFollowUps).toBeGreaterThanOrEqual(2);
    expect(await sentTo(mail("first"), /^Did you go ahead with/)).toHaveLength(1);
    expect(await sentTo(mail("second"), /^Still deciding\? Did you go ahead/)).toHaveLength(1);
    expect(await sentTo(mail("old"), /go ahead/)).toHaveLength(0);
    expect(await sentTo(mail("quote"), /go ahead/)).toHaveLength(0); // already has a deal
    expect(await sentTo(mail("quote"), /^How did it go with/)).toHaveLength(1);

    await runJobs();
    await new Promise((r) => setTimeout(r, 800));
    expect(await sentTo(mail("first"), /go ahead/)).toHaveLength(1);
    expect(await sentTo(mail("second"), /go ahead/)).toHaveLength(1);
    expect(await sentTo(mail("quote"), /^How did it go with/)).toHaveLength(1);
  });
});

describe("the customer's answer", () => {
  it("records a deal the business must confirm before any fee is due", async () => {
    const e = await db.enquiry.findUniqueOrThrow({ where: { id: ids.first } });
    expect((await page(`/follow-up/${e.followUpToken}`)).html).toContain("Did you go ahead with");
    const bad = await act("answerFollowUp", [e.followUpToken, form({ answer: "yes", description: "Deep clean", value: "nope" })], { at: "/", ip: visitor() });
    expect(bad.result).toMatchObject({ ok: false });
    const r = await act("answerFollowUp", [e.followUpToken, form({ answer: "yes", description: "Deep clean, 2 rooms", value: "800" })], { at: "/", ip: visitor() });
    expect(r.result).toEqual({ ok: true });
    const deal = await db.conciergeDeal.findFirstOrThrow({ where: { enquiryId: ids.first }, include: { fees: true } });
    expect(deal).toMatchObject({ source: "customer", businessStatus: "awaiting", customerStatus: "confirmed", valuePesewas: 80_000 });
    expect(deal.fees).toHaveLength(0);
    await emails((l) => l.some((x) => x.to.includes(OWNER) && x.subject.startsWith("Please confirm a deal")));
    expect((await act("answerFollowUp", [e.followUpToken, form({ answer: "yes", description: "Again", value: "1" })], { at: "/", ip: visitor() })).result).toMatchObject({ ok: false });

    expect((await page("/business/deals", owner)).html).toContain("Yes, confirm it");
    expect((await asOwner("answerReportedDeal", [deal.id, "confirmed"])).result).toEqual({ ok: true });
    const after = await db.conciergeDeal.findUniqueOrThrow({ where: { id: deal.id }, include: { fees: true } });
    expect(after.businessStatus).toBe("confirmed");
    expect(after.fees).toEqual([expect.objectContaining({ party: "business", amountPesewas: 8_000, status: "due" })]);
    expect((await asOwner("answerReportedDeal", [deal.id, "confirmed"])).result).toMatchObject({ ok: false });
  });

  it("lets the business dispute it, with a reason, and the team answer for a business without an account", async () => {
    const e = await db.enquiry.findUniqueOrThrow({ where: { id: ids.second } });
    await act("answerFollowUp", [e.followUpToken, form({ answer: "yes", description: "Office clean", value: "2000" })], { at: "/", ip: visitor() });
    const deal = await db.conciergeDeal.findFirstOrThrow({ where: { enquiryId: ids.second } });
    expect((await asOwner("answerReportedDeal", [deal.id, "disputed", ""])).result).toMatchObject({ ok: false });
    expect((await asOwner("answerReportedDeal", [deal.id, "disputed", "We agreed GHS 1,200"])).result).toEqual({ ok: true });
    expect(await db.conciergeDeal.findUniqueOrThrow({ where: { id: deal.id } })).toMatchObject({ businessStatus: "disputed", businessNote: "We agreed GHS 1,200" });

    const o = await db.enquiry.findUniqueOrThrow({ where: { id: ids.ownerless } });
    await act("answerFollowUp", [o.followUpToken, form({ answer: "yes", description: "Sofa clean", value: "300" })], { at: "/", ip: visitor() });
    const od = await db.conciergeDeal.findFirstOrThrow({ where: { enquiryId: ids.ownerless } });
    expect((await act("answerReportedDealForBusiness", [od.id, "confirmed"], { cookie: admin, at: "/admin/fees", ip: visitor() })).result).toEqual({ ok: true });
    expect(await db.conciergeFee.count({ where: { dealId: od.id, party: "business", status: "due" } })).toBe(1);
  });

  it("takes 'still talking' and 'no' without recording anything", async () => {
    const e = await db.enquiry.findUniqueOrThrow({ where: { id: ids.decline } });
    await db.enquiry.update({ where: { id: e.id }, data: { followUpToken: e.id.replace(/[^a-f0-9]/g, "b").padEnd(32, "c").slice(0, 32) } });
    const t = (await db.enquiry.findUniqueOrThrow({ where: { id: e.id } })).followUpToken!;
    expect((await act("answerFollowUp", [t, form({ answer: "talking" })], { at: "/", ip: visitor() })).result).toEqual({ ok: true });
    expect((await act("answerFollowUp", [t, form({ answer: "no" })], { at: "/", ip: visitor() })).result).toEqual({ ok: true });
    expect(await db.enquiry.findUniqueOrThrow({ where: { id: e.id } })).toMatchObject({ followUpAnswer: "no" });
    expect(await db.conciergeDeal.count({ where: { enquiryId: e.id } })).toBe(0);
  });
});
