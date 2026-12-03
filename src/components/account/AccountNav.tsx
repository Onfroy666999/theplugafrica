"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { SPRING } from "@/lib/motion";

/** One menu entry. `group` starts a small heading above it in the sidebar (e.g. "Money"); phones show no headings. */
export type AccountNavItem = { href: string; label: string; badge?: string | number; tone?: "alert"; group?: string };

/** The account's menu: a full-height list in the sidebar on desktop, a swipeable row of tabs on phones. */
export function AccountNav({ items }: { items: AccountNavItem[] }) {
  const path = usePathname();
  const reduce = useReducedMotion();
  // The longest matching address wins, so /account (the overview) isn't highlighted on /account/requests.
  const current = items.filter((i) => path === i.href || path.startsWith(`${i.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
  return (
    <nav
      aria-label="Account"
      className="flex gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none] lg:flex-1 lg:flex-col lg:gap-0.5 lg:overflow-x-visible lg:overflow-y-auto lg:px-3 lg:py-4 [&::-webkit-scrollbar]:hidden"
    >
      {items.map((i, n) => {
        const on = i === current;
        return (
          <div key={i.href} className="contents">
            {i.group && (
              <p className={`hidden px-3.5 pb-1.5 text-[11.5px] font-semibold tracking-[0.08em] text-navy/55 uppercase lg:block ${n === 0 ? "" : "pt-4"}`}>{i.group}</p>
            )}
            <Link
              href={i.href}
              aria-current={on ? "page" : undefined}
              className={`press relative flex h-10 shrink-0 items-center justify-between gap-3 rounded-field px-3.5 text-[14.5px] ${on ? "font-semibold text-navy" : "text-navy/75 hover:bg-navy/[0.03] hover:text-navy"}`}
            >
              {on && <motion.span layoutId={reduce ? undefined : "account-nav"} transition={SPRING} className="absolute inset-0 rounded-field bg-navy/[0.07]" />}
              <span className="relative whitespace-nowrap">{i.label}</span>
              {i.badge !== undefined && i.badge !== 0 && (
                <span className={`relative rounded-full px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap ${i.tone === "alert" ? "bg-ember-soft text-ember" : "text-navy/65"}`}>{i.badge}</span>
              )}
            </Link>
          </div>
        );
      })}
    </nav>
  );
}
