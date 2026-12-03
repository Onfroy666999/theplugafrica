"use client";

import { motion, useReducedMotion } from "motion/react";
import { useId, useState } from "react";
import type { DetailField, Details } from "@/lib/category-details";
import type { Hours } from "@/lib/hours";
import { SPRING } from "@/lib/motion";
import { DetailsEditor } from "./DetailsEditor";
import { PracticalEditor } from "./PracticalEditor";
import { PriceListEditor, type EditableItem } from "./PriceListEditor";

// "Prices & details" (issue #175): the three editors under one set of tabs. The business uses it on its dashboard;
// the team uses the same screen in the admin, with save actions bound to that business.

type Saver = (data: unknown) => Promise<{ ok: true } | { ok: false; error: string }>;

export type ExtrasData = {
  items: EditableItem[];
  fields: DetailField[];
  details: Details;
  practical: { hours: Hours; payments: string[]; areas: string; sinceYear: string };
};

const TABS = [
  { key: "prices", label: "Price list" },
  { key: "details", label: "About the business" },
  { key: "practical", label: "Hours & payment" },
] as const;

export function ListingExtras({ data, save, readOnly = false }: { data: ExtrasData; save: { prices: Saver; details: Saver; practical: Saver }; readOnly?: boolean }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("prices");
  const id = useId();
  const reduce = useReducedMotion();
  const count = { prices: data.items.length, details: Object.keys(data.details).length, practical: null as number | null };

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Prices and details" className="flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TABS.map((t) => {
          const on = t.key === tab;
          const n = count[t.key];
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
        {tab === "details" && <DetailsEditor fields={data.fields} initial={data.details} save={save.details} readOnly={readOnly} />}
        {tab === "practical" && <PracticalEditor initial={data.practical} save={save.practical} readOnly={readOnly} />}
      </div>
    </div>
  );
}
