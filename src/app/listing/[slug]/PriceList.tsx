"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useState } from "react";
import { choosePrice, useChosenPrice } from "@/lib/price-choice";
import { groupItems, priceText, type PriceItemView } from "@/lib/prices";
import { SPRING } from "@/lib/motion";

const SHOWN = 6;

/** A listing's price list (issue #175, canvas board K): sections as tabs, "Most asked for", and Choose. */
export function PriceList({ items }: { items: PriceItemView[] }) {
  const groups = groupItems(items);
  const [tab, setTab] = useState(0);
  const [all, setAll] = useState(false);
  const chosen = useChosenPrice();
  const id = useId();
  const reduce = useReducedMotion();
  useEffect(() => () => choosePrice(null), []);
  const g = groups.at(tab) ?? groups[0];
  const shown = all ? g.items : g.items.slice(0, SHOWN);

  return (
    <div>
      {groups.length > 1 && (
        <div role="tablist" aria-label="Price list" className="flex gap-1 overflow-x-auto border-b border-navy/10 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {groups.map((x, i) => (
            <button
              key={x.name}
              type="button"
              role="tab"
              aria-selected={i === tab}
              onClick={() => {
                setTab(i);
                setAll(false);
              }}
              className={`press relative h-11 shrink-0 px-3.5 text-[14.5px] ${i === tab ? "font-semibold text-navy" : "font-medium text-navy/60 hover:text-navy"}`}
            >
              {x.name}
              {i === tab && <motion.span layoutId={reduce ? undefined : `price-tab-${id}`} transition={SPRING} className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-navy" />}
            </button>
          ))}
        </div>
      )}
      <ul role={groups.length > 1 ? "tabpanel" : undefined} className="divide-y divide-navy/10 border-b border-navy/10">
        {shown.map((i) => {
          const p = priceText(i);
          const on = chosen?.id === i.id;
          const quote = p.amount === "Quote";
          return (
            <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-navy">
                  {i.name}
                  {i.popular && <span className="rounded-md bg-gold/15 px-2 py-0.5 text-[12px] font-semibold text-gold-ink">Most asked for</span>}
                </p>
                {(i.duration || i.note) && <p className="mt-1 text-[13.5px] text-navy/60">{[i.duration, i.note].filter(Boolean).join(" · ")}</p>}
              </div>
              <p className={`text-right whitespace-nowrap ${quote ? "text-[14.5px] font-semibold text-navy/60" : "text-[16px] font-bold text-navy"}`}>
                {p.lead && <span className="text-[13.5px] font-normal text-navy/55">{p.lead}</span>}
                {p.amount}
                {p.suffix && <span className="text-[13.5px] font-normal text-navy/55">{p.suffix}</span>}
              </p>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => choosePrice(on ? null : { id: i.id, name: i.name, price: `${p.lead}${p.amount}${p.suffix}`, duration: i.duration })}
                className={`press col-span-2 flex h-10 items-center justify-center gap-1.5 rounded-full px-4 text-[13.5px] font-semibold sm:col-span-1 ${on ? "bg-navy text-white" : "border border-navy/15 text-navy hover:border-navy/35"}`}
              >
                {on && (
                  <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
                    <path fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                )}
                {on ? "Chosen" : quote ? "Ask" : "Choose"}
              </button>
            </li>
          );
        })}
      </ul>
      {g.items.length > SHOWN && !all && (
        <button type="button" onClick={() => setAll(true)} className="press mt-3 h-10 rounded-full px-1 text-[14px] font-semibold text-navy underline-offset-4 hover:underline">
          See all {g.items.length} prices
        </button>
      )}
    </div>
  );
}
