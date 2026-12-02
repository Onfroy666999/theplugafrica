// Business onboarding end to end (issue #154): the waitlist email, the start link, documents by email (never stored),
// signing the agreement, the summary email, the owner's own listing, In review, and the "You're Verified" email.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { act, adminCredentials, db, emails, form, page, signIn, visitor } from "./helpers";

const tag = Math.random().toString(36).slice(2, 8);
const OWNER = `e2e-owner-${tag}@example.test`;
const STRANGER = `e2e-stranger-${tag}@example.test`;
const BUSINESS = `E2E Kente Cleaning ${tag}`;
let token = "";
let owner: string | null = null;
let stranger: string | null = null;
let admin: string | null = null;
let businessId = "";
let serviceId = "";

async function codeFor(email: string) {
  const list = await emails((l) => l.some((e) => e.to.includes(email) && /verification code/.test(e.subject)));
  const mine = list.filter((e) => e.to.includes(email) && /verification code/.test(e.subject));
  return mine[mine.length - 1].subject.match(/^(\d{6}) /)![1];
}
async function visitorSession(email: string) {
  await act("requestSignInCode", [form({ email })], { at: "/account/sign-in", ip: visitor() });
  const r = await act("verifySignInCode", [form({ email, code: await codeFor(email), next: "/business" }, { human: false })], { at: "/account/sign-in", ip: visitor() });
  return r.cookie;
}
const asOwner = (name: string, args: unknown[] = []) => act(name, args, { cookie: owner, at: "/business", ip: visitor() });

beforeAll(async () => {
  admin = (await signIn(adminCredentials().email, adminCredentials().password, visitor())).cookie;
  serviceId = (await db.service.findUniqueOrThrow({ where: { category_slug: { category: "special-services", slug: "cleaning" } } })).id;
});

afterAll(async () => {
  const b = await db.business.findFirst({ where: { name: BUSINESS } });
  if (b) await db.business.delete({ where: { id: b.id } });
  await db.waitlistEntry.deleteMany({ where: { email: OWNER } });
  await db.user.deleteMany({ where: { email: { in: [OWNER, STRANGER] } } });
});

describe("joining the waitlist", () => {
  it("needs an email now, because it's how the owner signs in", async () => {
    const r = await act("joinWaitlist", [form({ business: BUSINESS, category: "special-services", city: "Accra", name: "Esi Kumah", phone: "0240000154" })], { ip: visitor() });
    expect(r.result).toMatchObject({ ok: false });
  });

  it("emails the steps, where to send the documents, and the start link", async () => {
    const r = await act("joinWaitlist", [form({ business: BUSINESS, category: "special-services", city: "Accra", name: "Esi Kumah", phone: "0240000154", email: OWNER })], { ip: visitor() });
    expect(r.result).toMatchObject({ ok: true });
    const entry = await db.waitlistEntry.findFirstOrThrow({ where: { email: OWNER } });
    token = entry.onboardToken!;
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    const list = await emails((l) => l.some((e) => e.to.includes(OWNER) && e.subject.startsWith("Get ")));
    const mail = list.find((e) => e.to.includes(OWNER) && e.subject.startsWith("Get "));
    expect(mail?.text).toContain("hello@theplugafrica.org");
    expect(mail?.text).toContain(entry.ref);
    expect(mail?.text).toContain(`/business/start/${token}`);
    expect(mail?.text).toContain("/business/agreement");
  });
});

describe("getting listed", () => {
  it("asks to sign in on the start link, and refuses a different email", async () => {
    expect((await page(`/business/start/${token}`)).html).toContain("Sign in to start");
    expect((await page(`/business/start/${"0".repeat(32)}`)).status).toBe(404);
    stranger = await visitorSession(STRANGER);
    const r = await act("startOnboarding", [token], { cookie: stranger, at: `/business/start/${token}`, ip: visitor() });
    expect(r.result).toMatchObject({ ok: false });
    expect(await db.business.count({ where: { name: BUSINESS } })).toBe(0);
  });

  it("creates the business as a draft, owned by the applicant, with the team's checks", async () => {
    owner = await visitorSession(OWNER);
    expect((await asOwner("startOnboarding", [token])).result).toEqual({ ok: true });
    const b = await db.business.findFirstOrThrow({ where: { name: BUSINESS }, include: { credentials: true, owner: true } });
    businessId = b.id;
    expect(b).toMatchObject({ status: "draft", category: "special-services" });
    expect(b.owner?.email).toBe(OWNER);
    expect(b.credentials).toHaveLength(5);
    expect((await page("/business", owner)).html).toContain("Getting listed");
    expect((await page("/business", stranger)).status).toBe(307);
    expect((await asOwner("startOnboarding", [token])).result).toEqual({ ok: true }); // opening it again is harmless
  });

  it("won't submit the listing before the documents and the agreement", async () => {
    const r = await asOwner("saveOwnerListing", [listing({ submit: "1" })]);
    expect(r.result).toMatchObject({ ok: false });
    expect((await db.business.findUniqueOrThrow({ where: { id: businessId } })).status).toBe("draft");
  });

  it("records that the documents were emailed, and signs the agreement with a full record", async () => {
    expect((await asOwner("markDocumentsSent")).result).toEqual({ ok: true });
    expect((await asOwner("signAgreement", [form({ name: "Esi Kumah" }, { human: false })])).result).toMatchObject({ ok: false });
    expect((await asOwner("signAgreement", [form({ name: "Esi Kumah", agree: "on" }, { human: false })])).result).toEqual({ ok: true });
    const b = await db.business.findUniqueOrThrow({ where: { id: businessId } });
    expect(b.documentsSentAt).not.toBeNull();
    expect(b).toMatchObject({ agreementSignedName: "Esi Kumah" });
    expect(b.agreementHash).toMatch(/^[0-9a-f]{64}$/);
    expect(b.agreementVersion).toBeTruthy();
    const list = await emails((l) => l.some((e) => e.to.includes(OWNER) && e.subject.startsWith("Next step")));
    expect(list.find((e) => e.to.includes(OWNER) && e.subject.startsWith("Next step"))?.text).toContain("/business/listing");
  });

  it("doesn't let someone else touch the business", async () => {
    expect((await act("markDocumentsSent", [], { cookie: stranger, at: "/business", ip: visitor() })).result).toMatchObject({ ok: false });
    expect((await act("saveOwnerListing", [listing({ name: "Hijacked" })], { cookie: stranger, at: "/business", ip: visitor() })).result).toMatchObject({ ok: false });
    expect((await db.business.findUniqueOrThrow({ where: { id: businessId } })).name).toBe(BUSINESS);
  });

  it("needs a photo, then puts the listing on the site as In review", async () => {
    expect((await asOwner("saveOwnerListing", [listing({ submit: "1", images: "[]" })])).result).toMatchObject({ ok: false });
    expect((await asOwner("saveOwnerListing", [listing({ submit: "1" })])).result).toEqual({ ok: true });
    const b = await db.business.findUniqueOrThrow({ where: { id: businessId } });
    expect(b.status).toBe("in_review");
    expect(b.submittedAt).not.toBeNull();
    expect((await page(`/listing/${b.slug}`)).status).toBe(200);
    expect((await page(`/admin/businesses/${businessId}`, admin)).html).toContain("Owner and onboarding");
  });

  it("emails the owner once when the team verifies it", async () => {
    await db.credential.updateMany({ where: { businessId }, data: { state: "verified" } });
    expect((await act("setBusinessStatus", [businessId, "verified"], { cookie: admin, at: "/admin/businesses", ip: visitor() })).result).toMatchObject({ ok: true });
    const list = await emails((l) => l.some((e) => e.to.includes(OWNER) && e.subject.includes("is now Verified")));
    expect(list.filter((e) => e.to.includes(OWNER) && e.subject.includes("is now Verified"))).toHaveLength(1);
    await act("setBusinessStatus", [businessId, "in_review"], { cookie: admin, at: "/admin/businesses", ip: visitor() });
    await act("setBusinessStatus", [businessId, "verified"], { cookie: admin, at: "/admin/businesses", ip: visitor() });
    await new Promise((r) => setTimeout(r, 1500));
    const again = await emails();
    expect(again.filter((e) => e.to.includes(OWNER) && e.subject.includes("is now Verified"))).toHaveLength(1);
    expect((await page("/business", owner)).html).toContain("Sales from The Plug, by month"); // the dashboard (#156)
  });
});

function listing(over: Record<string, string> = {}) {
  return form(
    {
      name: BUSINESS, kind: "Cleaning company", city: "Accra", area: "East Legon", blurb: "Deep cleans for homes and offices",
      about: "Home and office deep cleans, move-in cleans and regular weekly visits by a trained team.", phone: "0240000154",
      images: JSON.stringify(["/images/homecare-cleaning.jpg"]), services: JSON.stringify([serviceId]), ...over,
    },
    { human: false },
  );
}
