// The business dashboard end to end (issue #156): leads without the customer's phone or email, lead states, the
// business recording a direct deal (only the business pays), the monthly listing fee through Paystack, and the team's
// read-only "view as this business".
import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE, act, adminCredentials, db, emails, form, page, signIn, visitor } from "./helpers";
import { PAYSTACK_LISTING_PLAN, PAYSTACK_TEST_KEY } from "./setup";

const tag = Math.random().toString(36).slice(2, 8);
const OWNER = `e2e-dash-owner-${tag}@example.test`;
const OTHER = `e2e-dash-other-${tag}@example.test`;
const CUSTOMER_EMAIL = `e2e-dash-customer-${tag}@example.test`;
const CUSTOMER_PHONE = "0249991560";
const ref = (p: string) => `${p}-${tag.slice(0, 4).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
let owner: string | null = null;
let other: string | null = null;
let admin: string | null = null;
let businessId = "";
let otherBusinessId = "";
let enquiryId = "";
let enquiryRef = "";
let foreignEnquiryId = "";

async function codeFor(email: string) {
  const list = await emails((l) => l.some((e) => e.to.includes(email) && /verification code/.test(e.subject)));
  const mine = list.filter((e) => e.to.includes(email) && /verification code/.test(e.subject));
  return mine[mine.length - 1].subject.match(/^(\d{6}) /)![1];
}
async function session(email: string) {
  await act("requestSignInCode", [form({ email })], { at: "/account/sign-in", ip: visitor() });
  return (await act("verifySignInCode", [form({ email, code: await codeFor(email), next: "/business" }, { human: false })], { at: "/account/sign-in", ip: visitor() })).cookie;
}
const asOwner = (name: string, args: unknown[] = []) => act(name, args, { cookie: owner, at: "/business", ip: visitor() });
async function webhook(event: string, data: Record<string, unknown>) {
  const body = JSON.stringify({ event, data });
  const signature = createHmac("sha512", PAYSTACK_TEST_KEY).update(body).digest("hex");
  const res = await fetch(`${BASE}/api/paystack/webhook`, { method: "POST", headers: { "Content-Type": "application/json", "x-paystack-signature": signature }, body });
  return (await res.json()) as { outcome: string };
}
const business = (name: string, ownerId: string, status: string) =>
  db.business.create({
    data: { name, slug: `e2e-dash-${name.toLowerCase().replace(/\W+/g, "-")}-${tag}`, category: "special-services", kind: "Cleaning company", city: "Accra", area: "Osu", blurb: "Cleans", about: "Home cleans.", status, ownerId, phone: "0240001560" },
  });

beforeAll(async () => {
  admin = (await signIn(adminCredentials().email, adminCredentials().password, visitor())).cookie;
  owner = await session(OWNER);
  other = await session(OTHER);
  const [o, x] = await Promise.all([db.user.findUniqueOrThrow({ where: { email: OWNER } }), db.user.findUniqueOrThrow({ where: { email: OTHER } })]);
  businessId = (await business("Dash Clean", o.id, "verified")).id;
  otherBusinessId = (await business("Dash Other", x.id, "in_review")).id;
  enquiryRef = ref("PLG");
  enquiryId = (await db.enquiry.create({ data: { ref: enquiryRef, businessId, kind: "request", name: "Kofi Mensah", phone: CUSTOMER_PHONE, email: CUSTOMER_EMAIL, message: "Deep clean of a 3-bed before we move in" } })).id;
  foreignEnquiryId = (await db.enquiry.create({ data: { ref: ref("PLG"), businessId: otherBusinessId, name: "Someone Else", phone: "0200000000" } })).id;
});

afterAll(async () => {
  await db.conciergeDeal.deleteMany({ where: { businessId: { in: [businessId, otherBusinessId] } } });
  await db.enquiry.deleteMany({ where: { businessId: { in: [businessId, otherBusinessId] } } });
  await db.business.deleteMany({ where: { id: { in: [businessId, otherBusinessId] } } });
  await db.user.deleteMany({ where: { email: { in: [OWNER, OTHER] } } });
});

describe("the dashboard", () => {
  it("shows the overview and the leads, never the customer's phone or email", async () => {
    const home = await page("/business", owner);
    expect(home.html).toContain("Sales from The Plug, by month");
    expect(home.html).toContain("Needs your attention");
    const leads = await page("/business/leads", owner);
    expect(leads.html).toContain("Kofi Mensah");
    expect(leads.html).toContain(enquiryRef);
    expect(leads.html).not.toContain(CUSTOMER_PHONE);
    expect(leads.html).not.toContain(CUSTOMER_EMAIL);
    expect(leads.html).not.toContain("Someone Else");
    for (const p of ["/business/deals", "/business/fees", "/business/reviews"]) expect((await page(p, owner)).status).toBe(200);
  });

  it("lets the business mark a lead replied, but only its own", async () => {
    expect((await asOwner("setLeadState", [enquiryId, "replied"])).result).toEqual({ ok: true });
    expect((await db.enquiry.findUniqueOrThrow({ where: { id: enquiryId } })).businessState).toBe("replied");
    expect((await asOwner("setLeadState", [foreignEnquiryId, "closed"])).result).toMatchObject({ ok: false });
    expect((await asOwner("setLeadState", [enquiryId, "deal"])).result).toMatchObject({ ok: false });
  });

  it("records a direct deal: only the business pays, the customer is asked to confirm", async () => {
    expect((await asOwner("recordOwnDeal", [form({ enquiryId: foreignEnquiryId, description: "Not mine", value: "500" }, { human: false })])).result).toMatchObject({ ok: false });
    expect((await asOwner("recordOwnDeal", [form({ enquiryId, description: "Move-in deep clean", value: "abc" }, { human: false })])).result).toMatchObject({ ok: false });
    const r = await asOwner("recordOwnDeal", [form({ enquiryId, description: "Move-in deep clean", value: "1,200" }, { human: false })]);
    expect(r.result).toMatchObject({ ok: true, thanked: true });
    const deal = await db.conciergeDeal.findFirstOrThrow({ where: { enquiryId }, include: { fees: true } });
    expect(deal).toMatchObject({ kind: "direct", recordedByBusiness: true, recordedById: null, valuePesewas: 120_000, customerRate: 0 });
    expect(deal.fees).toHaveLength(1);
    expect(deal.fees[0]).toMatchObject({ party: "business", amountPesewas: 12_000, email: OWNER, status: "due" });
    const list = await emails((l) => l.some((e) => e.to.includes(CUSTOMER_EMAIL) && e.subject.startsWith("Thank you")) && l.some((e) => e.to.includes(OWNER) && e.subject.startsWith("Introduction fee")));
    expect(list.some((e) => e.to.includes(CUSTOMER_EMAIL) && e.subject.includes("Move-in deep clean"))).toBe(true);
    expect((await page("/business/leads", owner)).html).toContain("Deal done");
    expect((await page("/business/fees", owner)).html).toContain(deal.fees[0].ref);
  });

  it("won't let someone without the business record a deal", async () => {
    expect((await act("recordOwnDeal", [form({ enquiryId, description: "Hijack", value: "1" }, { human: false })], { cookie: other, at: "/business", ip: visitor() })).result).toMatchObject({ ok: false });
    expect(await db.conciergeDeal.count({ where: { enquiryId } })).toBe(1);
  });
});

describe("the monthly listing fee", () => {
  it("isn't charged before Verified", async () => {
    expect((await act("startListingFee", [], { cookie: other, at: "/business", ip: visitor() })).result).toMatchObject({ ok: false });
  });

  it("is priced by the Paystack plan, and confirmed on the way back from checkout", async () => {
    expect((await page("/business/fees", owner)).html).toContain("GHS 100");
    const r = await asOwner("startListingFee");
    expect(r.result).toMatchObject({ ok: true });
    const reference = String((r.result as { url: string }).url).split("/").pop()!;
    expect((await db.listingSubscription.findUniqueOrThrow({ where: { businessId } })).status).toBe("pending");
    expect((await page(`/business/fees?reference=${reference}`, owner)).html).toContain("your listing fee is set up");
    expect((await db.listingSubscription.findUniqueOrThrow({ where: { businessId } })).status).toBe("active");
    expect((await asOwner("startListingFee")).result).toMatchObject({ ok: false });
  });

  it("takes Paystack's events for the listing plan, separately from the membership", async () => {
    const code = `SUB_listing_${tag}`;
    const r = await webhook("subscription.create", { customer: { email: OWNER, customer_code: "CUS_e2e" }, plan: { plan_code: PAYSTACK_LISTING_PLAN }, subscription_code: code, email_token: "tok", next_payment_date: "2027-01-05T00:00:00.000Z" });
    expect(r.outcome).toBe("listing active");
    expect(await db.listingSubscription.findUniqueOrThrow({ where: { businessId } })).toMatchObject({ subscriptionCode: code, status: "active" });
    expect(await db.membership.findFirst({ where: { user: { email: OWNER } } })).toBeNull();
    // A later event that names only the subscription still finds the business.
    expect((await webhook("invoice.payment_failed", { subscription: { subscription_code: code } })).outcome).toBe("listing past_due");
    expect((await asOwner("cancelListingFee")).result).toEqual({ ok: true });
    expect((await db.listingSubscription.findUniqueOrThrow({ where: { businessId } })).status).toBe("cancelled");
  });
});

describe("the team's view as the business", () => {
  it("opens the same dashboard read-only, and only for a signed-in team member", async () => {
    const r = await act("viewAsBusiness", [businessId], { cookie: admin, at: `/admin/businesses/${businessId}`, ip: visitor() });
    expect(r.redirect).toBe("/business");
    const viewing = await page("/business/leads", `${admin}; plug_view_as=${businessId}`);
    expect(viewing.html).toContain("as The Plug team");
    expect(viewing.html).toContain("Kofi Mensah");
    expect(viewing.html).not.toContain(CUSTOMER_PHONE);
    expect(viewing.html).not.toContain("Mark replied");
    expect((await page("/business", `plug_view_as=${businessId}`)).status).toBe(307);
    expect(await db.auditLog.count({ where: { action: "business.view_as", targetId: businessId } })).toBeGreaterThan(0);
  });
});
