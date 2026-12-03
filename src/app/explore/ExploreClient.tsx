"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CatIcon, Search } from "@/components/market/Icons";
import { ListingCard } from "@/components/market/ListingCard";
import { Button, LinkButton } from "@/components/ui/Button";
import { ChipGroup } from "@/components/ui/ChipGroup";
import { Select } from "@/components/ui/Select";
import { PageSheet, SheetClose } from "@/components/ui/Sheet";
import { CATS, LISTING_CATS, type CatKey } from "@/lib/directory";
import { CITIES, type CardListing } from "@/lib/listings";
import { facetCounts, priceBuckets, searchListings, type SearchFilters } from "@/lib/search";
import { ActiveFilters, EMPTY_FILTERS, FilterPanel, activeCount, type FilterState } from "./Filters";

const SORT_OPTIONS = [
  { value: "relevant", label: "Most relevant" },
  { value: "rating", label: "Highest rated" },
  { value: "reviews", label: "Most reviewed" },
  { value: "price-asc", label: "Lowest price" },
  { value: "price-desc", label: "Highest price" },
];
const CITY_OPTIONS = [
  { value: "all", label: "All cities" },
  ...CITIES.map((c) => ({ value: c, label: c })),
];
const CAT_CHIPS = [
  { value: "all", label: "All" },
  ...LISTING_CATS.map((c) => ({
    value: c.key,
    label: c.name,
    icon: <CatIcon k={c.key} className="h-[18px] w-[18px]" />,
  })),
];

/**
 * `embedded`: used inside a service page, which supplies its own heading and fixes the category.
 * `lockCity`: the page has its own city links, so the City filter is hidden.
 */
export function ExploreClient({
  listings,
  embedded = false,
  lockCity = false,
}: {
  listings: CardListing[];
  embedded?: boolean;
  lockCity?: boolean;
}) {
  const params = useSearchParams();
  const path = usePathname();

  const cat = (params.get("cat") as CatKey | null) ?? null;
  const cityParam = params.get("city");
  const city = cityParam && CITIES.includes(cityParam) ? cityParam : "";
  const [q, setQ] = useState(params.get("q") ?? "");
  const [sort, setSort] = useState("relevant");
  // Filters (issue #178): Who's selling, price and the category's own questions. The questions differ by category,
  // so they reset when the category changes.
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [sheet, setSheet] = useState(false);
  useEffect(() => setFilters((f) => ({ ...f, facets: {} })), [cat]);

  // Filters only change the URL in the browser (issue #63): every listing is already here, so there's no need to ask the
  // server to render the page again. Next.js keeps useSearchParams in sync with history.replaceState.
  const setUrl = (search: string) => window.history.replaceState(null, "", search ? `${path}?${search}` : path);
  const setParam = (k: string, v: string | null) => {
    const p = new URLSearchParams(params.toString());
    if (v) p.set(k, v);
    else p.delete(k);
    setUrl(p.toString());
  };

  const base: SearchFilters = { q, cat, city, sort, verifiedOnly: filters.verifiedOnly, priceMin: filters.priceMin, priceMax: filters.priceMax, facets: filters.facets };
  const results = useMemo(() => searchListings(listings, base), [listings, q, cat, city, sort, filters]); // eslint-disable-line react-hooks/exhaustive-deps
  const side = useMemo(() => {
    const counts = facetCounts(listings, base, cat);
    const unpriced = searchListings(listings, { ...base, priceMin: null, priceMax: null });
    const prices = unpriced.map((l) => l.from?.pesewas).filter((p): p is number => p != null);
    const sellers = {
      verified: searchListings(listings, { ...base, verifiedOnly: true }).length,
      all: searchListings(listings, { ...base, verifiedOnly: false }).length,
    };
    return { counts, prices, buckets: priceBuckets(prices), sellers };
  }, [listings, q, cat, city, filters]); // eslint-disable-line react-hooks/exhaustive-deps
  const nActive = activeCount(filters);

  const catName = CATS.find((c) => c.key === cat)?.name;

  return (
    <div
      className={
        embedded ? "" : "mx-auto max-w-[1280px] px-5 pt-8 pb-10 md:px-8"
      }
    >
      {!embedded && (
        <h1 className="font-heading text-[30px] font-extrabold tracking-[-0.03em] text-navy md:text-[40px]">
          {catName ?? "Explore"}
          {city && <span className="text-navy/65"> in {city}</span>}
        </h1>
      )}

      {/* Search + filters: every control is a 44px pill */}
      <div
        className={`${embedded ? "" : "mt-6 "}flex flex-col gap-3 md:flex-row md:items-center`}
      >
        <label className="flex h-11 shrink-0 items-center gap-3 rounded-full border border-navy/15 bg-white px-4 transition-[border-color,box-shadow] duration-200 hover:border-navy/35 focus-within:border-navy/40 focus-within:shadow-[0_0_0_4px_rgb(180_145_63/0.15)] md:flex-1">
          <Search className="h-5 w-5 text-navy/65" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, service or area"
            aria-label="Search listings"
            className="w-full bg-transparent text-[15px] text-navy outline-none placeholder:text-navy/40 focus-visible:shadow-none"
          />
        </label>
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] md:overflow-visible md:pb-0">
          {!lockCity && (
            <div className="w-[150px] shrink-0">
              <Select
                variant="pill"
                label="City"
                options={CITY_OPTIONS}
                value={city || "all"}
                onChange={(v) => setParam("city", v === "all" ? null : v)}
              />
            </div>
          )}
          <div className="w-[170px] shrink-0">
            <Select
              variant="pill"
              label="Sort"
              options={SORT_OPTIONS}
              value={sort}
              onChange={setSort}
            />
          </div>
          <button
            type="button"
            onClick={() => setSheet(true)}
            className={`press flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-[14px] font-medium lg:hidden ${nActive ? "border-navy bg-navy text-white" : "border-navy/15 bg-white text-navy hover:border-navy/35"}`}
          >
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true">
              <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6" />
            </svg>
            Filters{nActive ? ` · ${nActive}` : ""}
          </button>
        </div>
      </div>

      {!embedded && (
        <ChipGroup
          label="Category"
          chips={CAT_CHIPS}
          value={cat ?? "all"}
          onChange={(v) => setParam("cat", v === "all" ? null : v)}
          className="-mx-5 mt-4 px-5 md:mx-0 md:flex-wrap md:px-0"
        />
      )}

      <div className="mt-6 lg:grid lg:grid-cols-[288px_minmax(0,1fr)] lg:gap-10">
        <aside aria-label="Filters" className="hidden lg:block">
          <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto pr-2 pb-8 [scrollbar-width:thin]">
            <FilterPanel cat={cat} state={filters} onChange={setFilters} counts={side.counts} prices={side.prices} buckets={side.buckets} sellers={side.sellers} stacked />
          </div>
        </aside>
        <div className="min-w-0">
      <ActiveFilters cat={cat} state={filters} onChange={setFilters} />
      <p className={`${nActive ? "mt-4" : ""} text-[14px] text-navy/65`}>
        {results.length} {results.length === 1 ? "result" : "results"}
        {results.some((l) => l.isExample) &&
          " · Example listings while real businesses are added"}
      </p>

      {/* A light CSS fade as results appear. No layout animation: measuring and moving every card made this page
          about four times heavier on phones (issue #76). */}
      <div className="mt-4 grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 xl:grid-cols-3">
        {results.map((l, i) => (
          <div key={l.slug} className="fade-in">
            <ListingCard l={l} priority={i < 2} />
          </div>
        ))}
      </div>

      {results.length === 0 && (
        <div className="mt-6 rounded-panel bg-cream p-10 text-center">
          <p className="font-heading text-[20px] font-bold text-navy">
            Nothing here yet
          </p>
          <p className="mx-auto mt-2 max-w-md text-[15px] text-navy/60">
            We&apos;re still adding businesses. A Plug concierge can find
            someone for you in the meantime.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button
              variant="secondary"
              onClick={() => {
                setQ("");
                setFilters(EMPTY_FILTERS);
                setUrl("");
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

      {/* Phones (#178, canvas board P): the filters as a full-screen Refine page with a live count. */}
      <PageSheet open={sheet} onOpenChange={setSheet} title="Filters">
        <header className="flex h-[60px] shrink-0 items-center justify-between border-b border-navy/[0.08] px-3">
          <SheetClose aria-label="Close filters" className="press flex h-11 w-11 items-center justify-center rounded-full hover:bg-navy/[0.05]">
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
              <path fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" d="M6 6l12 12M18 6 6 18" />
            </svg>
          </SheetClose>
          <p className="font-heading text-[17px] font-bold text-navy">Filters</p>
          <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className="press h-11 px-3 text-[14.5px] font-semibold text-navy underline underline-offset-4">
            Reset
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 pt-5 pb-8">
          <p className="font-heading text-[30px] leading-tight font-extrabold tracking-[-0.03em] text-navy">
            {results.length} {results.length === 1 ? "result" : "results"}
          </p>
          <p className="mt-1 mb-7 text-[14.5px] text-navy/60">
            {catName ?? "All categories"}
            {city ? ` in ${city}` : ""}
          </p>
          <FilterPanel cat={cat} state={filters} onChange={setFilters} counts={side.counts} prices={side.prices} buckets={side.buckets} sellers={side.sellers} stacked />
        </div>
        <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-navy/[0.08] bg-white px-5 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className="press h-12 text-[15px] font-semibold text-navy underline underline-offset-4">
            Clear all
          </button>
          <Button size="lg" onClick={() => setSheet(false)}>
            Show {results.length} {results.length === 1 ? "result" : "results"}
          </Button>
        </footer>
      </PageSheet>
    </div>
  );
}
