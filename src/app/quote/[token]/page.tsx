import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer, Header } from "@/components/market/Sections";
import { LinkButton } from "@/components/ui/Button";
import { db } from "@/lib/db";
import { dealUrl } from "@/lib/fee-server";
import { formatGhs } from "@/lib/membership-plan";
import { QuoteResponse } from "./QuoteResponse";

export const metadata: Metadata = { title: "Your quote — The Plug Africa", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Accra" });

/**
 * A quote from a business (issue #162), opened from the customer's email: what it's for, the price, and accept or
 * decline. Accepting records the deal with The Plug. No account needed: the token is the proof.
 */
export default async function QuotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{32}$/.test(token)) notFound();
  const q = await db.quote.findUnique({
    where: { token },
    include: { business: { select: { name: true, slug: true, status: true } }, enquiry: { select: { ref: true, name: true } }, deal: { select: { customerToken: true } } },
  });
  if (!q) notFound();
  const expired = q.status === "expired" || (q.status === "sent" && q.validUntil < new Date());
  const listed = ["in_review", "verified"].includes(q.business.status);

  const rows: [string, string][] = [
    ["Business", q.business.name],
    ["For", q.description],
    ...(q.details ? ([["Details", q.details]] as [string, string][]) : []),
    ["Price", `${formatGhs(q.pricePesewas)}, paid directly to ${q.business.name}`],
    ["The Plug's fee to you", "None"],
    ["Valid until", longDate.format(q.validUntil)],
    ["Quote", q.ref],
    ["Your reference", q.enquiry.ref],
  ];

  return (
    <main className="min-h-screen bg-cream text-navy">
      <Header />
      <section className="mx-auto max-w-[640px] px-5 pt-10 pb-24 md:pt-16">
        <p className="text-[13px] font-semibold tracking-[0.14em] text-gold-ink uppercase">Your quote</p>
        <h1 className="mt-3 font-heading text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] md:text-[38px]">A quote from {q.business.name}</h1>
        <p className="mt-3 text-[15.5px] leading-relaxed text-navy/65">
          {q.enquiry.name ? `${q.enquiry.name.split(" ")[0]}, you` : "You"} contacted {q.business.name} through The Plug. Accept the quote here and we&apos;ll keep a record of what you
          agreed, so you can review them later or tell us if anything goes wrong.
        </p>

        <dl className="mt-7 divide-y divide-line rounded-panel border border-line bg-white px-6">
          {rows.map(([k, v]) => (
            <div key={k} className="grid gap-1 py-3.5 sm:grid-cols-[170px_1fr] sm:gap-4">
              <dt className="text-[14px] text-navy/60">{k}</dt>
              <dd className={`text-[15px] whitespace-pre-line ${k === "Price" ? "font-semibold" : ""} ${k === "Quote" || k === "Your reference" ? "font-mono" : ""}`}>{v}</dd>
            </div>
          ))}
        </dl>

        {q.status === "accepted" ? (
          <div className="mt-8 rounded-panel border border-line bg-white p-6">
            <h2 className="font-heading text-[20px] font-bold">You accepted this quote</h2>
            <p className="mt-1.5 text-[14.5px] text-navy/65">The deal is recorded. Pay {q.business.name} directly, as you agree with them.</p>
            {q.deal?.customerToken && (
              <div className="mt-5">
                <LinkButton href={dealUrl(q.deal.customerToken)} variant="secondary">
                  See your deal
                </LinkButton>
              </div>
            )}
          </div>
        ) : q.status === "declined" ? (
          <p className="mt-8 rounded-panel border border-line bg-white p-6 text-[15px] text-navy/70">You declined this quote. {q.business.name} can send you a new one.</p>
        ) : q.status === "withdrawn" ? (
          <p className="mt-8 rounded-panel border border-line bg-white p-6 text-[15px] text-navy/70">{q.business.name} replaced this quote with a newer one. Check your email for it.</p>
        ) : expired || !listed ? (
          <p className="mt-8 rounded-panel border border-line bg-white p-6 text-[15px] text-navy/70">
            {expired ? `This quote expired on ${longDate.format(q.validUntil)}. Ask ${q.business.name} for a new one.` : `${q.business.name} isn't listed on The Plug at the moment, so this quote can't be accepted here.`}
          </p>
        ) : (
          <QuoteResponse token={token} business={q.business.name} price={formatGhs(q.pricePesewas)} />
        )}
      </section>
      <Footer />
    </main>
  );
}
