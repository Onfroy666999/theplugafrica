import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer, Header } from "@/components/market/Sections";
import { LinkButton } from "@/components/ui/Button";
import { db } from "@/lib/db";
import { dealRef, payUrl } from "@/lib/fee-server";
import { percentLabel } from "@/lib/fees";
import { formatGhs } from "@/lib/membership-plan";
import { DealResponse } from "./DealResponse";
import { PayDealButton } from "./PayDealButton";
import { verifyTransaction } from "@/lib/paystack";
import { canPayDeal, confirmDealPayment } from "@/lib/split-payments";

export const metadata: Metadata = { title: "Your deal — The Plug Africa", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * The link in a customer's thank-you email (issue #144): the deal's summary and what it cost them, then "Yes, this is
 * right" (and a review) or "Something's not right" (a report only The Plug sees). No account needed: the token is
 * the proof.
 */
export default async function DealPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ issue?: string; reference?: string; trxref?: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{32}$/.test(token)) notFound();
  const deal = await db.conciergeDeal.findUnique({
    where: { customerToken: token },
    include: {
      fees: { where: { party: "customer", status: { in: ["due", "paid"] } } },
      request: { select: { ref: true } },
      enquiry: { select: { ref: true } },
      business: { select: { isExample: true, splitEnabled: true, payoutSubaccount: true, status: true } },
    },
  });
  if (!deal) notFound();
  // Back from paying through The Plug (#167): checked with Paystack, never trusted from the address.
  const sp = await searchParams;
  const reference = String(sp.reference ?? sp.trxref ?? "").slice(0, 100);
  const justPaid = reference && !deal.paidViaPlugAt ? (await confirmDealPayment(await verifyTransaction(reference))) === "paid" : false;
  const paidVia = justPaid ? new Date() : deal.paidViaPlugAt;
  const ref = dealRef(deal);
  const fee = deal.fees[0];
  const reviewed = Boolean(await db.review.findUnique({ where: { ref }, select: { id: true } }));
  const canReview = Boolean(deal.businessId && !deal.business?.isExample);

  const rows: [string, string][] = [
    ["Business", deal.businessName],
    ["For", deal.description],
    ["Agreed price", `${formatGhs(deal.valuePesewas)}, paid directly to ${deal.businessName}`],
    ["The Plug's fee to you", fee ? `${formatGhs(fee.amountPesewas)} (${percentLabel(deal.customerRate)}${fee.status === "paid" ? ", paid" : ", due"})` : "None"],
    ["What it cost you in total", formatGhs(deal.valuePesewas + (fee?.amountPesewas ?? 0))],
    ["How it was arranged", deal.kind === "direct" ? "You contacted the business through The Plug" : "Through The Plug concierge"],
    ["Your reference", ref],
  ];

  return (
    <main className="min-h-screen bg-cream text-navy">
      <Header />
      <section className="mx-auto max-w-[640px] px-5 pt-10 pb-24 md:pt-16">
        <p className="text-[13px] font-semibold tracking-[0.14em] text-gold-ink uppercase">Your deal</p>
        <h1 className="mt-3 font-heading text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] md:text-[38px]">
          Thank you for working with The Plug Africa
        </h1>
        <p className="mt-3 text-[15.5px] leading-relaxed text-navy/65">
          {deal.customerName ? `${deal.customerName.split(" ")[0]}, here` : "Here"}&apos;s a summary of your deal. Please check it&apos;s right: it helps us keep every business on The Plug honest.
        </p>

        <dl className="mt-7 divide-y divide-line rounded-panel border border-line bg-white px-6">
          {rows.map(([k, v]) => (
            <div key={k} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-4">
              <dt className="text-[14.5px] text-navy/65">{k}</dt>
              <dd className={`text-right text-[15px] font-semibold ${k === "Your reference" ? "font-mono tracking-wide" : ""}`}>{v}</dd>
            </div>
          ))}
        </dl>
        {paidVia ? (
          <p role="status" className="mt-4 rounded-panel border border-ok/30 bg-ok-soft px-6 py-5 text-[15px] font-medium text-ok">
            Paid through The Plug: {formatGhs(deal.paidPesewas ?? deal.valuePesewas)}. Paystack emails your receipt and pays {deal.businessName} directly.
          </p>
        ) : (
          reference && (
            <p role="status" className="mt-4 rounded-panel border border-line bg-white px-6 py-5 text-[15px] text-navy/70">
              We haven&apos;t received the payment yet. If you completed it, it can take a minute: refresh this page shortly.
            </p>
          )
        )}
        {!paidVia && canPayDeal(deal) && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-white px-6 py-5">
            <p className="max-w-[340px] text-[14.5px] text-navy/70">
              Pay {deal.businessName} the agreed price here, by card or mobile money. Paystack pays them directly; it costs you nothing extra.
            </p>
            <PayDealButton token={token} label={`Pay ${formatGhs(deal.valuePesewas)}`} />
          </div>
        )}
        {fee?.status === "due" && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-ember/30 bg-white px-6 py-5">
            <p className="text-[15px]">
              The Plug&apos;s fee of <strong>{formatGhs(fee.amountPesewas)}</strong> is due.
            </p>
            <LinkButton href={payUrl(fee.token)}>Pay {formatGhs(fee.amountPesewas)}</LinkButton>
          </div>
        )}

        <DealResponse
          token={token}
          status={deal.customerStatus}
          startWithIssue={sp.issue === "1"}
          canReview={canReview && !reviewed}
          reviewed={reviewed}
          business={deal.businessName}
          name={deal.customerName ?? ""}
        />
      </section>
      <Footer />
    </main>
  );
}
