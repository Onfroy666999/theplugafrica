import type { Metadata } from "next";
import { AccountShell } from "@/components/account/AccountShell";
import { FloatingConcierge, Footer, Header } from "@/components/market/Sections";
import { accountCounts } from "@/lib/account-data";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/users";
import { signOut } from "../actions";

export const metadata: Metadata = { title: "Your account — The Plug Africa", robots: { index: false, follow: false } };

/** The signed-in visitor's area (issue #136, layout E): side menu + section. */
export default async function MemberLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("/account");
  const [n, business] = await Promise.all([accountCounts(user), db.business.findUnique({ where: { ownerId: user.id }, select: { id: true } })]);
  return (
    <div className="min-h-screen bg-cream text-navy">
      <Header />
      <AccountShell
        person={{ name: user.name || user.email, sub: user.lastSignInWith === "google" ? "Signed in with Google" : "Signed in with an email code" }}
        nav={[
          { href: "/account", label: "Overview" },
          { href: "/account/requests", label: "Requests", badge: n.requests },
          { href: "/account/saved", label: "Saved businesses", badge: n.saved },
          { href: "/account/payments", label: "Payments", badge: n.due ? `${n.due} due` : undefined, tone: "alert" },
          { href: "/account/membership", label: "Concierge membership" },
          { href: "/account/profile", label: "Profile & sign-in" },
          // Business owners (#154): their business area.
          ...(business ? [{ href: "/business", label: "Your business" }] : []),
        ]}
        footer={
          <form action={signOut}>
            <button type="submit" className="press h-11 w-full rounded-full border border-line bg-white px-5 text-[14.5px] font-semibold text-navy hover:border-navy/30">
              Sign out
            </button>
          </form>
        }
      >
        {children}
      </AccountShell>
      <Footer />
      <FloatingConcierge />
    </div>
  );
}
