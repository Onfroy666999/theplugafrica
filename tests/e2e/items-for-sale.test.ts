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
  await db.business.deleteMany({ where: { id: businessId } });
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
