import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer, Header } from "@/components/market/Sections";
import { db } from "@/lib/db";
import { FollowUpForm } from "./FollowUpForm";

export const metadata: Metadata = { title: "Did you go ahead? — The Plug Africa", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * "Did you go ahead?" (issue #163), from the follow-up email a few days after someone contacted a business directly.
 * Yes + the price records the deal (the business confirms it). No account needed: the token is the proof.
 */
export default async function FollowUpPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ answer?: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{32}$/.test(token)) notFound();
  const e = await db.enquiry.findUnique({
    where: { followUpToken: token },
    select: { ref: true, name: true, followUpAnswer: true, business: { select: { name: true } }, _count: { select: { deals: true } } },
  });
  if (!e?.business) notFound();
  const { answer } = await searchParams;
  const done = e._count.deals > 0 || e.followUpAnswer === "yes";

  return (
    <main className="min-h-screen bg-cream text-navy">
      <Header />
      <section className="mx-auto max-w-[640px] px-5 pt-10 pb-24 md:pt-16">
        <p className="text-[13px] font-semibold tracking-[0.14em] text-gold-ink uppercase">
          Your contact <span className="font-mono normal-case tracking-normal">{e.ref}</span>
        </p>
        <h1 className="mt-3 font-heading text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] md:text-[38px]">Did you go ahead with {e.business.name}?</h1>
        <p className="mt-3 text-[15.5px] leading-relaxed text-navy/65">
          {e.name ? `${e.name.split(" ")[0]}, you` : "You"} contacted {e.business.name} through The Plug. Telling us costs you nothing: you pay the business directly, never The Plug.
        </p>
        {done ? (
          <p className="mt-8 rounded-panel border border-line bg-white p-6 text-[15px] text-navy/70">Thank you: this deal is already recorded. We&apos;ll email you a link to review {e.business.name} once it&apos;s confirmed.</p>
        ) : (
          <FollowUpForm token={token} business={e.business.name} startWithYes={answer === "yes"} />
        )}
      </section>
      <Footer />
    </main>
  );
}
