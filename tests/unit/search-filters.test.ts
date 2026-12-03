// Search filters from listing details (issue #178): facets, counts that exclude their own field, price ranges and
// price sorting. Pure functions, run in the browser on the Explore page.
import { describe, expect, it } from "vitest";
import { facetCounts, priceBuckets, searchListings } from "@/lib/search";

const base = { kind: "Flat", area: "Osu", blurb: "", city: "Accra", rating: 4, reviewCount: 1 };
const L = (name: string, status: "verified" | "in-review", from: number | null, facts: Record<string, unknown>) => ({
  ...base,
  name,
  cat: "rentals" as const,
  status,
  from: from == null ? null : { pesewas: from, unit: "month" },
  facts: facts as never,
});
const listings = [
  L("A", "verified", 300_000, { type: "Apartment", bedrooms: 1, furnished: "Furnished" }),
  L("B", "verified", 650_000, { type: "Apartment", bedrooms: 2, furnished: "Unfurnished" }),
  L("C", "in-review", 900_000, { type: "House", bedrooms: 3, furnished: "Furnished" }),
  L("D", "verified", null, { type: "Room", bedrooms: 1 }),
];

describe("facets", () => {
  it("matches any option picked within a question, and every question picked", () => {
    expect(searchListings(listings, { cat: "rentals", facets: { type: ["Apartment", "House"] } }).map((l) => l.name)).toEqual(["A", "B", "C"]);
    expect(searchListings(listings, { cat: "rentals", facets: { type: ["Apartment", "House"], furnished: ["Furnished"] } }).map((l) => l.name)).toEqual(["A", "C"]);
    expect(searchListings(listings, { cat: "rentals", facets: { bedrooms: 2 } }).map((l) => l.name)).toEqual(["B", "C"]);
  });

  it("counts each option with every other filter applied, and leaves out options with none", () => {
    const counts = facetCounts(listings, { cat: "rentals", facets: { furnished: ["Furnished"] } }, "rentals");
    expect(counts.type).toEqual({ Apartment: 1, House: 1 });
    // The field's own selection doesn't shrink its counts.
    expect(counts.furnished).toEqual({ Furnished: 2, Unfurnished: 1 });
    expect(counts.bedrooms).toEqual({ "1": 2, "2": 1, "3": 1 });
  });
});

describe("price", () => {
  it("filters by the lowest listed price and drops listings without one", () => {
    expect(searchListings(listings, { cat: "rentals", priceMin: 500_000, priceMax: null }).map((l) => l.name)).toEqual(["B", "C"]);
    expect(searchListings(listings, { cat: "rentals", priceMin: null, priceMax: 700_000 }).map((l) => l.name)).toEqual(["A", "B"]);
  });

  it("sorts by price with unpriced listings last either way", () => {
    expect(searchListings(listings, { cat: "rentals", sort: "price-asc" }).map((l) => l.name)).toEqual(["A", "B", "C", "D"]);
    expect(searchListings(listings, { cat: "rentals", sort: "price-desc" }).map((l) => l.name)).toEqual(["C", "B", "A", "D"]);
  });

  it("builds round ranges that cover every price, with counts", () => {
    const prices = [30_000, 45_000, 60_000, 80_000, 120_000, 150_000, 250_000, 480_000].map((x) => x * 100);
    const b = priceBuckets(prices);
    expect(b.length).toBeGreaterThan(1);
    expect(b.reduce((n, x) => n + x.count, 0)).toBe(prices.length);
    expect(b[0].min).toBeNull();
    expect(b.at(-1)!.max).toBeNull();
    for (const x of b.slice(1)) expect(String(x.min)).toMatch(/^[125]0*$/);
    expect(priceBuckets([100, 200])).toEqual([]);
  });

  it("keeps who's selling as a filter", () => {
    expect(searchListings(listings, { cat: "rentals", verifiedOnly: true }).map((l) => l.name)).toEqual(["A", "B", "D"]);
  });
});
