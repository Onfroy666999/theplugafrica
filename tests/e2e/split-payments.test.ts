// Pay through The Plug end to end (issue #167): off until the team allows it for a business; the business gives a
// payout account (kept as a label only) and accepts the payment terms; the customer pays the agreed price on their
// deal page; Paystack is asked to settle to the business's subaccount and keep The Plug's fee; the fee is marked paid.
import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE, act, adminCredentials, db, emails, form, page, signIn, visitor } from "./helpers";
import { PAYSTACK_PORT, PAYSTACK_TEST_KEY } from "./setup";

const tag = Math.random().toString(36).slice(2, 8);
const OWNER = `e2e-split-owner-${tag}@example.test`;
const CUSTOMER = `e2e-split-customer-${tag}@example.test`;
const ACCOUNT = "0241234567";
let owner: string | null = null;
let admin: string | null = null;
let businessId = "";
let dealToken = "";
let dealId = "";

async function codeFor(email: string) {
  const list = await emails((l) => l.some((e) => e.to.includes(email) && /verification code/.test(e.subject)));
  const mine = list.filter((e) => e.to.includes(email) && /verification code/.test(e.subject));
  return mine[mine.length - 1].subject.match(/^(\d{6}) /)![1];
}
const asOwner = (name: string, args: unknown[] = []) => act(name, args, { cookie: owner, at: "/business", ip: visitor() });
const payout = (over: Record<string, string> = {}) => form({ bank: "MTN", account: ACCOUNT, agree: "on", ...over }, { human: false });
const paystackCalls = async () => (await (await fetch(`http://localhost:${PAYSTACK_PORT}/__paystack`)).json()) as { method: string; path: string; body: Record<string, unknown> }[];

beforeAll(async () => {
  admin = (await signIn(adminCredentials().email, adminCredentials().password, visitor())).cookie;
  await act("requestSignInCode", [form({ email: OWNER })], { at: "/account/sign-in", ip: visitor() });
  owner = (await act("verifySignInCode", [form({ email: OWNER, code: await codeFor(OWNER), next: "/business" }, { human: false })], { at: "/account/sign-in", ip: visitor() })).cookie;
  const u = await db.user.findUniqueOrThrow({ where: { email: OWNER } });
  businessId = (
    await db.business.create({
      data: { name: `Split Clean ${tag}`, slug: `e2e-split-${tag}`, category: "special-services", kind: "Cleaning company", city: "Accra", area: "Osu", blurb: "Cleans", about: "Home cleans.", status: "verified", phone: "0240001670", ownerId: u.id },
    })
  ).id;
  const e = await db.enquiry.create({ data: { ref: `PLG-${tag.slice(0, 4).toUpperCase()}-SPLT`, businessId, name: "Ama Split", email: CUSTOMER, phone: "0200001670" } });
  await asOwner("recordOwnDeal", [form({ enquiryId: e.id, description: "Deep clean", value: "1,000" }, { human: false })]);
  const deal = await db.conciergeDeal.findFirstOrThrow({ where: { enquiryId: e.id } });
  dealToken = deal.customerToken!;
  dealId = deal.id;
});

afterAll(async () => {
  await db.conciergeDeal.deleteMany({ where: { businessId } });
  await db.enquiry.deleteMany({ where: { businessId } });
  await db.business.deleteMany({ where: { id: businessId } });
  await db.user.deleteMany({ where: { email: OWNER } });
});

describe("payments through The Plug", () => {
  it("are off until the team allows them for the business", async () => {
    expect((await page(`/deal/${dealToken}`)).html).not.toContain("Pay GHS 1,000");
    expect((await asOwner("savePayoutAccount", [payout()])).result).toMatchObject({ ok: false });
    expect((await page("/business/fees", owner)).html).not.toContain("Get paid through The Plug");
    expect((await act("setSplitPayments", [businessId, true], { cookie: admin, at: `/admin/businesses/${businessId}`, ip: visitor() })).result).toEqual({ ok: true });
    expect((await page("/business/fees", owner)).html).toContain("Get paid through The Plug");
  });

  it("need the terms and a valid account, and keep only a label of it", async () => {
    expect((await asOwner("savePayoutAccount", [payout({ agree: "" })])).result).toMatchObject({ ok: false });
    expect((await asOwner("savePayoutAccount", [payout({ bank: "NOPE" })])).result).toMatchObject({ ok: false });
    expect((await asOwner("savePayoutAccount", [payout({ account: "0000000000" })])).result).toMatchObject({ ok: false });
    expect((await asOwner("savePayoutAccount", [payout()])).result).toEqual({ ok: true });
    const b = await db.business.findUniqueOrThrow({ where: { id: businessId } });
    expect(b.payoutSubaccount).toMatch(/^ACCT_e2e_/);
    expect(b.payoutLabel).toBe("MTN Mobile Money ••• 4567");
    expect(b.payoutTermsVersion).toBeTruthy();
    expect(JSON.stringify(b)).not.toContain(ACCOUNT);
  });

  it("let the customer pay the agreed price, split between the business and The Plug", async () => {
    expect((await page(`/deal/${dealToken}`)).html).toContain("Pay GHS 1,000");
    const r = await act("payDeal", [dealToken, form({})], { at: `/deal/${dealToken}`, ip: visitor() });
    expect(r.result).toMatchObject({ ok: true });
    const init = (await paystackCalls()).filter((c) => c.path === "/transaction/initialize" && (c.body.metadata as Record<string, string>)?.dealId === dealId).pop()!;
    const b = await db.business.findUniqueOrThrow({ where: { id: businessId } });
    expect(init.body).toMatchObject({ amount: 100_000, currency: "GHS", email: CUSTOMER, subaccount: b.payoutSubaccount, transaction_charge: 10_000, bearer: "subaccount" });

    const reference = String(init.body.reference);
    expect((await page(`/deal/${dealToken}?reference=${reference}`)).html).toContain("Paid through The Plug");
    const deal = await db.conciergeDeal.findUniqueOrThrow({ where: { id: dealId }, include: { fees: true } });
    expect(deal.paidViaPlugAt).not.toBeNull();
    expect(deal.paystackRef).toBe(reference);
    expect(deal.fees).toEqual([expect.objectContaining({ party: "business", status: "paid", paidVia: "split" })]);
    expect((await act("payDeal", [dealToken, form({})], { at: `/deal/${dealToken}`, ip: visitor() })).result).toMatchObject({ ok: false });

    // Paystack's webhook for the same payment changes nothing.
    const body = JSON.stringify({ event: "charge.success", data: { status: "success", reference, amount: 100_000, currency: "GHS", metadata: { purpose: "deal_payment", dealId } } });
    const res = await fetch(`${BASE}/api/paystack/webhook`, { method: "POST", headers: { "Content-Type": "application/json", "x-paystack-signature": createHmac("sha512", PAYSTACK_TEST_KEY).update(body).digest("hex") }, body });
    expect(((await res.json()) as { outcome: string }).outcome).toBe("deal already");
  });
});
