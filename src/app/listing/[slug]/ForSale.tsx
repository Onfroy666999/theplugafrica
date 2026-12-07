"use client";

import { useMemo, useState } from "react";
import { ItemCard } from "@/components/market/ItemCard";
import { Select } from "@/components/ui/Select";
import { applyQuick, itemKind, quickFilters, sortItems, sortsFor, type SaleItemView } from "@/lib/sale-items";

const SHOWN = 6;

/** A dealer's items for sale on its listing (issue #183, canvas board J): quick filters with counts, sort, cards. */
export function ForSale({ slug, kind, items }: { slug: string; kind: string; items: SaleItemView[] }) {
  const k = itemKind(kind)!;
  const [picked, setPicked] = useState<string[]>([]);
  const [sort, setSort] = useState("newest");
  const [all, setAll] = useState(false);
  const filters = useMemo(() => quickFilters(kind, items), [kind, items]);
  const list = useMemo(() => sortItems(applyQuick(items, filters, picked), sort), [items, filters, picked, sort]);
  const shown = all ? list : list.slice(0, SHOWN);
  const toggle = (key: string) => {
    setPicked((xs) => (xs.includes(key) ? xs.filter((x) => x !== key) : [...xs, key]));
    setAll(false);
  };

  return (
    <section aria-labelledby={`for-sale-${kind}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`for-sale-${kind}`} className="font-heading text-[22px] font-bold text-navy md:text-[24px]">
          {k.title} <span className="font-semibold text-navy/45">{items.length}</span>
        </h2>
        {items.length > 1 && (
          <div className="w-[180px]">
            <Select label="Sort" variant="pill" options={sortsFor(kind)} value={sort} onChange={setSort} />
          </div>
        )}
      </div>

      {filters.length > 0 && (
        <div role="group" aria-label="Quick filters" className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={!picked.length}
            onClick={() => setPicked([])}
            className={`press h-10 rounded-full px-4 text-[13.5px] ${!picked.length ? "bg-navy font-semibold text-white" : "border border-navy/15 font-medium text-navy hover:border-navy/35"}`}
          >
            All {items.length}
          </button>
          {filters.map((f) => {
            const on = picked.includes(f.key);
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(f.key)}
                className={`press h-10 rounded-full px-4 text-[13.5px] ${on ? "bg-navy font-semibold text-white" : "border border-navy/15 font-medium text-navy hover:border-navy/35"}`}
              >
                {f.label} <span className={on ? "text-white/70" : "text-navy/50"}>{f.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {list.length === 0 ? (
        <div className="mt-6 rounded-card bg-cream px-5 py-8 text-center">
          <p className="text-[15px] text-navy/70">No {k.many} match all of these.</p>
          <button type="button" onClick={() => setPicked([])} className="press mt-3 h-10 rounded-full px-4 text-[14px] font-semibold text-navy underline underline-offset-4">
            Show all {items.length}
          </button>
        </div>
      ) : (
        <div aria-live="polite" className="mt-5 grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((i, n) => (
            <ItemCard key={i.id} i={i} href={`/listing/${slug}/item/${i.id}`} priority={n < 3} />
          ))}
        </div>
      )}
      {list.length > SHOWN && !all && (
        <button type="button" onClick={() => setAll(true)} className="press mt-7 inline-flex h-11 items-center rounded-full border border-navy/15 px-5 text-[14.5px] font-semibold text-navy hover:border-navy/35">
          See all {list.length} {k.many}
        </button>
      )}
    </section>
  );
}
