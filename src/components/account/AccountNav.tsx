"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { SPRING } from "@/lib/motion";

export type AccountNavItem = { href: string; label: string; badge?: string | number; tone?: "alert" };

/** The account's side menu: a list on desktop, a swipeable row of tabs on phones. The current page is highlighted. */
export function AccountNav({ items }: { items: AccountNavItem[] }) {
  const path = usePathname();
  const reduce = useReducedMotion();
  // The longest matching address wins, so /account (the overview) isn't highlighted on /account/requests.
  const current = items.filter((i) => path === i.href || path.startsWith(`${i.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
  return (
    <nav
      aria-label="Account"
      className="flex gap-1 overflow-x-auto rounded-panel border border-line bg-white p-2 [scrollbar-width:none] lg:flex-col [&::-webkit-scrollbar]:hidden"
    >
      {items.map((i) => {
        const on = i === current;
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={on ? "page" : undefined}
            className={`press relative flex h-11 shrink-0 items-center justify-between gap-3 rounded-field px-3.5 text-[15px] ${on ? "font-semibold text-navy" : "text-navy/75 hover:text-navy"}`}
          >
            {on && <motion.span layoutId={reduce ? undefined : "account-nav"} transition={SPRING} className="absolute inset-0 rounded-field bg-navy/[0.06]" />}
            <span className="relative">{i.label}</span>
            {i.badge !== undefined && i.badge !== 0 && (
              <span className={`relative rounded-full px-2 py-0.5 text-[12px] font-semibold ${i.tone === "alert" ? "bg-ember-soft text-ember" : "text-navy/65"}`}>{i.badge}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
