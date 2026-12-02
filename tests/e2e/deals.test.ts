// Deals end to end (issue #144): a direct deal (only the business pays), the customer's thank-you email with the
// summary, confirming and reviewing from /deal/<token>, reporting an issue that only the team sees, and the admin.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { act, adminCredentials, clearEmails, db, emails, form, page, signIn, visitor } from "./helpers";

const tag = Math.random().toString(36).slice(2, 8);
const CUSTOMER = `e2e-deal-customer-${tag}@example.test`;
const BUSINESS = `e2e-deal-business-${tag}@example.test`;
const REF = `PLG-D${tag.slice(0, 3).toUpperCase()}-E2E${tag.slice(3, 4).toUpperCase()}`;
let owner: string | null = null;
let businessId = "";
let enquiryId = "";
let token = "";
let dealId = "";

const directDeal = (over: Record<string, string> = {}) =>
  form({ enquiryId, businessId, description: "Kitchen cabinets, fitted", value: "8,000", chargeCustomer: "on", chargeBusiness: "on", businessEmail: BUSINESS, send: "on", ...over }, { human: false });

beforeAll(async () => {
  await clearEmails();
  const { email, password } = adminCredentials();
  owner = (await signIn(email, password, visitor())).cookie;
  businessId = (
    await db.business.create({
      data: { slug: `e2e-deal-business-${tag}`, name: "E2E Deal Carpentry", category: "special-services", kind: "Carpenter", city: "Accra", area: "Osu", blurb: "x", about: "x", status: "verified", images: "[]" },
    })
  ).id;
  enquiryId = (await db.enquiry.create({ data: { ref: REF, businessId, kind: "request", name: "Esi Deal", email: CUSTOMER, phone: "0240000144", message: "New kitchen cabinets" } })).id;
});

afterAll(async () => {
  await db.review.deleteMany({ where: { ref: REF } });
  await db.conciergeDeal.deleteMany({ where: { enquiryId } });
  await db.enquiry.deleteMany({ where: { id: enquiryId } });
  await db.business.deleteMany({ where: { id: businessId } });
});

describe("a direct deal", () => {
  it("charges only the business, even if the customer side is ticked", async () => {
    const r = await act("recordDeal", [directDeal()], { at: "/admin/fees/new", cookie: owner, ip: visitor() });
    expect(r.result).toMatchObject({ ok: true, thanked: true });
    const fees = (r.result?.fees ?? []) as { party: string; amount: string }[];
    expect(fees.map((f) => [f.party, f.amount])).toEqual([["business", "GHS 800"]]);
    const deal = await db.conciergeDeal.findFirstOrThrow({ where: { enquiryId } });
    expect(deal).toMatchObject({ kind: "direct", customerRate: 0, customerEmail: CUSTOMER, customerName: "Esi Deal", customerStatus: "awaiting" });
    dealId = deal.id;
    token = deal.customerToken!;
    expect(token).toMatch(/^[0-9a-f]{32}$/);
  });

  it("emails the customer a thank-you with the summary, and the business its fee", async () => {
    const list = await emails((l) => l.some((e) => e.to.includes(CUSTOMER)) && l.some((e) => e.to.includes(BUSINESS)));
    const toCustomer = list.find((e) => e.to.includes(CUSTOMER));
    expect(toCustomer?.subject).toBe(`Thank you for using The Plug Africa: Kitchen cabinets, fitted (${REF})`);
    expect(toCustomer?.text).toContain("Agreed price: GHS 8,000 (paid directly to E2E Deal Carpentry)");
    expect(toCustomer?.text).toContain("The Plug's fee to you: None");
    expect(toCustomer?.text).toContain(`/deal/${token}`);
    expect(toCustomer?.text).toContain(`/deal/${token}?issue=1`);
    const toBusiness = list.find((e) => e.to.includes(BUSINESS));
    expect(toBusiness?.subject).toMatch(/^Introduction fee from The Plug/);
    expect(toBusiness?.text).toContain(REF);
  });

  it("shows the summary on the deal page, without an account", async () => {
    const r = await page(`/deal/${token}`);
    expect(r.status).toBe(200);
    const html = r.html.replace(/<!-- -->/g, "");
    expect(html).toContain("Thank you for working with The Plug Africa");
    expect(html).toContain("Kitchen cabinets, fitted");
    expect(html).toContain("Is this right?");
    expect((await page(`/deal/${"0".repeat(32)}`)).status).toBe(404);
    expect((await page("/deal/not-a-token")).status).toBe(404);
  });

  it("lets the customer confirm, then review once (held for approval)", async () => {
    const c = await act("confirmDeal", [token, form({})], { at: `/deal/${token}`, ip: visitor() });
    expect(c.result).toEqual({ ok: true });
    expect((await db.conciergeDeal.findUniqueOrThrow({ where: { id: dealId } })).customerStatus).toBe("confirmed");
    const review = form({ name: "Esi D.", rating: "5", body: "Cabinets fitted on time and exactly as agreed." });
    expect((await act("submitDealReview", [token, review], { at: `/deal/${token}`, ip: visitor() })).result).toMatchObject({ ok: true, ref: REF });
    expect(await db.review.findUniqueOrThrow({ where: { ref: REF } })).toMatchObject({ businessId, status: "pending", rating: 5 });
    const again = await act("submitDealReview", [token, review], { at: `/deal/${token}`, ip: visitor() });
    expect(again.result).toMatchObject({ ok: false });
  });

  it("refuses an enquiry with a deal being deleted", async () => {
    const r = await act("deleteInboxItem", ["enquiry", enquiryId], { at: "/admin/enquiries", cookie: owner, ip: visitor() });
    expect(r.result).toMatchObject({ ok: false });
    expect(await db.enquiry.count({ where: { id: enquiryId } })).toBe(1);
  });
});

describe("reporting an issue", () => {
  let second = "";
  let secondId = "";

  it("goes to the team only, and marks the deal as disputed", async () => {
    await clearEmails();
    const r = await act("recordDeal", [directDeal({ description: "Wardrobe, fitted", value: "3000", send: "" })], { at: "/admin/fees/new", cookie: owner, ip: visitor() });
    expect(r.result).toMatchObject({ ok: true, thanked: false });
    const deal = await db.conciergeDeal.findFirstOrThrow({ where: { enquiryId, description: "Wardrobe, fitted" } });
    second = deal.customerToken!;
    secondId = deal.id;
    expect((await page(`/deal/${second}?issue=1`)).html).toContain("Report an issue");

    const bad = await act("reportDealIssue", [second, form({ category: "nonsense", details: "x" })], { at: `/deal/${second}`, ip: visitor() });
    expect(bad.result).toMatchObject({ ok: false });
    const ok = await act("reportDealIssue", [second, form({ category: "price", details: "We agreed GHS 2,500 but I was charged GHS 3,000." })], { at: `/deal/${second}`, ip: visitor() });
    expect(ok.result).toMatchObject({ ok: true, ref: expect.stringMatching(/^ISS-/) });
    expect((await db.conciergeDeal.findUniqueOrThrow({ where: { id: secondId } })).customerStatus).toBe("disputed");

    const list = await emails((l) => l.some((e) => e.subject.startsWith("Issue reported")));
    const alert = list.find((e) => e.subject.startsWith("Issue reported"));
    expect(alert?.to).toContain("team@example.test");
    expect(alert?.text).toContain("We agreed GHS 2,500");
    expect(list.some((e) => e.to.includes(BUSINESS) && e.subject.startsWith("Issue"))).toBe(false);
  });

  it("is listed in Admin › Issues, and can be resolved", async () => {
    const r = await page("/admin/issues", owner);
    expect(r.status).toBe(200);
    expect(r.html).toContain("We agreed GHS 2,500");
    const issue = await db.dealIssue.findFirstOrThrow({ where: { dealId: secondId } });
    expect((await act("updateIssue", [issue.id, { status: "resolved", notes: "Refunded the difference." }], { at: "/admin/issues", cookie: owner, ip: visitor() })).result).toEqual({ ok: true });
    expect(await db.dealIssue.findUniqueOrThrow({ where: { id: issue.id } })).toMatchObject({ status: "resolved", notes: "Refunded the difference." });
    expect((await act("updateIssue", [issue.id, { status: "nonsense" }], { at: "/admin/issues", cookie: owner, ip: visitor() })).result).toMatchObject({ ok: false });
    expect((await act("updateIssue", [issue.id, { status: "new" }], { at: "/admin/issues", ip: visitor() })).result).toBeNull();
  });

  it("shows on Deals & fees with how it was arranged and the customer's answer", async () => {
    const html = (await page("/admin/fees", owner)).html;
    expect(html).toContain("Wardrobe, fitted");
    expect(html).toContain("Issue reported");
    expect(html).toContain("Confirmed by the customer");
  });
});
