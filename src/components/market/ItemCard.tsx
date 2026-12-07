import Image from "next/image";
import Link from "next/link";
import { ghs } from "@/lib/prices";
import { arrivalLabel, itemBadges, itemSpecs, type ItemHit, type SaleItemView } from "@/lib/sale-items";
import { Shield } from "./Icons";

/**
 * One item for sale (issue #183, canvas board J): photo with its condition, price, title, specs and papers.
 * `seller`: where items from many sellers are listed together (#187), who sells it and where.
 */
export function ItemCard({ i, href, compact = false, priority = false, seller }: { i: SaleItemView; href: string; compact?: boolean; priority?: boolean; seller?: ItemHit["seller"] }) {
  const arriving = arrivalLabel(i);
  const badges = itemBadges(i);
  return (
    <Link href={href} className="group block rounded-card focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-navy">
      <div className="media-zoom relative aspect-[4/3] overflow-hidden rounded-card bg-navy/[0.05]">
        {i.images[0] ? (
          <Image src={i.images[0]} alt={i.title} fill priority={priority} sizes={compact ? "200px" : "(min-width:1280px) 260px, (min-width:640px) 45vw, 100vw"} className="object-cover" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-navy/35">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <rect x="3" y="7" width="18" height="13" rx="2" />
              <path d="M8 7l2-3h4l2 3" />
              <circle cx="12" cy="13.5" r="3.5" />
            </svg>
          </span>
        )}
        {!compact && i.details.condition && <span className="absolute top-2.5 left-2.5 rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-navy">{String(i.details.condition)}</span>}
        {arriving && <span className="absolute top-2.5 right-2.5 rounded-full bg-warn-soft px-2.5 py-1 text-[12px] font-semibold text-warn">{arriving}</span>}
        {!compact && i.images.length > 1 && <span className="absolute right-2.5 bottom-2.5 rounded-full bg-navy/80 px-2.5 py-1 text-[12px] font-semibold text-white">{i.images.length} photos</span>}
      </div>
      <div className={compact ? "mt-2" : "mt-3"}>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className={`font-heading font-extrabold tracking-[-0.01em] text-navy ${compact ? "text-[16px]" : "text-[21px]"}`}>{ghs(i.pricePesewas)}</span>
          {i.wasPesewas && !compact && <span className="text-[13px] text-navy/50 line-through">{ghs(i.wasPesewas)}</span>}
        </p>
        <p className={`font-semibold text-navy group-hover:underline group-hover:underline-offset-4 ${compact ? "mt-0.5 truncate text-[13.5px]" : "mt-1 text-[15px]"}`}>{i.title}</p>
        {!compact && (
          <>
            <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-navy/65">
              {itemSpecs(i).map((s) => (
                <span key={s}>{s}</span>
              ))}
            </p>
            {badges.length > 0 && (
              <p className="mt-2 flex flex-wrap gap-1.5 text-[12.5px]">
                {badges.map((b) => (
                  <span key={b.label} className={`rounded-md px-2 py-0.5 font-semibold ${b.tone === "ok" ? "bg-ok-soft text-ok" : "bg-navy/[0.05] text-navy/70"}`}>
                    {b.label}
                  </span>
                ))}
              </p>
            )}
          </>
        )}
        {seller && (
          <p className="mt-2.5 flex items-center gap-1.5 text-[13px] text-navy/60">
            {seller.status === "verified" && <Shield className="h-4 w-4 shrink-0 text-ok" />}
            <span className="truncate">
              <span className={seller.status === "verified" ? "font-semibold text-ok" : "font-medium text-navy/75"}>{seller.name}</span> · {seller.area}, {seller.city}
            </span>
          </p>
        )}
      </div>
    </Link>
  );
}
