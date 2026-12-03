// Items for sale (issue #183): titles, the facts and badges a car shows, quick filters with counts and sorting.
import { describe, expect, it } from "vitest";
import { applyQuick, forSaleHeadline, itemBadges, itemFacts, itemKindFor, itemSpecs, itemTitle, quickFilters, sortItems, type SaleItemView } from "@/lib/sale-items";

const car = (id: string, price: number, d: Record<string, unknown>, createdAt = "2026-12-01T10:00:00Z"): SaleItemView => ({
  id,
  kind: "car",
  title: id,
  pricePesewas: price,
  wasPesewas: null,
  details: d as never,
  about: "",
  images: [],
  status: "shown",
  arrivesOn: null,
  createdAt,
});

const cars = [
  car("bmw", 38_500_000, { condition: "Foreign used", year: 2019, mileage: 68_000, transmission: "Automatic", registered: true, customs: "Cleared" }, "2026-12-03T10:00:00Z"),
  car("corolla", 14_800_000, { condition: "Local used", year: 2017, mileage: 92_500, transmission: "Automatic", registered: true, exchange: true }, "2026-12-01T10:00:00Z"),
  car("crv", 23_600_000, { condition: "Foreign used", year: 2018, transmission: "Manual" }, "2026-12-02T10:00:00Z"),
];

describe("cars", () => {
  it("are sold by businesses that offer Vehicles for sale", () => {
    expect(itemKindFor(["phones-electronics", "vehicles"])?.key).toBe("car");
    expect(itemKindFor(["phones-electronics"])).toBeNull();
  });

  it("take their title from year, make and model", () => {
    expect(itemTitle("car", { year: 2019, make: "BMW", model: "X3 xDrive30i" })).toBe("2019 BMW X3 xDrive30i");
    expect(itemTitle("car", { year: 2015, make: "Other", model: "Geely Coolray" })).toBe("2015 Geely Coolray");
  });

  it("show specs, papers and every fact", () => {
    expect(itemSpecs(cars[0])).toEqual(["68,000 km", "Automatic"]);
    expect(itemBadges(cars[1]).map((b) => b.label)).toEqual(["Registered", "Exchange possible"]);
    expect(itemBadges(cars[0]).map((b) => b.label)).toEqual(["Customs cleared", "Registered"]);
    const facts = Object.fromEntries(itemFacts(cars[0]));
    expect(facts).toMatchObject({ Condition: "Foreign used", Year: "2019", Mileage: "68,000 km", "Customs duty": "Cleared", Registered: "Yes", Exchange: "No" });
    expect(facts).not.toHaveProperty("Make");
  });
});

describe("a dealer's quick filters", () => {
  it("offer only chips that narrow the list, with counts", () => {
    const f = quickFilters("car", cars);
    expect(f.map((x) => [x.label, x.count])).toEqual([
      ["Foreign used", 2],
      ["Local used", 1],
      ["Automatic", 2],
      ["Registered", 2],
      ["Exchange possible", 1],
    ]);
  });

  it("treat conditions as alternatives and the rest as all required", () => {
    const f = quickFilters("car", cars);
    expect(applyQuick(cars, f, ["c:Foreign used", "c:Local used"]).map((c) => c.id)).toEqual(["bmw", "corolla", "crv"]);
    expect(applyQuick(cars, f, ["c:Foreign used", "auto"]).map((c) => c.id)).toEqual(["bmw"]);
  });

  it("sort by price, year, mileage (unknown last) and newest", () => {
    expect(sortItems(cars, "price-asc").map((c) => c.id)).toEqual(["corolla", "crv", "bmw"]);
    expect(sortItems(cars, "year").map((c) => c.id)).toEqual(["bmw", "crv", "corolla"]);
    expect(sortItems(cars, "mileage").map((c) => c.id)).toEqual(["bmw", "corolla", "crv"]);
    expect(sortItems(cars, "newest").map((c) => c.id)).toEqual(["bmw", "crv", "corolla"]);
  });

  it("headline the count and lowest price", () => {
    expect(forSaleHeadline("car", 12, 14_800_000)).toBe("12 cars from GH₵ 148,000");
    expect(forSaleHeadline("car", 1, 14_800_000)).toBe("1 car: GH₵ 148,000");
  });
});
