import { cardOut, cedisParam, facetParams, fail, intParam, isSlug, ok, page, route } from "@/lib/api";
import { fieldsFor } from "@/lib/category-details";
import { getPublicListings, getServiceListings } from "@/lib/data";
import { getCat } from "@/lib/directory";
import { CITIES, toCardListing } from "@/lib/listings";
import { facetCounts, priceBuckets, searchListings, type SearchFilters } from "@/lib/search";

const SORTS = ["relevant", "rating", "reviews", "price-asc", "price-desc"];

/**
 * Search the directory (issue #209), with the same matching and filters as the Explore page.
 * Query: q, category, service (with category), city, verified=true, priceMin and priceMax (cedis), sort, f.<key>
 * (the category's own questions; see /categories), page and limit.
 */
export const GET = route(async (req: Request) => {
  const q = new URL(req.url).searchParams;
  const category = q.get("category") || null;
  const service = q.get("service") || null;
  const city = q.get("city") || undefined;
  const sort = q.get("sort") || "relevant";
  if (category && !getCat(category)) return fail(400, "unknown_category", "That category doesn't exist. See /api/v1/categories.");
  if (service && !isSlug(service)) return fail(400, "unknown_service", "That service doesn't exist. See /api/v1/categories.");
  if (service && !category) return fail(400, "service_needs_category", "Give the category along with the service.");
  if (city && !CITIES.includes(city)) return fail(400, "unknown_city", `That city isn't covered yet. Cities: ${CITIES.join(", ")}.`);
  if (!SORTS.includes(sort)) return fail(400, "unknown_sort", `Sort by one of: ${SORTS.join(", ")}.`);

  const all = (service && category ? await getServiceListings(category, service) : await getPublicListings()).map(toCardListing);
  const filters: SearchFilters = {
    q: (q.get("q") ?? "").slice(0, 100),
    cat: category,
    city,
    verifiedOnly: q.get("verified") === "true",
    sort,
    priceMin: cedisParam(q.get("priceMin")),
    priceMax: cedisParam(q.get("priceMax")),
    facets: category ? facetParams(q, fieldsFor(category)) : {},
  };
  const found = searchListings(all, filters);
  const { items, paging } = page(found, intParam(q.get("page"), 1, 1, 10_000), intParam(q.get("limit"), 24, 1, 60));
  // What each filter choice would give with every other filter applied, and round price ranges, as on the site.
  const prices = searchListings(all, { ...filters, priceMin: null, priceMax: null }).flatMap((l) => (l.from ? [l.from.pesewas] : []));
  return ok({
    results: items.map(cardOut),
    paging,
    filters: {
      counts: category ? facetCounts(all, filters, category) : {},
      priceRanges: priceBuckets(prices).map((b) => ({ minPesewas: b.min, maxPesewas: b.max, count: b.count })),
      verified: searchListings(all, { ...filters, verifiedOnly: true }).length,
    },
  });
});
