import type { Metadata } from "next";
import { AccountShell } from "@/components/account/AccountShell";
import { Footer, Header } from "@/components/market/Sections";
import { requireOwner } from "@/lib/business-owner";
import { find, BUSINESS_STATUS } from "@/lib/status";

export const metadata: Metadata = { title: "Your business — The Plug Africa", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** The business owner's area (issue #154), in the same side-menu frame as the customer account (layout E/G). */
export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const { business } = await requireOwner("/business");
  const live = business.status === "verified";
  return (
    <div className="min-h-screen bg-cream text-navy">
      <Header />
      <AccountShell
        person={{ name: business.name, sub: live ? "Verified on The Plug" : `${find(BUSINESS_STATUS, business.status).label} · getting listed` }}
        nav={[
          { href: "/business", label: live ? "Overview" : "Getting listed" },
          { href: "/business/listing", label: "Your listing & photos" },
          { href: "/business/checks", label: "Agreement & checks" },
          { href: "/account", label: "Your personal account" },
        ]}
      >
        {children}
      </AccountShell>
      <Footer />
    </div>
  );
}
