"use client";

import { useState } from "react";
import { Segmented } from "@/components/ui/Segmented";
import type { CardListing } from "@/lib/listings";
import { itemKind, type ItemHit } from "@/lib/sale-items";
import { ExploreClient } from "../../ExploreClient";
import { ItemsExplore } from "../../ItemsExplore";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * A service page's results (issue #187). Where the service sells items one by one (cars under Vehicles for sale), people
 * browse the items from every seller first, and can switch to the sellers. Other services list businesses as before.
 */
export function ServiceBrowse({ kind, items, listings, lockCity, place }: { kind: string | null; items: ItemHit[]; listings: CardListing[]; lockCity: boolean; place?: string }) {
  const k = kind ? itemKind(kind) : undefined;
  const [view, setView] = useState<"items" | "sellers">("items");
  if (!k || !items.length) return <ExploreClient listings={listings} embedded lockCity={lockCity} />;
  return (
    <div>
      <Segmented
        label="Show"
        className="mb-5 max-w-[380px]"
        options={[
          { value: "items", label: `${cap(k.many)} · ${items.length}` },
          { value: "sellers", label: `${k.sellers} · ${listings.length}` },
        ]}
        value={view}
        onChange={(v) => setView(v === "sellers" ? "sellers" : "items")}
      />
      {view === "items" ? <ItemsExplore kind={k.key} items={items} place={place} /> : <ExploreClient listings={listings} embedded lockCity={lockCity} />}
    </div>
  );
}
