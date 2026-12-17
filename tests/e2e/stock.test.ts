// Stock for every seller (#224): the apps' items API (add, edit, copy, status, still for sale, photos), the
// spreadsheet import, and the daily "Still for sale?" check.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { templateColumns } from "@/lib/item-import";
import { itemKind } from "@/lib/sale-items";
import { BASE, act, clearEmails, db, emails, form, page, visitor } from "./helpers";
import { CRON_TEST_SECRET } from "./setup";

const tag = Math.random().toString(36).slice(2, 8);
const OWNER = `e2e-stock-owner-${tag}@example.test`;
const RIVAL = `e2e-stock-rival-${tag}@example.test`;
const SLUG = `e2e-stock-${tag}`;

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(method: string, path: string, o: { body?: unknown; token?: string; form?: FormData } = {}) {
  const headers: Record<string, string> = { "x-forwarded-for": visitor() };
  if (o.body !== undefined) headers["content-type"] = "application/json";
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  const res = await fetch(`${BASE}/api/v1${path}`, { method, headers, body: o.form ?? (o.body === undefined ? undefined : JSON.stringify(o.body)) });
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
  return { token: r.body.accessToken as string };
}

/** The website's visitor session for the owner, for the dashboard's actions. */
async function siteSession(email: string) {
  const mine = (l: { to: string[]; subject: string }[]) => l.filter((e) => e.to.includes(email) && /verification code/.test(e.subject));
  const before = mine(await emails()).length;
  await act("requestSignInCode", [form({ email })], { at: "/account/sign-in", ip: visitor() });
  const list = mine(await emails((l) => mine(l).length > before));
  const code = list[list.length - 1].subject.match(/^(\d{6}) /)![1];
  const r = await act("verifySignInCode", [form({ email, code, next: "/business" }, { human: false })], { at: "/account/sign-in", ip: visitor() });
  return r.cookie;
}

const car = (o: Record<string, unknown> = {}) => ({
  price: "185000",
  images: [],
  status: "shown",
  details: { condition: "Foreign used", make: "Hyundai", model: "Tucson", year: 2017, mileage: 84000, transmission: "Automatic", fuel: "Petrol" },
  ...o,
});

let owner = "";
let rival = "";
let businessId = "";
const ids: string[] = [];

beforeAll(async () => {
  await clearEmails();
  owner = (await signIn(OWNER)).token;
  rival = (await signIn(RIVAL)).token;
  const vehicles =
    (await db.service.findFirst({ where: { category: "classifieds", slug: "vehicles" } })) ??
    (await db.service.create({ data: { category: "classifieds", slug: "vehicles", name: "Vehicles for sale", description: "Cars from dealers." } }));
  const user = async (email: string) => (await db.user.findUniqueOrThrow({ where: { email } })).id;
  const base = { category: "classifieds", kind: "Car dealer", city: "Accra", area: "Spintex", blurb: "Cars", about: "Foreign used cars.", phone: "0240002240", status: "verified" };
  const mine = await db.business.create({ data: { ...base, slug: SLUG, name: `E2E Stock Motors ${tag}`, ownerId: await user(OWNER), services: { connect: { id: vehicles.id } } } });
  const theirs = await db.business.create({ data: { ...base, slug: `${SLUG}-rival`, name: `E2E Rival Motors ${tag}`, ownerId: await user(RIVAL) } });
  businessId = mine.id;
  ids.push(mine.id, theirs.id);
});

afterAll(async () => {
  await db.saleItem.deleteMany({ where: { businessId: { in: ids } } });
  await db.business.deleteMany({ where: { id: { in: ids } } });
  await db.user.deleteMany({ where: { email: { startsWith: "e2e-stock-" } } });
  await db.signInCode.deleteMany({ where: { email: { startsWith: "e2e-stock-" } } });
  await db.rateLimit.deleteMany({ where: { OR: [{ key: { contains: ":u:" } }, { key: { startsWith: "signin" } }, { key: { startsWith: "api-" } }, { key: { startsWith: "owner-" } }] } });
});

describe("API v1: stock for sellers (#224)", () => {
  it("gives the kinds the business sells, with their questions, quick fields and guided photos", async () => {
    const r = await call("GET", "/business/items", { token: owner });
    expect(r.status).toBe(200);
    expect(r.body.kinds.map((k: Json) => k.key)).toEqual(["car"]);
    const k = r.body.kinds[0];
    expect(k.shots[0]).toBe(itemKind("car")!.shots[0]);
    expect(k.fields.find((f: Json) => f.key === "make")).toMatchObject({ kind: "choice", required: true, quick: true });
    expect(k.fields.find((f: Json) => f.key === "colour")).toMatchObject({ quick: false });
    expect(r.body.counts).toMatchObject({ all: 0, shown: 0, hidden: 0, stillForSale: 0 });
    expect(r.body.max).toBe(300);
    // A business that sells nothing has no kinds: the app shows no Stock screen.
    expect((await call("GET", "/business/items", { token: rival })).body.kinds).toEqual([]);
  });

  let id = "";
  it("adds an item with only the quick details, and refuses one without them", async () => {
    const bad = await call("POST", "/business/items", { token: owner, body: car({ details: { make: "Hyundai" } }) });
    expect(bad.status).toBe(422);
    expect(bad.body.error.field).toBe("condition");
    const r = await call("POST", "/business/items", { token: owner, body: car() });
    expect(r.status).toBe(200);
    id = r.body.id;
    expect(r.body.item).toMatchObject({ title: "2017 Hyundai Tucson", status: "shown", statusLabel: "Shown", price: { pesewas: 18_500_000 }, photos: [], stillForSale: false });
    expect(r.body.item.url).toMatch(new RegExp(`/listing/${SLUG}/item/${id}$`));
    // Another owner can't see or change it.
    expect((await call("GET", `/business/items/${id}`, { token: rival })).status).toBe(404);
    expect((await call("POST", `/business/items/${id}/status`, { token: rival, body: { status: "sold" } })).status).toBe(422);
  });

  it("uploads photos, and saves them on the item by their path", async () => {
    const form = new FormData();
    form.append("files", new File([readFileSync("public/images/special-4.jpg")], "suv.jpg", { type: "image/jpeg" }));
    const up = await call("POST", "/business/photos", { token: owner, form });
    expect(up.status).toBe(200);
    expect(up.body.photos).toHaveLength(1);
    const { path, url } = up.body.photos[0];
    expect(url.endsWith(path.replace(/^\//, ""))).toBe(true);
    const r = await call("PATCH", `/business/items/${id}`, { token: owner, body: car({ images: [path], details: { ...car().details, colour: "White" } }) });
    expect(r.status).toBe(200);
    expect(r.body.item.photos).toEqual([{ path, url }]);
    // Something that isn't a photo is refused.
    const fake = new FormData();
    fake.append("files", new File(["not an image"], "x.jpg", { type: "image/jpeg" }));
    expect((await call("POST", "/business/photos", { token: owner, form: fake })).status).toBe(422);
  });

  it("copies an item without its photos, hidden; and marks items arriving, sold and shown", async () => {
    const c = await call("POST", `/business/items/${id}/copy`, { token: owner });
    expect(c.status).toBe(200);
    expect(c.body.item).toMatchObject({ title: "2017 Hyundai Tucson", status: "hidden", photos: [], url: null });
    expect(c.body.item.details.colour).toBe("White");
    const arriving = await call("POST", `/business/items/${c.body.id}/status`, { token: owner, body: { status: "arriving", arrivesOn: "2027-01-20" } });
    expect(arriving.status).toBe(200);
    const got = await call("GET", `/business/items/${c.body.id}`, { token: owner });
    expect(got.body.item).toMatchObject({ status: "arriving", arrivesOn: "2027-01-20", statusLabel: "Arriving 20 Jan" });
    expect((await call("POST", `/business/items/${c.body.id}/status`, { token: owner, body: { status: "gone" } })).body.error.field).toBe("status");
    expect((await call("POST", `/business/items/${c.body.id}/status`, { token: owner, body: { status: "hidden" } })).status).toBe(200);
    // Hidden items never show on the site.
    expect((await page(`/listing/${SLUG}/item/${c.body.id}`)).status).toBe(404);
    expect((await call("DELETE", `/business/items/${c.body.id}`, { token: owner })).status).toBe(200);
  });

  it("asks about items unchanged for 30 days, once, then hides them 14 days later", async () => {
    await clearEmails();
    const old = new Date(Date.now() - 31 * 86_400_000);
    await db.$executeRaw`UPDATE "SaleItem" SET "updatedAt" = ${old} WHERE id = ${id}`;
    const run = async () => (await (await fetch(`${BASE}/api/cron/daily`, { method: "POST", headers: { "x-plug-cron": CRON_TEST_SECRET } })).json()) as Json;
    const first = await run();
    expect(first.itemsAsked).toBeGreaterThanOrEqual(1);
    const mail = (await emails((l) => l.some((e) => e.to.includes(OWNER) && /still for sale/i.test(e.subject)))).filter((e) => e.to.includes(OWNER));
    expect(mail).toHaveLength(1);
    expect(mail[0].subject).toBe("Is your 2017 Hyundai Tucson still for sale?");
    // Asked once only.
    await run();
    expect((await emails()).filter((e) => e.to.includes(OWNER) && /still for sale/i.test(e.subject))).toHaveLength(1);

    const today = await call("GET", "/business", { token: owner });
    expect(today.body.needs.stillForSale.count).toBe(1);
    expect(today.body.business.sells).toEqual([{ key: "car", one: "car", many: "cars" }]);
    expect((await call("GET", "/business/items", { token: owner })).body.counts.stillForSale).toBe(1);

    // "Yes" clears the question.
    expect((await call("POST", `/business/items/${id}/still`, { token: owner, body: { answer: "maybe" } })).status).toBe(422);
    expect((await call("POST", `/business/items/${id}/still`, { token: owner, body: { answer: "yes" } })).status).toBe(200);
    expect((await call("GET", `/business/items/${id}`, { token: owner })).body.item).toMatchObject({ stillForSale: false, status: "shown" });

    // Unanswered for 14 days: hidden, not deleted.
    await db.saleItem.update({ where: { id }, data: { askedAt: new Date(Date.now() - 15 * 86_400_000) } });
    const later = await run();
    expect(later.itemsHidden).toBeGreaterThanOrEqual(1);
    expect((await call("GET", `/business/items/${id}`, { token: owner })).body.item).toMatchObject({ status: "hidden", stillForSale: false });
  });
});

describe("Spreadsheet import on the dashboard (#224)", () => {
  it("adds the good rows hidden and lists the others by row number", async () => {
    const cookie = await siteSession(OWNER);
    expect(cookie).toBeTruthy();
    const cols = templateColumns(itemKind("car")!);
    // Quoted as a spreadsheet saves them: "98,000" stays one cell.
    const row = (cells: Record<string, string>) => cols.map((c) => `"${(cells[c] ?? "").replace(/"/g, '""')}"`).join(",");
    const csv = [
      cols.join(","),
      row({ Condition: "Foreign used", Make: "toyota", Model: "Corolla", Year: "2015", "Mileage (km)": "98,000", Gearbox: "Automatic", Fuel: "Petrol", "Price (cedis)": "98000" }),
      row({ Condition: "Foreign used", Make: "Toyta", Model: "RAV4", Year: "2018", "Mileage (km)": "50000", Gearbox: "Automatic", Fuel: "Petrol", "Price (cedis)": "150000" }),
      row({ Condition: "Local used", Make: "Kia", Model: "Sportage", Year: "2019", "Mileage (km)": "70000", Gearbox: "Manual", Fuel: "Diesel", "Price (cedis)": "" }),
    ].join("\n");
    const r = await act("importMyItems", ["car", csv], { cookie, at: "/business/prices", ip: visitor() });
    expect(r.result).toMatchObject({ ok: true, added: 1 });
    expect((r.result as Json).problems).toEqual([
      { row: 3, title: "2018 RAV4", error: "Make: “Toyta” isn't one of the choices" },
      { row: 4, title: "2019 Kia Sportage", error: "Enter the price in cedis, for example 212000." },
    ]);
    const added = await db.saleItem.findFirstOrThrow({ where: { businessId, title: "2015 Toyota Corolla" } });
    expect(added).toMatchObject({ status: "hidden", images: "[]", pricePesewas: 9_800_000 });

    const wrong = await act("importMyItems", ["car", "Make,Price\nToyota,1000\n"], { cookie, at: "/business/prices", ip: visitor() });
    expect(wrong.result).toMatchObject({ ok: false });
    expect(String((wrong.result as Json).error)).toMatch(/missing columns/);
  });
});
