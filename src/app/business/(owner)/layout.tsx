import type { Metadata } from "next";
import { AccountShell, type AccountNavItem } from "@/components/account/AccountShell";
import { Footer, Header } from "@/components/market/Sections";
import { stopViewAs } from "@/app/admin/actions";
import { businessBadges } from "@/lib/business-dashboard";
import { requireOwner } from "@/lib/business-owner";
import { find, BUSINESS_STATUS } from "@/lib/status";
import { kindsForBusiness } from "@/lib/sale-items-server";

export const metadata: Metadata = { title: "Your business — The Plug Africa", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * The business owner's area (#154, #156), in the same side-menu frame as the customer account (layouts E and G).
 * Getting listed until the listing is on the site; then the dashboard: leads, deals, fees and reviews.
 */
export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const { business, viewer } = await requireOwner("/business");
  const live = business.status === "verified";
  const listed = live || business.status === "in_review";
  const [badges, sells] = await Promise.all([listed ? businessBadges(business.id) : { newLeads: 0, feesDue: 0, toConfirm: 0 }, kindsForBusiness(business.id)]);
  const pricesLabel = sells.length ? "Prices & items" : "Prices & details";
  const nav: AccountNavItem[] = listed
    ? [
        { href: "/business", label: "Overview", group: "Business" },
        { href: "/business/leads", label: "Leads & requests", badge: badges.newLeads ? `${badges.newLeads} new` : undefined },
        { href: "/business/deals", label: "Deals & sales", badge: badges.toConfirm ? `${badges.toConfirm} to confirm` : undefined, tone: badges.toConfirm ? "alert" : undefined },
        { href: "/business/reviews", label: "Reviews", badge: business.reviewCount || undefined },
        { href: "/business/fees", group: "Money", label: "Fees & payments", badge: badges.feesDue ? `${badges.feesDue} due` : undefined, tone: badges.feesDue ? "alert" : undefined },
        { href: "/business/listing", label: "Your listing & photos", group: "Your listing" },
        { href: "/business/prices", label: pricesLabel },
        { href: "/business/checks", label: "Agreement & checks" },
        { href: "/business/settings", label: "Settings" },
      ]
    : [
        { href: "/business", label: "Getting listed" },
        { href: "/business/listing", label: "Your listing & photos" },
        { href: "/business/prices", label: pricesLabel },
        { href: "/business/checks", label: "Agreement & checks" },
      ];
  if (!viewer) nav.push({ href: "/account", label: "Your personal account", group: listed ? "You" : undefined });

  return (
    <div className="min-h-screen bg-cream text-navy">
      {viewer && (
        <form action={stopViewAs} className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-navy px-4 py-2.5 text-center text-[14px] text-white">
          <span>
            You&apos;re viewing <strong>{business.name}</strong> as The Plug team. The business sees the same pages; nothing can be changed here.
          </span>
          <button type="submit" className="press font-semibold text-gold-light underline-offset-4 hover:underline">
            Back to the admin
          </button>
        </form>
      )}
      <Header />
      <AccountShell
        person={{ name: business.name, sub: live ? "Verified on The Plug" : `${find(BUSINESS_STATUS, business.status).label}${listed ? "" : " · getting listed"}` }}
        nav={nav}
      >
        {children}
      </AccountShell>
      <Footer />
    </div>
  );
}
