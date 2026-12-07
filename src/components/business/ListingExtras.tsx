"use client";

import { motion, useReducedMotion } from "motion/react";
import { useId, useState } from "react";
import type { DetailField, Details } from "@/lib/category-details";
import type { Hours } from "@/lib/hours";
import { SPRING } from "@/lib/motion";
import { DetailsEditor } from "./DetailsEditor";
import { PracticalEditor } from "./PracticalEditor";
import { PriceListEditor, type EditableItem } from "./PriceListEditor";
import { ItemsEditor, type ItemActions } from "./ItemsEditor";
import { itemKind, type SaleItemView } from "@/lib/sale-items";

// "Prices & details" (issue #175): the three editors under one set of tabs. The business uses it on its dashboard;
// the team uses the same screen in the admin, with save actions bound to that business.

type Saver = (data: unknown) => Promise<{ ok: true } | { ok: false; error: string }>;

export type ExtrasData = {
  items: EditableItem[];
  fields: DetailField[];
  details: Details;
  practical: { hours: Hours; payments: string[]; areas: string; sinceYear: string };
  /** Items for sale (issues #183, #187): one entry per kind the business sells (cars: the Vehicles for sale service). */
  sale?: { kind: string; items: SaleItemView[] }[];
};

type TabKey = "prices" | "details" | "practical" | `sale:${string}`;

export function ListingExtras({ data, save, readOnly = false }: { data: ExtrasData; save: { prices: Saver; details: Saver; practical: Saver; items?: ItemActions }; readOnly?: boolean }) {
  const sale = save.items ? (data.sale ?? []) : [];
  const TABS: { key: TabKey; label: string; count: number | null }[] = [
    { key: "prices", label: "Price list", count: data.items.length },
    ...sale.map((s) => ({ key: `sale:${s.kind}` as const, label: itemKind(s.kind)?.title ?? "For sale", count: s.items.filter((i) => i.status !== "sold").length })),
    { key: "details", label: "About the business", count: Object.keys(data.details).length },
    { key: "practical", label: "Hours & payment", count: null },
  ];
  // A seller comes here mostly for its items.
  const [tab, setTab] = useState<TabKey>(sale.length ? `sale:${sale[0].kind}` : "prices");
  const id = useId();
  const reduce = useReducedMotion();
  const selling = sale.find((s) => `sale:${s.kind}` === tab);

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Prices and details" className="flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TABS.map((t) => {
          const on = t.key === tab;
          const n = t.count;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setTab(t.key)}
              className={`press relative h-12 shrink-0 px-4 text-[14.5px] ${on ? "font-semibold text-navy" : "font-medium text-navy/60 hover:text-navy"}`}
            >
              {t.label}
              {n ? <span className="ml-1.5 text-navy/45">{n}</span> : null}
              {on && <motion.span layoutId={reduce ? undefined : `extras-tab-${id}`} transition={SPRING} className="absolute inset-x-3 -bottom-px h-[2px] rounded-full bg-navy" />}
            </button>
          );
        })}
      </div>
      <div role="tabpanel">
        {tab === "prices" && <PriceListEditor initial={data.items} save={save.prices} readOnly={readOnly} />}
        {selling && <ItemsEditor key={selling.kind} kind={selling.kind} items={selling.items} actions={save.items!} readOnly={readOnly} />}
        {tab === "details" && <DetailsEditor fields={data.fields} initial={data.details} save={save.details} readOnly={readOnly} />}
        {tab === "practical" && <PracticalEditor initial={data.practical} save={save.practical} readOnly={readOnly} />}
      </div>
    </div>
  );
}
