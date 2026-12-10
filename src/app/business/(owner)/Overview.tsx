import Link from "next/link";
import { AccountPanel } from "@/components/account/AccountShell";
import { ReviewTagList } from "@/components/market/ReviewTags";
import { LinkButton } from "@/components/ui/Button";
import { businessOverview } from "@/lib/business-dashboard";
import { onboarding, type OwnedBusiness } from "@/lib/business-owner";
import { describeListingFee, listingFeePaid } from "@/lib/listing-fee";
import { formatGhs } from "@/lib/membership-plan";
import { viewsSummary } from "@/lib/listing-views";
import { listingFeeReady, listingPlanCode, planPrice } from "@/lib/paystack";
import { reviewTagLabels } from "@/lib/review-tags";
import { dateFmt, PageTitle, SalesChart, Stars, StatTile } from "./parts";

function greeting(now = new Date()) {
  const h = now.getUTCHours(); // Accra is UTC all year
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function waited(since: Date, now = new Date()) {
  const hours = Math.floor((now.getTime() - since.getTime()) / 3_600_000);
  return hours < 1 ? "less than an hour" : hours < 48 ? `${hours} hour${hours === 1 ? "" : "s"}` : `${Math.floor(hours / 24)} days`;
}

/** The dashboard's overview (issue #156, mockup G): the last 30 days, sales by month, and what needs doing. */
export async function Overview({ b, viewing }: { b: OwnedBusiness; viewing: boolean }) {
  const [o, price, views] = await Promise.all([businessOverview(b.id), listingFeeReady() ? planPrice(listingPlanCode()) : null, viewsSummary(b.id)]);
  const s = onboarding(b);
  const verified = b.status === "verified";
  const feePaid = listingFeePaid(b.listingFee);
  const first = b.owner?.name?.split(" ")[0];

  const attention: { tone: string; text: React.ReactNode; link?: { href: string; label: string } }[] = [];
  if (o.newLeads)
    attention.push({
      tone: "bg-navy",
      text: (
        <>
          <strong>{o.newLeads} new lead{o.newLeads === 1 ? "" : "s"}</strong> waiting for a reply.
          {o.oldestNew && ` ${o.oldestNew.name?.split(" ")[0] || "The first"} has waited ${waited(o.oldestNew.createdAt)}.`}
        </>
      ),
      link: { href: "/business/leads", label: "See leads" },
    });
  if (o.toConfirm)
    attention.push({
      tone: "bg-gold",
      text: <><strong>{o.toConfirm} deal{o.toConfirm === 1 ? "" : "s"} to confirm:</strong> a customer told us you agreed a price.</>,
      link: { href: "/business/deals", label: "Confirm" },
    });
  if (o.feesDue.count)
    attention.push({
      tone: "bg-ember",
      text: <><strong>{o.feesDue.count} fee{o.feesDue.count === 1 ? "" : "s"} due:</strong> {formatGhs(o.feesDue.pesewas)} commission on deals.</>,
      link: { href: "/business/fees", label: "Pay" },
    });
  if (verified && !feePaid)
    attention.push({
      tone: "bg-gold",
      text: <><strong>Set up your listing fee</strong>{price ? ` of ${formatGhs(price.amount)} a month` : ""}: it started when you were Verified.</>,
      link: { href: "/business/fees", label: "Set up" },
    });
  if (b.listingFee?.status === "past_due")
    attention.push({ tone: "bg-ember", text: <><strong>Your listing fee payment failed.</strong> Update your card to keep your listing.</>, link: { href: "/business/fees", label: "Update" } });
  if (!verified)
    attention.push({
      tone: "bg-line",
      text: <>Your listing shows as <strong>In review</strong>. Our team has checked {s.checks} of {s.checksTotal} documents.</>,
      link: { href: "/business/checks", label: "See checks" },
    });

  return (
    <div className="space-y-5">
      <PageTitle
        title={`${greeting()}${first ? `, ${first}` : ""}`}
        sub="How your business is doing on The Plug. Last 30 days."
        action={!viewing && <LinkButton href="/business/leads">Record a deal</LinkButton>}
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatTile
          label="Listing views"
          value={views.last30.toLocaleString("en-GB")}
          note={views.change === null ? "People who opened your page" : `${views.change >= 0 ? "+" : ""}${views.change}% vs the 30 days before`}
          tone={views.change !== null && views.change > 0 ? "ok" : undefined}
        />
        <StatTile label="Leads" value={o.leads} note={`${o.leadsSplit.direct} direct · ${o.leadsSplit.concierge} through the concierge`} />
        <StatTile label="Deals" value={o.deals} note={`${o.confirmed} confirmed by customers`} />
        <StatTile label="Sales from The Plug" value={formatGhs(o.salesPesewas)} note="Deals recorded" />
        <StatTile label="Rating" value={b.rating ? <>{b.rating.toFixed(1)} <span className="text-[20px] text-gold">★</span></> : "No reviews yet"} note={b.reviewCount ? `${b.reviewCount} review${b.reviewCount === 1 ? "" : "s"}` : undefined} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <AccountPanel title="Sales from The Plug, by month">
          <SalesChart months={o.months} />
        </AccountPanel>
        <AccountPanel title="Needs your attention">
          {attention.length ? (
            <ul className="space-y-3.5">
              {attention.map((a, i) => (
                <li key={i} className="flex items-start gap-3 text-[14.5px] leading-relaxed">
                  <span aria-hidden="true" className={`mt-2 h-2 w-2 shrink-0 rounded-full ${a.tone}`} />
                  <span className="min-w-0 flex-1">{a.text}</span>
                  {a.link && <Link href={a.link.href} className="shrink-0 text-[13.5px] font-semibold hover:underline">{a.link.label}</Link>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[15px] text-navy/65">You&apos;re all caught up.</p>
          )}
          {verified && (
            <p className="mt-5 border-t border-line pt-4 text-[13.5px] text-navy/65">
              Listing fee: {describeListingFee(b.listingFee)}
            </p>
          )}
        </AccountPanel>
      </div>

      <AccountPanel title="Latest reviews" action={o.reviews.length > 0 && <Link href="/business/reviews" className="text-[14px] font-semibold hover:underline">See all</Link>}>
        {o.reviews.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {o.reviews.map((r) => (
              <div key={r.id} className="rounded-card border border-line p-4">
                <Stars n={r.rating} />
                {r.tags.length > 0 && <ReviewTagList tags={reviewTagLabels(r.tags)} className="mt-2" />}
                {r.body && <p className="mt-2 text-[14.5px] leading-relaxed">&ldquo;{r.body}&rdquo;</p>}
                <p className="mt-2 text-[13px] text-navy/65">
                  {r.name} · {dateFmt.format(r.createdAt)} · <span className="font-mono">{r.ref}</span>
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[15px] text-navy/65">Customers can review you after a deal, with the reference The Plug gave them.</p>
        )}
      </AccountPanel>
    </div>
  );
}
