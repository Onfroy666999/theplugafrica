import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Footer, Header } from "@/components/market/Sections";
import { googleEnabled } from "@/lib/google";
import { MEMBERSHIP_USD } from "@/lib/membership-plan";
import { safeNext } from "@/lib/signin-code";
import { getUser } from "@/lib/users";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = {
  title: "Sign in — The Plug Africa",
  description: "Sign in to see your requests and saved businesses.",
  robots: { index: false, follow: false },
};

const BENEFITS = [
  { icon: "check", title: "Track every request", body: "Concierge requests and messages to businesses, with their reference codes and progress." },
  { icon: "heart", title: "Save businesses", body: "Keep a shortlist of the places and people you're considering." },
  { icon: "star", title: "Join the concierge membership", body: `Priority with the concierge for $${MEMBERSHIP_USD} a month. Optional, cancel any time.` },
] as const;

/** Sign in (issue #136, layout C): the form on the left, what an account gives you on the right. */
export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  if (await getUser()) redirect(next);
  const google = googleEnabled() ? `/account/google?next=${encodeURIComponent(next)}` : null;
  const failed = sp.error === "google" ? "Google sign-in didn't finish. Try again, or use a code by email." : null;

  return (
    <main className="min-h-screen bg-white text-navy">
      <Header />
      <section className="mx-auto grid max-w-[1180px] items-center gap-10 px-5 pt-10 pb-20 md:px-8 md:pt-16 lg:grid-cols-2 lg:gap-16">
        <div className="w-full max-w-[440px]">
          <SignInForm next={next} google={google} failed={failed} />
          <p className="mt-5 text-[13px] leading-relaxed text-navy/65">
            By continuing you agree to our <Link href="/terms" className="font-medium text-navy underline-offset-4 hover:underline">Terms</Link> and{" "}
            <Link href="/privacy" className="font-medium text-navy underline-offset-4 hover:underline">Privacy policy</Link>.
          </p>
        </div>

        <aside className="rounded-hero border border-line bg-cream p-7 md:p-10">
          <h2 className="font-heading text-[20px] font-bold">With an account you can</h2>
          <ul className="mt-6 space-y-6">
            {BENEFITS.map((b) => (
              <li key={b.title} className="flex gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-field border border-line bg-white">
                  <BenefitIcon name={b.icon} />
                </span>
                <span>
                  <span className="block text-[15.5px] font-semibold">{b.title}</span>
                  <span className="mt-1 block text-[14px] leading-relaxed text-navy/65">{b.body}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-7 border-t border-line pt-5 text-[14px] text-navy/65">
            Run a business? <Link href="/businesses" className="font-semibold text-navy underline-offset-4 hover:underline">List it on The Plug</Link>
          </p>
        </aside>
      </section>
      <Footer />
    </main>
  );
}

function BenefitIcon({ name }: { name: "check" | "heart" | "star" }) {
  const common = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (name === "check")
    return (
      <svg {...common} stroke="currentColor" className="text-navy">
        <path d="M9 11l3 3 8-8" />
        <path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9" />
      </svg>
    );
  if (name === "heart")
    return (
      <svg {...common} stroke="currentColor" className="text-navy">
        <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" />
      </svg>
    );
  return (
    <svg {...common} stroke="currentColor" className="text-gold">
      <path d="M12 2l3 6.5 7 .9-5.1 4.8 1.3 7-6.2-3.4-6.2 3.4 1.3-7L2 9.4l7-.9z" />
    </svg>
  );
}
