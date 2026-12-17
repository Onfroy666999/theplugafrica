// The JSON API for the mobile apps (issue #209): read-only browsing, search, listings, items and emergency numbers.
import { describe, expect, it } from "vitest";
import { EMERGENCY_CATEGORIES } from "@/lib/emergency";
import { BASE, db } from "./helpers";

const get = async (path: string) => {
  const res = await fetch(`${BASE}/api/v1${path}`);
  return { status: res.status, headers: res.headers, text: "", body: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
};

describe("API v1", () => {
  it("says what exists", async () => {
    const r = await get("");
    expect(r.status).toBe(200);
    expect(r.body.version).toBe("1");
    expect(Object.keys(r.body.endpoints)).toEqual(expect.arrayContaining(["categories", "listings", "listing", "item", "items", "emergency"]));
    expect(r.headers.get("content-type")).toContain("application/json");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-security-policy")).toBe("frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
  });

  it("describes categories, services, filters, cities and item kinds", async () => {
    const { body } = await get("/categories");
    expect(body.cities).toContain("Accra");
    const rentals = body.categories.find((c: { key: string }) => c.key === "rentals");
    expect(rentals.name).toBe("Rentals");
    expect(rentals.image).toMatch(/^https?:\/\//);
    expect(rentals.filters.length).toBeGreaterThan(0);
    for (const f of rentals.filters) expect(["choice", "multi", "yesno", "number", "text"]).toContain(f.kind);
    expect(rentals.services.length).toBeGreaterThan(0);
    const car = body.itemKinds.find((k: { key: string }) => k.key === "car");
    expect(car.service).toBe("vehicles");
    expect(car.sorts.map((s: { value: string }) => s.value)).toContain("mileage");
  });

  it("searches listings in pages, with the site's filters", async () => {
    const all = await get("/listings?limit=2");
    expect(all.status).toBe(200);
    expect(all.body.results.length).toBeLessThanOrEqual(2);
    expect(all.body.paging).toMatchObject({ page: 1, limit: 2 });
    expect(all.body.paging.total).toBeGreaterThan(2);
    const second = await get("/listings?limit=2&page=2");
    expect(second.body.results[0].slug).not.toBe(all.body.results[0].slug);

    const first = all.body.results[0];
    expect(first.url).toContain(`/listing/${first.slug}`);
    expect(first.image).toMatch(/^https?:\/\//);

    const inCat = await get(`/listings?category=${first.category}&city=${encodeURIComponent(first.city)}&limit=60`);
    expect(inCat.body.results.length).toBeGreaterThan(0);
    for (const l of inCat.body.results) expect(l).toMatchObject({ category: first.category, city: first.city });
    const verified = await get("/listings?verified=true&limit=60");
    for (const l of verified.body.results) expect(l.status).toBe("verified");
    expect(verified.body.paging.total).toBe(all.body.filters.verified);

    const byPrice = await get("/listings?sort=price-asc&limit=60");
    const prices = byPrice.body.results.filter((l: { from: unknown }) => l.from).map((l: { from: { pesewas: number } }) => l.from.pesewas);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));

    expect((await get(`/listings?q=${encodeURIComponent("zzzz-no-such-business")}`)).body.paging.total).toBe(0);
  });

  it("refuses filters it doesn't know, with a code the app can act on", async () => {
    for (const [path, code] of [
      ["/listings?category=nope", "unknown_category"],
      ["/listings?service=vehicles", "service_needs_category"],
      ["/listings?city=Atlantis", "unknown_city"],
      ["/listings?sort=random", "unknown_sort"],
      ["/items", "unknown_kind"],
      ["/items?kind=car&sort=rating", "unknown_sort"],
      ["/emergency?city=Atlantis", "unknown_city"],
    ]) {
      const r = await get(path);
      expect(r.status, path).toBe(400);
      expect(r.body.error.code, path).toBe(code);
      expect(r.body.error.message.length, path).toBeGreaterThan(10);
    }
  });

  it("gives a listing's page, and never a business's contact details", async () => {
    const b = await db.business.findFirstOrThrow({ where: { status: "verified", category: { not: "emergency" } }, select: { slug: true, name: true, phone: true, email: true, whatsapp: true } });
    const res = await fetch(`${BASE}/api/v1/listings/${b.slug}`);
    const raw = await res.text();
    const body = JSON.parse(raw);
    expect(res.status).toBe(200);
    expect(body.listing).toMatchObject({ slug: b.slug, name: b.name });
    expect(["direct", "concierge"]).toContain(body.listing.contact);
    expect(Array.isArray(body.listing.images)).toBe(true);
    expect(Array.isArray(body.reviews)).toBe(true);
    expect(Array.isArray(body.items)).toBe(true);
    for (const secret of [b.phone, b.email, b.whatsapp]) if (secret) expect(raw).not.toContain(secret);
    for (const key of ['"phone"', '"email"', '"whatsapp"', '"ownerId"']) expect(raw).not.toContain(key);

    const missing = await get("/listings/no-such-business-here");
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("not_found");
    // A draft business isn't public, here either.
    const draft = await db.business.findFirst({ where: { status: "draft" }, select: { slug: true } });
    if (draft) expect((await get(`/listings/${draft.slug}`)).status).toBe(404);
  });

  it("searches items for sale across sellers, and gives one item in full", async () => {
    const r = await get("/items?kind=car&limit=5");
    expect(r.status).toBe(200);
    expect(r.body.kind).toBe("car");
    expect(r.body.paging.limit).toBe(5);
    for (const i of r.body.results) {
      expect(i.kind).toBe("car");
      expect(i.seller.slug).toBeTruthy();
      expect(i.price.currency).toBe("GHS");
    }
    const first = r.body.results[0];
    if (first) {
      const one = await get(`/listings/${first.seller.slug}/items/${first.id}`);
      expect(one.status).toBe(200);
      expect(one.body.item).toMatchObject({ id: first.id, title: first.title });
      expect(one.body.item.facts.length).toBeGreaterThan(0);
      expect(one.body.tips.length).toBeGreaterThan(0);
      expect(one.body.seller.slug).toBe(first.seller.slug);
    }
    expect((await get("/listings/no-such-business-here/items/abc123")).status).toBe(404);
  });

  it("can't be read by other websites, written to, or indexed", async () => {
    const res = await fetch(`${BASE}/api/v1/listings?limit=1`, { headers: { Origin: "https://elsewhere.example" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) expect((await fetch(`${BASE}/api/v1/listings`, { method })).status, method).toBe(405);
    expect(await (await fetch(`${BASE}/robots.txt`)).text()).toContain("Disallow: /api/");
  });

  it("treats hostile input as plain text", async () => {
    const before = await db.business.count();
    const everything = (await get("/listings")).body.paging.total;
    for (const q of ["' OR 1=1 --", '"; DROP TABLE "Business"; --', "<script>alert(1)</script>", "%00", "a".repeat(500)]) {
      const r = await get(`/listings?q=${encodeURIComponent(q)}`);
      // The search matches words, so a word inside may find a business; it must never find more than there are.
      expect(r.status, q).toBe(200);
      expect(r.body.paging.total, q).toBeLessThan(everything);
    }
    expect(await db.business.count()).toBe(before);
    for (const path of ["/listings/..%2F..%2Fadmin", "/listings/UPPER", `/listings/${"a".repeat(200)}`, "/listings/a/items/..%2Fx"]) expect((await get(path)).status, path).toBe(404);
    expect((await get("/listings?category=rentals&service=%27%20OR%201=1")).body.error.code).toBe("unknown_service");
    // Sizes stay within bounds whatever is asked for.
    expect((await get("/listings?limit=100000")).body.paging.limit).toBe(60);
    expect((await get("/listings?limit=-5&page=-3")).body.paging).toMatchObject({ limit: 1, page: 1 });
    expect((await get("/listings?page=999999999")).body.results).toEqual([]);
    const long = await get(`/listings?q=${"a".repeat(2100)}`);
    expect(long.status).toBe(400);
    expect(long.body.error.code).toBe("bad_request");
  });

  it("limits how fast one caller can ask, without slowing anyone else", async () => {
    const ip = `198.51.100.${Math.floor(Math.random() * 250) + 1}`;
    const from = (addr: string) => fetch(`${BASE}/api/v1`, { headers: { "x-forwarded-for": addr } });
    const statuses: number[] = [];
    for (let i = 0; i < 13; i++) statuses.push(...(await Promise.all(Array.from({ length: 10 }, () => from(ip)))).map((r) => r.status));
    expect(statuses.filter((s) => s === 200)).toHaveLength(120);
    expect(statuses.filter((s) => s === 429)).toHaveLength(10);
    const refused = await from(ip);
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("60");
    expect(refused.headers.get("cache-control")).toBe("no-store");
    expect((await refused.json()).error.code).toBe("rate_limited");
    expect((await from("198.51.100.251")).status).toBe(200);
  });

  it("lists only verified emergency numbers", async () => {
    const r = await get("/emergency");
    expect(r.status).toBe(200);
    const verified = await db.emergencyContact.count({ where: { verifiedAt: { not: null } } });
    expect(r.body.contacts).toHaveLength(verified);
    for (const c of r.body.contacts) expect(c.verifiedAt).toBeTruthy();
    expect(Array.isArray(r.body.providers)).toBe(true);
    for (const p of r.body.providers) expect(Array.isArray(p.services)).toBe(true);
    expect((await get("/emergency?city=Accra")).status).toBe(200);
  });

  it("groups emergency help like the website (#231)", async () => {
    const r = await get("/emergency");
    expect(r.body.categories.map((c: { key: string }) => c.key)).toEqual(EMERGENCY_CATEGORIES.map((c) => c.key));
    expect(r.body.categories[0].services[0]).toEqual({ value: "ambulance", label: "Ambulance", hint: expect.any(String) });
    const keys = new Set([...EMERGENCY_CATEGORIES.map((c) => c.key as string), "other"]);
    for (const c of r.body.contacts) expect(keys.has(c.category)).toBe(true);
  });
});
