// Directory search and filters (Explore page). Pure, so it runs in the browser and in unit tests.
import { fieldsFor, type DetailField, type Details } from "./category-details";
import type { Listing } from "./listings";

/**
 * Filters from the category's own questions (issue #178): a choice or multi field keeps the options picked (a listing
 * matches any of them), a yes/no field is `true`, a number field is a minimum ("2+ bedrooms").
 */
export type Facets = Record<string, string[] | true | number>;

export type SearchFilters = {
  q?: string;
  cat?: string | null;
  city?: string;
  verifiedOnly?: boolean;
  sort?: string;
  /** In pesewas, against the listing's lowest price ("From GH₵ X"); listings without prices drop out. */
  priceMin?: number | null;
  priceMax?: number | null;
  facets?: Facets;
  /**
   * The questions the facets answer, when they aren't the listing's category questions: searching items for sale
   * (issue #187) passes the item kind's questions.
   */
  fields?: DetailField[];
};

type Searchable = Pick<Listing, "name" | "kind" | "area" | "blurb" | "cat" | "city" | "status" | "rating" | "reviewCount"> & {
  from?: { pesewas: number; unit: string } | null;
  facts?: Details;
};

/** Rough English word root: strips common endings, keeping at least 3 letters. */
export function root(w: string) {
  const r = w.replace(/(ies|ers|er|ing|es|s|y)$/, "");
  return r.length >= 3 ? r : w;
}

function matchesFacet(f: DetailField | undefined, want: string[] | true | number, have: Details[string] | undefined) {
  if (!f || have === undefined) return false;
  if (f.kind === "yesno") return have === true;
  if (f.kind === "number") return typeof have === "number" && have >= Number(want);
  if (!Array.isArray(want) || !want.length) return true;
  return Array.isArray(have) ? have.some((x) => want.includes(x)) : want.includes(String(have));
}

/** Listings matching the filters. Words are compared by root, so "cleaner" finds "cleaning" and "nanny" finds "nannies". */
export function searchListings<T extends Searchable>(listings: T[], { q = "", cat, city, verifiedOnly, sort = "relevant", priceMin, priceMax, facets = {}, fields: given }: SearchFilters): T[] {
  const words = q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .map(root);
  const active = Object.entries(facets).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length));
  const priced = priceMin != null || priceMax != null;
  let r = listings.filter((l) => {
    if (cat && l.cat !== cat) return false;
    if (city && l.city !== city) return false;
    if (verifiedOnly && l.status !== "verified") return false;
    if (words.length && !words.some((w) => `${l.name} ${l.kind} ${l.area} ${l.blurb}`.toLowerCase().includes(w))) return false;
    if (priced) {
      const p = l.from?.pesewas;
      if (p == null || (priceMin != null && p < priceMin) || (priceMax != null && p > priceMax)) return false;
    }
    if (active.length) {
      const fields = given ?? fieldsFor(l.cat);
      for (const [key, want] of active) if (!matchesFacet(fields.find((f) => f.key === key), want, l.facts?.[key])) return false;
    }
    return true;
  });
  if (sort === "rating") r = [...r].sort((a, b) => b.rating - a.rating);
  if (sort === "reviews") r = [...r].sort((a, b) => b.reviewCount - a.reviewCount);
  const price = (l: T) => l.from?.pesewas ?? null;
  if (sort === "price-asc" || sort === "price-desc") {
    const dir = sort === "price-asc" ? 1 : -1;
    r = [...r].sort((a, b) => {
      const pa = price(a), pb = price(b);
      if (pa == null && pb == null) return 0;
      if (pa == null) return 1; // no price: always last
      if (pb == null) return -1;
      return (pa - pb) * dir;
    });
  }
  return r;
}

/** Numbers offered as "at least" choices for a number field (e.g. bedrooms 1+, 2+, 3+, 4+). */
export const NUMBER_STEPS = [1, 2, 3, 4];

/** A number question's own steps (a car's year: 2010, 2015 …), else the default. */
export const stepsOf = (f: DetailField) => (f.kind === "number" && f.steps?.length ? f.steps : NUMBER_STEPS);

export type FacetCounts = Record<string, Record<string, number>>;

/**
 * How many results each option would give with every OTHER filter applied (issue #178): the count beside each option
 * is what tapping it would show. Options and fields with no matches are left out, so nothing reads "0".
 */
export function facetCounts<T extends Searchable>(listings: T[], filters: SearchFilters, cat: string | null | undefined): FacetCounts {
  const out: FacetCounts = {};
  const fields = filters.fields ?? (cat ? fieldsFor(cat) : []);
  for (const f of fields.filter((x) => x.filter)) {
    const rest = { ...(filters.facets ?? {}) };
    delete rest[f.key];
    const base = searchListings(listings, { ...filters, cat, facets: rest });
    const counts: Record<string, number> = {};
    if (f.kind === "choice" || f.kind === "multi") {
      for (const o of f.options) {
        const n = base.filter((l) => matchesFacet(f, [o], l.facts?.[f.key])).length;
        if (n) counts[o] = n;
      }
    } else if (f.kind === "yesno") {
      const n = base.filter((l) => l.facts?.[f.key] === true).length;
      if (n) counts.yes = n;
    } else if (f.kind === "number") {
      for (const s of stepsOf(f)) {
        const n = base.filter((l) => matchesFacet(f, s, l.facts?.[f.key])).length;
        if (n) counts[String(s)] = n;
      }
    }
    if (Object.keys(counts).length) out[f.key] = counts;
  }
  return out;
}

/** A round number near n: 1, 2 or 5 times a power of ten, so ranges read "GH₵ 200 to 500", never "GH₵ 213 to 487". */
function nice(n: number) {
  if (n <= 0) return 0;
  const p = 10 ** Math.floor(Math.log10(n));
  const m = n / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

export type PriceBucket = { min: number | null; max: number | null; count: number };

/**
 * Up to four price ranges built from the prices listed (issue #178), each with its count: quick choices, as on Jiji.
 * Prices in pesewas. Fewer than three priced listings: no ranges (min and max fields are enough).
 */
export function priceBuckets(prices: number[]): PriceBucket[] {
  const xs = prices.filter((p) => p > 0).sort((a, b) => a - b);
  if (xs.length < 3) return [];
  const q = (f: number) => xs.at(Math.min(xs.length - 1, Math.floor(f * xs.length)))!;
  const cuts = [...new Set([nice(q(0.25)), nice(q(0.5)), nice(q(0.75))])].filter((c) => c > xs[0] && c <= xs.at(-1)!).sort((a, b) => a - b);
  if (!cuts.length) return [];
  const edges: (number | null)[] = [null, ...cuts, null];
  const out: PriceBucket[] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const min = edges.at(i) ?? null, max = edges.at(i + 1) ?? null;
    const count = xs.filter((p) => (min == null || p >= min) && (max == null || p < max)).length;
    if (count) out.push({ min, max: max == null ? null : max - 1, count });
  }
  return out;
}
