import { cedisParam, facetParams, fail, intParam, itemHitOut, ok, page, route } from "@/lib/api";
import { db } from "@/lib/db";
import { CITIES } from "@/lib/listings";
import { ITEM_KINDS, itemKind, sortItems, sortsFor } from "@/lib/sale-items";
import { getServiceItems } from "@/lib/sale-items-server";
import { facetCounts, priceBuckets, searchListings, type SearchFilters } from "@/lib/search";

/**
 * Items for sale across every seller of one kind (issue #209), as on the "Vehicles for sale" page.
 * Query: kind (required: see itemKinds in /categories), q, city, verified=true, priceMin and priceMax (cedis), sort,
 * f.<key> (the kind's own questions), page and limit.
 */
export const GET = route(async (req: Request) => {
  const q = new URL(req.url).searchParams;
  const kind = itemKind(q.get("kind") ?? "");
  if (!kind) return fail(400, "unknown_kind", `Give a kind of item: ${ITEM_KINDS.map((k) => k.key).join(", ")}.`);
  const city = q.get("city") || undefined;
  if (city && !CITIES.includes(city)) return fail(400, "unknown_city", `That city isn't covered yet. Cities: ${CITIES.join(", ")}.`);
  const sorts = sortsFor(kind.key).map((s) => s.value);
  const sort = q.get("sort") || "newest";
  if (!sorts.includes(sort)) return fail(400, "unknown_sort", `Sort by one of: ${sorts.join(", ")}.`);

  const service = await db.service.findFirst({ where: { slug: kind.service, visible: true }, select: { category: true } });
  const hits = service ? await getServiceItems(service.category, kind.service, city) : [];
  // Each item as the shared search sees a listing, exactly as the site's item search does.
  const rows = hits.map((hit) => ({
    hit, name: hit.title, kind: hit.seller.name, area: hit.seller.area, blurb: "", cat: "classifieds" as const, city: hit.seller.city,
    status: hit.seller.status, rating: 0, reviewCount: 0, from: { pesewas: hit.pricePesewas, unit: "fixed" }, facts: hit.details,
  }));
  const filters: SearchFilters = {
    q: (q.get("q") ?? "").slice(0, 100),
    verifiedOnly: q.get("verified") === "true",
    priceMin: cedisParam(q.get("priceMin")),
    priceMax: cedisParam(q.get("priceMax")),
    facets: facetParams(q, kind.fields),
    fields: kind.fields,
  };
  const found = sortItems(searchListings(rows, filters).map((r) => r.hit), sort);
  const { items, paging } = page(found, intParam(q.get("page"), 1, 1, 10_000), intParam(q.get("limit"), 24, 1, 60));
  const prices = searchListings(rows, { ...filters, priceMin: null, priceMax: null }).map((r) => r.hit.pricePesewas);
  return ok({
    kind: kind.key,
    results: items.map(itemHitOut),
    paging,
    filters: {
      counts: facetCounts(rows, filters, null),
      priceRanges: priceBuckets(prices).map((b) => ({ minPesewas: b.min, maxPesewas: b.max, count: b.count })),
      verified: searchListings(rows, { ...filters, verifiedOnly: true }).length,
    },
  });
});
