// Price lists, category details and practical info (issue #175): saved by the business or the team, shown on the
// listing (prices with "Most asked for", key facts, opening hours, payment) and as "From GH₵ X" on cards.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { act, adminCredentials, db, emails, form, page, signIn, visitor } from "./helpers";

const tag = Math.random().toString(36).slice(2, 8);
const OWNER = `e2e-pd-owner-${tag}@example.test`;
const SLUG = `e2e-pd-${tag}`;
let owner: string | null = null;
let admin: string | null = null;
let businessId = "";

async function codeFor(email: string) {
  const list = await emails((l) => l.some((e) => e.to.includes(email) && /verification code/.test(e.subject)));
  const mine = list.filter((e) => e.to.includes(email) && /verification code/.test(e.subject));
  return mine[mine.length - 1].subject.match(/^(\d{6}) /)![1];
}
const asOwner = (name: string, args: unknown[]) => act(name, args, { cookie: owner, at: "/business/prices", ip: visitor() });
const item = (o: Record<string, unknown>) => ({ group: "Home cleaning", name: "Standard clean", note: "", duration: "", unit: "fixed", price: "300", popular: false, ...o });

beforeAll(async () => {
  admin = (await signIn(adminCredentials().email, adminCredentials().password, visitor())).cookie;
  await act("requestSignInCode", [form({ email: OWNER })], { at: "/account/sign-in", ip: visitor() });
  owner = (await act("verifySignInCode", [form({ email: OWNER, code: await codeFor(OWNER), next: "/business" }, { human: false })], { at: "/account/sign-in", ip: visitor() })).cookie;
  const u = await db.user.findUniqueOrThrow({ where: { email: OWNER } });
  businessId = (
    await db.business.create({
      data: { name: `PD Clean ${tag}`, slug: SLUG, category: "special-services", kind: "Cleaning company", city: "Accra", area: "East Legon", blurb: "Home cleans", about: "Home and office cleans.", status: "verified", phone: "0240001750", ownerId: u.id },
    })
  ).id;
});

afterAll(async () => {
  await db.business.deleteMany({ where: { id: businessId } });
  await db.user.deleteMany({ where: { email: OWNER } });
});

describe("the price list", () => {
  it("refuses a priced item without a price", async () => {
    expect((await asOwner("saveMyPriceList", [[item({ price: "" })]])).result).toMatchObject({ ok: false });
  });

  it("saves sections in order, one 'most asked for' each, and works out the From price", async () => {
    const r = await asOwner("saveMyPriceList", [
      [
        item({ name: "Standard clean, 1 or 2 bedrooms", price: "300", duration: "3 hrs", popular: true }),
        item({ name: "Standard clean, 3 or 4 bedrooms", price: "480", popular: true }),
        item({ name: "Weekly visits", unit: "month", price: "1,050" }),
        item({ group: "Deep cleaning", name: "Large homes and compounds", unit: "quote", price: "" }),
      ],
    ]);
    expect(r.result).toEqual({ ok: true });
    const items = await db.priceItem.findMany({ where: { businessId }, orderBy: { position: "asc" } });
    expect(items.map((i) => [i.name, i.pricePesewas, i.popular])).toEqual([
      ["Standard clean, 1 or 2 bedrooms", 30_000, true],
      ["Standard clean, 3 or 4 bedrooms", 48_000, false],
      ["Weekly visits", 105_000, false],
      ["Large homes and compounds", null, false],
    ]);
    expect(await db.business.findUniqueOrThrow({ where: { id: businessId } })).toMatchObject({ fromPesewas: 30_000, fromUnit: "from" });
    const html = (await page(`/listing/${SLUG}`)).html;
    expect(html).toContain("Most asked for");
    expect(html).toContain("From GH₵ 300");
    expect(html).toContain("Deep cleaning");
  });
});

describe("details and practical info", () => {
  it("keeps only valid answers to the category's questions", async () => {
    const r = await asOwner("saveMyDetails", [{ team: "2 to 6 cleaners", notice: "1 day", supplies: true, insured: false, notice2: "x", checked: "yes" }]);
    expect(r.result).toEqual({ ok: true });
    expect(JSON.parse((await db.business.findUniqueOrThrow({ where: { id: businessId } })).details)).toEqual({ team: "2 to 6 cleaners", notice: "1 day", supplies: true, insured: false });
    const html = (await page(`/listing/${SLUG}`)).html;
    expect(html).toContain("2 to 6 cleaners");
    expect(html).toContain("Supplies included");
    expect(html).not.toContain("Insured for damage");
  });

  it("refuses closing before opening, then shows hours and payment", async () => {
    const bad = await asOwner("saveMyPractical", [{ hours: { mon: { open: "18:00", close: "08:00" } }, payments: [], areas: "", sinceYear: "" }]);
    expect(bad.result).toMatchObject({ ok: false });
    const hours = { mon: { open: "07:00", close: "19:00" }, tue: { open: "07:00", close: "19:00" }, wed: { open: "07:00", close: "19:00" }, thu: { open: "07:00", close: "19:00" }, fri: { open: "07:00", close: "19:00" }, sat: { open: "08:00", close: "14:00" }, sun: null };
    const ok = await asOwner("saveMyPractical", [{ hours, payments: ["momo", "cash", "bitcoin"], areas: "East Legon, Airport", sinceYear: "2019" }]);
    expect(ok.result).toEqual({ ok: true });
    expect(await db.business.findUniqueOrThrow({ where: { id: businessId } })).toMatchObject({ payments: "momo,cash", areasServed: "East Legon, Airport", sinceYear: 2019 });
    const html = (await page(`/listing/${SLUG}`)).html;
    expect(html).toContain("Opening hours");
    expect(html).toContain("Mon to Fri");
    expect(html).toContain("Mobile money, Cash");
  });
});

describe("who can edit", () => {
  it("lets the team edit from the admin, and nobody else", async () => {
    const r = await act("adminSavePriceList", [businessId, [item({ name: "Office clean", price: "650" })]], { cookie: admin, at: `/admin/businesses/${businessId}`, ip: visitor() });
    expect(r.result).toEqual({ ok: true });
    expect(await db.priceItem.count({ where: { businessId } })).toBe(1);
    expect((await act("saveMyPriceList", [[item({})]], { ip: visitor(), at: "/business/prices" })).result).toMatchObject({ ok: false });
    expect((await page("/business/prices", owner)).status).toBe(200);
    expect((await page(`/admin/businesses/${businessId}`, admin)).html).toContain("Prices, items &amp; details");
  });
});
