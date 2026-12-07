// Items for sale (issue #183): a car dealer adds cars, marks them arriving or sold; the listing shows them with quick
// filters, each car has its own page, and only the business and the team can change them.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { act, adminCredentials, db, emails, form, page, signIn, visitor } from "./helpers";

const tag = Math.random().toString(36).slice(2, 8);
const OWNER = `e2e-sale-owner-${tag}@example.test`;
const SLUG = `e2e-sale-${tag}`;
let owner: string | null = null;
let admin: string | null = null;
let businessId = "";
let shopId = "";
const SHOP = `e2e-sale-shop-${tag}`;

async function codeFor(email: string) {
  const list = await emails((l) => l.some((e) => e.to.includes(email) && /verification code/.test(e.subject)));
  const mine = list.filter((e) => e.to.includes(email) && /verification code/.test(e.subject));
  return mine[mine.length - 1].subject.match(/^(\d{6}) /)![1];
}
const asOwner = (name: string, args: unknown[]) => act(name, args, { cookie: owner, at: "/business/prices", ip: visitor() });
const car = (o: Record<string, unknown> = {}, d: Record<string, unknown> = {}) => ({
  price: "385,000",
  was: "",
  about: "One owner, full service history.",
  images: ["/images/classifieds-4.jpg"],
  status: "shown",
  arrivesOn: "",
  ...o,
  details: { condition: "Foreign used", make: "BMW", model: "X3 xDrive30i", year: 2019, mileage: 68000, transmission: "Automatic", fuel: "Petrol", customs: "Cleared", registered: true, ...d },
});

beforeAll(async () => {
  admin = (await signIn(adminCredentials().email, adminCredentials().password, visitor())).cookie;
  await act("requestSignInCode", [form({ email: OWNER })], { at: "/account/sign-in", ip: visitor() });
  owner = (await act("verifySignInCode", [form({ email: OWNER, code: await codeFor(OWNER), next: "/business" }, { human: false })], { at: "/account/sign-in", ip: visitor() })).cookie;
  const u = await db.user.findUniqueOrThrow({ where: { email: OWNER } });
  const vehicles =
    (await db.service.findFirst({ where: { category: "classifieds", slug: "vehicles" } })) ??
    (await db.service.create({ data: { category: "classifieds", slug: "vehicles", name: "Vehicles for sale", description: "Cars from dealers." } }));
  businessId = (
    await db.business.create({
      data: { name: `Sale Motors ${tag}`, slug: SLUG, category: "classifieds", kind: "Used car dealer", city: "Accra", area: "Spintex", blurb: "Used cars", about: "Foreign and local used cars.", status: "verified", phone: "0240001830", ownerId: u.id },
    })
  ).id;
  // Without the service, there's nothing to sell yet.
  expect((await asOwner("saveMyItem", [car()])).result).toMatchObject({ ok: false });
  await db.business.update({ where: { id: businessId }, data: { services: { connect: { id: vehicles.id } } } });
});

afterAll(async () => {
  await db.business.deleteMany({ where: { id: { in: [businessId, shopId].filter(Boolean) } } });
  await db.user.deleteMany({ where: { email: OWNER } });
});

describe("adding cars", () => {
  it("needs the required answers and a sensible earlier price", async () => {
    expect((await asOwner("saveMyItem", [car({}, { year: undefined })])).result).toMatchObject({ ok: false, field: "year" });
    expect((await asOwner("saveMyItem", [car({ price: "" })])).result).toMatchObject({ ok: false, field: "price" });
    expect((await asOwner("saveMyItem", [car({ was: "300,000" })])).result).toMatchObject({ ok: false, field: "was" });
    expect((await asOwner("saveMyItem", [car({ images: ["https://elsewhere.example/x.jpg"] })])).result).toMatchObject({ ok: false });
  });

  it("saves a car with its title, keeps only valid answers, and shows it on the listing and its own page", async () => {
    const r = await asOwner("saveMyItem", [car({ was: "405,000" }, { sunroof: true, fuel: "Coal" })]);
    expect(r.result).toMatchObject({ ok: false, field: "fuel" });
    const ok = await asOwner("saveMyItem", [car({ was: "405,000" }, { sunroof: true })]);
    expect(ok.result).toMatchObject({ ok: true });
    const row = await db.saleItem.findFirstOrThrow({ where: { businessId } });
    expect(row).toMatchObject({ title: "2019 BMW X3 xDrive30i", pricePesewas: 38_500_000, wasPesewas: 40_500_000, status: "shown", kind: "car" });
    expect(JSON.parse(row.details)).not.toHaveProperty("sunroof");

    await asOwner("saveMyItem", [car({ price: "148000" }, { condition: "Local used", make: "Toyota", model: "Corolla LE", year: 2017, mileage: 92500, customs: undefined, exchange: true })]);
    const listing = (await page(`/listing/${SLUG}`)).html;
    expect(listing).toContain("Cars for sale");
    expect(listing).toContain("2 cars from GH₵ 148,000");
    expect(listing).toContain("2019 BMW X3 xDrive30i");
    expect(listing).toContain("Exchange possible");

    const one = await page(`/listing/${SLUG}/item/${row.id}`);
    expect(one.status).toBe(200);
    expect(one.html).toContain("GH₵ 385,000");
    expect(one.html).toContain("68,000 km");
    expect(one.html).toContain("Customs cleared");
    expect(one.html).toContain("Before you pay");
    expect(one.html).toContain("More from");
    expect(one.html).toContain('"@type":"Car"');
  });
});

describe("arriving, sold and deleted", () => {
  it("shows an arriving car with its date and takes a sold one off the listing", async () => {
    const bmw = await db.saleItem.findFirstOrThrow({ where: { businessId, title: { contains: "BMW" } } });
    const corolla = await db.saleItem.findFirstOrThrow({ where: { businessId, title: { contains: "Corolla" } } });
    expect((await asOwner("saveMyItem", [car({ id: bmw.id, status: "arriving", arrivesOn: "2026-12-10" })])).result).toMatchObject({ ok: true });
    expect((await page(`/listing/${SLUG}`)).html).toContain("Arriving 10 Dec");

    expect((await asOwner("setMyItemStatus", [corolla.id, "sold"])).result).toMatchObject({ ok: true });
    expect((await db.saleItem.findUniqueOrThrow({ where: { id: corolla.id } })).soldAt).not.toBeNull();
    expect((await page(`/listing/${SLUG}`)).html).not.toContain("Corolla LE");
    expect((await page(`/listing/${SLUG}/item/${corolla.id}`)).status).toBe(404);

    expect((await asOwner("deleteMyItem", [corolla.id])).result).toMatchObject({ ok: true });
    expect(await db.saleItem.count({ where: { businessId } })).toBe(1);
  });
});

describe("who can change cars", () => {
  it("lets the team add from the admin, keeps deleting for owners, and refuses everyone else", async () => {
    const r = await act("adminSaveItem", [businessId, car({ price: "212,000" }, { make: "Toyota", model: "Camry SE", year: 2020 })], { cookie: admin, at: `/admin/businesses/${businessId}`, ip: visitor() });
    expect(r.result).toMatchObject({ ok: true });
    expect(await db.saleItem.count({ where: { businessId } })).toBe(2);
    expect((await act("saveMyItem", [car()], { ip: visitor(), at: "/business/prices" })).result).toMatchObject({ ok: false });

    // Another business's owner can't touch these cars.
    const other = await db.saleItem.findFirstOrThrow({ where: { businessId } });
    await db.business.update({ where: { id: businessId }, data: { ownerId: null } });
    expect((await asOwner("setMyItemStatus", [other.id, "sold"])).result).toMatchObject({ ok: false });
    expect((await db.saleItem.findUniqueOrThrow({ where: { id: other.id } })).status).not.toBe("sold");
    const u = await db.user.findUniqueOrThrow({ where: { email: OWNER } });
    await db.business.update({ where: { id: businessId }, data: { ownerId: u.id } });

    const editor = await page("/business/prices", owner);
    expect(editor.status).toBe(200);
    expect(editor.html).toContain("Prices &amp; items");
  });
});

// Issue #187: phones and furniture are items too, a business can sell several kinds, and the service page searches
// the items of every seller.
describe("other kinds and searching across sellers", () => {
  const asAdmin = (item: unknown) => act("adminSaveItem", [shopId, item], { cookie: admin, at: `/admin/businesses/${shopId}`, ip: visitor() });
  const base = { was: "", about: "", images: ["/images/classifieds-2.jpg"], status: "shown", arrivesOn: "" };
  const phone = { ...base, kind: "phone", price: "7,200", details: { type: "Phone", condition: "Foreign used", brand: "Apple", model: "iPhone 13 Pro", storage: "256GB", colour: "Graphite", boxed: true, delivery: true } };
  const sofa = { ...base, kind: "furniture", price: "4,500", details: { name: "3-seater leather sofa", type: "Sofa", condition: "Made to order", material: "Leather", assembly: true } };

  beforeAll(async () => {
    const service = async (slug: string, name: string) =>
      (await db.service.findFirst({ where: { category: "classifieds", slug } })) ?? (await db.service.create({ data: { category: "classifieds", slug, name, description: "" } }));
    const ids = [await service("vehicles", "Vehicles for sale"), await service("phones-electronics", "Phones & electronics"), await service("furniture-home", "Furniture & home")];
    shopId = (
      await db.business.create({
        data: { name: `Sale Emporium ${tag}`, slug: SHOP, category: "classifieds", kind: "General store", city: "Kumasi", area: "Adum", blurb: "A bit of everything", about: "Phones, furniture and a few cars.", status: "verified", phone: "0240001870", services: { connect: ids.map((x) => ({ id: x.id })) } },
      })
    ).id;
  });

  it("asks which kind when a business sells several, and checks each kind's own answers", async () => {
    expect((await asAdmin({ ...phone, kind: undefined })).result).toMatchObject({ ok: false });
    expect((await asAdmin({ ...phone, kind: "boat" })).result).toMatchObject({ ok: false });
    expect((await asAdmin({ ...phone, details: { ...phone.details, model: undefined } })).result).toMatchObject({ ok: false, field: "model" });
    expect((await asAdmin({ ...sofa, details: { ...sofa.details, condition: "Foreign used" } })).result).toMatchObject({ ok: false, field: "condition" });
    expect((await asAdmin(phone)).result).toMatchObject({ ok: true });
    expect((await asAdmin(sofa)).result).toMatchObject({ ok: true });
    expect((await asAdmin({ ...car({ price: "99,000" }, { make: "Kia", model: `Picanto ${tag}`, year: 2016 }), kind: "car" })).result).toMatchObject({ ok: true });
    const rows = await db.saleItem.findMany({ where: { businessId: shopId }, orderBy: { pricePesewas: "asc" } });
    expect(rows.map((r) => [r.kind, r.title])).toEqual([
      ["furniture", "3-seater leather sofa"],
      ["phone", "Apple iPhone 13 Pro 256GB"],
      ["car", `2016 Kia Picanto ${tag}`],
    ]);

    // Editing keeps the kind it was added as, whatever is sent.
    const p = rows[1];
    expect((await asAdmin({ ...phone, id: p.id, kind: "furniture", price: "7,000" })).result).toMatchObject({ ok: true });
    expect(await db.saleItem.findUniqueOrThrow({ where: { id: p.id } })).toMatchObject({ kind: "phone", pricePesewas: 700_000 });
  });

  it("shows each kind in its own section on the listing, and a page per item", async () => {
    const listing = (await page(`/listing/${SHOP}`)).html;
    expect(listing).toContain("Phones &amp; electronics for sale");
    expect(listing).toContain("Furniture &amp; home for sale");
    expect(listing).toContain("Cars for sale");
    expect(listing).toContain("3 items from GH₵ 4,500");
    const p = await db.saleItem.findFirstOrThrow({ where: { businessId: shopId, kind: "phone" } });
    const one = await page(`/listing/${SHOP}/item/${p.id}`);
    expect(one.status).toBe(200);
    expect(one.html).toContain("Apple iPhone 13 Pro 256GB");
    expect(one.html).toContain("In its box");
    expect(one.html).toContain('"@type":"Product"');
    expect(one.html).not.toContain("Customs");
  });

  it("lists the cars of every dealer on Vehicles for sale, by city too, and other kinds on their own services", async () => {
    const all = (await page("/explore/classifieds/vehicles")).html;
    expect(all).toContain(`2016 Kia Picanto ${tag}`);
    expect(all).toContain("2020 Toyota Camry SE");
    expect(all).toContain(`Sale Emporium ${tag}`);
    expect(all).toContain(`Sale Motors ${tag}`);
    expect(all).not.toContain("iPhone 13 Pro");

    const kumasi = (await page("/explore/classifieds/vehicles/kumasi")).html;
    expect(kumasi).toContain(`2016 Kia Picanto ${tag}`);
    expect(kumasi).not.toContain("2020 Toyota Camry SE");

    const phones = (await page("/explore/classifieds/phones-electronics")).html;
    expect(phones).toContain("Apple iPhone 13 Pro 256GB");
    expect(phones).not.toContain("Picanto");
  });
});
