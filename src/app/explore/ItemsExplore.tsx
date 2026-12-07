"use client";

import { useMemo, useState } from "react";
import { Search } from "@/components/market/Icons";
import { ItemCard } from "@/components/market/ItemCard";
import { Button, LinkButton } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { itemKind, sortItems, sortsFor, type ItemHit } from "@/lib/sale-items";
import { facetCounts, priceBuckets, searchListings, type SearchFilters } from "@/lib/search";
import { ActiveFilters, EMPTY_FILTERS, FilterPanel, FiltersButton, RefineSheet, activeCount, type FilterState } from "./Filters";

const PAGE = 24;

/**
 * Items for sale from every seller under one service (issue #187): the cars on "Vehicles for sale", say. The same
 * search, filter panel and phone Filters page as Explore, filtering by the item kind's own questions.
 */
export function ItemsExplore({ kind, items, place }: { kind: string; items: ItemHit[]; place?: string }) {
  const k = itemKind(kind)!;
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("newest");
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [sheet, setSheet] = useState(false);
  const [shown, setShown] = useState(PAGE);

  // Each item as the shared search sees a listing: its title is the name, the seller and area are searchable too.
  const rows = useMemo(
    () =>
      items.map((hit) => ({
        hit,
        name: hit.title,
        kind: hit.seller.name,
        area: hit.seller.area,
        blurb: "",
        cat: "classifieds" as const,
        city: hit.seller.city,
        status: hit.seller.status,
        rating: 0,
        reviewCount: 0,
        from: { pesewas: hit.pricePesewas, unit: "fixed" },
        facts: hit.details,
      })),
    [items],
  );

  const base: SearchFilters = { q, verifiedOnly: filters.verifiedOnly, priceMin: filters.priceMin, priceMax: filters.priceMax, facets: filters.facets, fields: k.fields };
  const results = useMemo(() => sortItems(searchListings(rows, base).map((r) => r.hit), sort), [rows, q, sort, filters]); // eslint-disable-line react-hooks/exhaustive-deps
  const side = useMemo(() => {
    const counts = facetCounts(rows, base, null);
    const prices = searchListings(rows, { ...base, priceMin: null, priceMax: null }).map((r) => r.hit.pricePesewas);
    const sellers = { verified: searchListings(rows, { ...base, verifiedOnly: true }).length, all: searchListings(rows, { ...base, verifiedOnly: false }).length };
    return { counts, prices, buckets: priceBuckets(prices), sellers };
  }, [rows, q, filters]); // eslint-disable-line react-hooks/exhaustive-deps
  const nActive = activeCount(filters);
  const change = (f: FilterState) => {
    setFilters(f);
    setShown(PAGE);
  };
  const panel = <FilterPanel cat={null} fields={k.fields} noun={[k.one, k.many]} state={filters} onChange={change} counts={side.counts} prices={side.prices} buckets={side.buckets} sellers={side.sellers} stacked />;
  const count = `${results.length} ${results.length === 1 ? k.one : k.many}`;

  return (
    <div>
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <label className="flex h-11 shrink-0 items-center gap-3 rounded-full border border-navy/15 bg-white px-4 transition-[border-color,box-shadow] duration-200 focus-within:border-navy/40 focus-within:shadow-[0_0_0_4px_rgb(180_145_63/0.15)] hover:border-navy/35 md:flex-1">
          <Search className="h-5 w-5 text-navy/65" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setShown(PAGE);
            }}
            placeholder={kind === "car" ? "Search by make, model, seller or area" : "Search by name, brand, seller or area"}
            aria-label={`Search ${k.many}`}
            className="w-full bg-transparent text-[15px] text-navy outline-none placeholder:text-navy/40 focus-visible:shadow-none"
          />
        </label>
        <div className="flex gap-2">
          <div className="w-[180px] shrink-0">
            <Select variant="pill" label="Sort" options={sortsFor(kind)} value={sort} onChange={setSort} />
          </div>
          <FiltersButton active={nActive} onClick={() => setSheet(true)} />
        </div>
      </div>

      <div className="mt-6 lg:grid lg:grid-cols-[288px_minmax(0,1fr)] lg:gap-10">
        <aside aria-label="Filters" className="hidden lg:block">
          <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto pr-2 pb-8 [scrollbar-width:thin]">{panel}</div>
        </aside>
        <div className="min-w-0">
          <ActiveFilters cat={null} fields={k.fields} state={filters} onChange={change} />
          <p aria-live="polite" className={`${nActive ? "mt-4" : ""} text-[14px] text-navy/65`}>
            {count}
            {place ? ` in ${place}` : ""}
            {results.some((i) => i.seller.isExample) && " · Example listings while real sellers are added"}
          </p>

          <div className="mt-4 grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 xl:grid-cols-3">
            {results.slice(0, shown).map((i, n) => (
              <div key={i.id} className="fade-in">
                <ItemCard i={i} href={`/listing/${i.seller.slug}/item/${i.id}`} seller={i.seller} priority={n < 2} />
              </div>
            ))}
          </div>
          {results.length > shown && (
            <div className="mt-9 text-center">
              <Button variant="secondary" onClick={() => setShown((n) => n + PAGE)}>
                Show more ({results.length - shown} left)
              </Button>
            </div>
          )}

          {results.length === 0 && (
            <div className="mt-6 rounded-panel bg-cream p-10 text-center">
              <p className="font-heading text-[20px] font-bold text-navy">No {k.many} match</p>
              <p className="mx-auto mt-2 max-w-md text-[15px] text-navy/60">Try fewer filters, or ask a Plug concierge to find one for you.</p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQ("");
                    change(EMPTY_FILTERS);
                  }}
                >
                  Clear filters
                </Button>
                <LinkButton href="/concierge">Ask a concierge</LinkButton>
              </div>
            </div>
          )}
        </div>
      </div>

      <RefineSheet open={sheet} onOpenChange={setSheet} count={results.length} noun={[k.one, k.many]} context={`${k.title}${place ? ` in ${place}` : ""}`} onReset={() => change(EMPTY_FILTERS)}>
        {panel}
      </RefineSheet>
    </div>
  );
}
