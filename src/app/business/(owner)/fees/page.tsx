import { redirect } from "next/navigation";
import { AccountPanel } from "@/components/account/AccountShell";
import { LinkButton } from "@/components/ui/Button";
import { businessDeals } from "@/lib/business-dashboard";
import { requireOwner } from "@/lib/business-owner";
import { payUrl } from "@/lib/fee-server";
import { feeStatusLabel, isOverdue, percentLabel } from "@/lib/fees";
import { canStartListingFee, confirmListingCheckout, describeListingFee, getListingFee, listingFeePaid } from "@/lib/listing-fee";
import { formatGhs } from "@/lib/membership-plan";
import { listingFeeReady, listingPlanCode, planPrice, verifyTransaction } from "@/lib/paystack";
import { ListingFeeButtons } from "./ListingFeeButtons";
import { PayoutForm } from "./PayoutForm";
import { payoutBanks } from "@/lib/paystack";
import { splitPaymentsOn } from "@/lib/split-payments";
import { dateFmt, PageTitle } from "../parts";

type SP = Promise<{ reference?: string; trxref?: string }>;

/**
 * Fees & payments (issue #156): the monthly listing fee (from Verified, priced by the Paystack plan) and The Plug's
 * commission on each deal. Paystack sends the owner back here after checkout; the payment is checked with Paystack.
 */
export default async function Fees({ searchParams }: { searchParams: SP }) {
  const { user, business: b, viewer } = await requireOwner("/business/fees");
  if (!["in_review", "verified"].includes(b.status)) redirect("/business");
  const sp = await searchParams;
  const reference = String(sp.reference ?? sp.trxref ?? "").slice(0, 100);
  const justPaid = reference && user && !viewer ? await confirmListingCheckout(b.id, user.email, await verifyTransaction(reference)) : false;
  const [sub, price, deals] = await Promise.all([getListingFee(b.id), listingFeeReady() ? planPrice(listingPlanCode()) : null, businessDeals(b.id)]);
  const fees = deals.flatMap((d) => d.fees.map((f) => ({ ...f, deal: d })));
  const due = fees.filter((f) => f.status === "due");
  const verified = b.status === "verified";
  const paid = listingFeePaid(sub);
  const ready = listingFeeReady();
  // Pay through The Plug (#167): only once the site-wide switch and the team's switch for this business are on.
  const split = splitPaymentsOn() && b.splitEnabled;
  const banks = split && !b.payoutSubaccount && !viewer ? await payoutBanks() : [];

  return (
    <div className="space-y-5">
      <PageTitle title="Fees & payments" sub="What you pay The Plug: a monthly listing fee once you're Verified, and a commission on deals we bring you." />

      {justPaid && (
        <p role="status" className="rounded-field bg-ok-soft px-4 py-3 text-[14.5px] font-medium text-ok">
          Thank you: your listing fee is set up. Paystack emails your receipt.
        </p>
      )}
      {reference && !justPaid && !paid && (
        <p role="status" className="rounded-field bg-warn-soft px-4 py-3 text-[14.5px] text-warn">
          We haven&apos;t received the payment yet. If you completed it, it can take a minute: refresh this page shortly.
        </p>
      )}

      <AccountPanel title="Listing fee">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[17px] font-semibold">{price ? `${formatGhs(price.amount)} a month` : "Monthly"}</p>
            <p className="mt-1 text-[14.5px] text-navy/65">{verified ? describeListingFee(sub) : "Starts once your business is Verified. Nothing to pay while you're In review."}</p>
          </div>
          {verified && !viewer && ready && canStartListingFee(sub) && <ListingFeeButtons mode="start" label={price ? `Pay ${formatGhs(price.amount)} a month` : undefined} />}
          {verified && !viewer && sub && ["active", "past_due"].includes(sub.status) && <ListingFeeButtons mode="manage" />}
        </div>
        {verified && !ready && !paid && <p className="mt-3 text-[14px] text-navy/65">Paying online opens soon. We&apos;ll email you when it does.</p>}
        <p className="mt-4 text-[13.5px] text-navy/65">Card or mobile money through Paystack, renewed monthly. Cancel any time; your listing stays up until the paid month ends.</p>
      </AccountPanel>

      {split && (
        <AccountPanel title="Get paid through The Plug">
          {b.payoutSubaccount ? (
            <p className="text-[15px] text-navy/75">
              Customers can pay you through The Plug from their deal summary. Paystack pays your share to <strong className="text-navy">{b.payoutLabel}</strong> and keeps The Plug&apos;s fee back, so
              there&apos;s nothing separate to pay on those deals. To change the account, contact us.
            </p>
          ) : viewer ? (
            <p className="text-[15px] text-navy/65">No payout account yet.</p>
          ) : (
            <>
              <p className="mb-4 text-[15px] leading-relaxed text-navy/70">
                Let customers pay you the agreed price through The Plug, by card or mobile money. Paystack pays your share straight to your account and keeps The Plug&apos;s fee back.
              </p>
              <PayoutForm banks={banks} />
            </>
          )}
        </AccountPanel>
      )}

      <AccountPanel title="Commission on deals">
        {due.length > 0 && (
          <p className="mb-4 text-[14.5px] font-medium text-ember">
            {due.length} to pay: {formatGhs(due.reduce((s, f) => s + f.amountPesewas, 0))}
          </p>
        )}
        {fees.length ? (
          <ul className="divide-y divide-line">
            {fees.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="font-semibold">{f.deal.description}</p>
                  <p className="mt-0.5 text-[14px] text-navy/65">
                    {percentLabel(f.deal.businessRate)} of {formatGhs(f.deal.valuePesewas)} · <span className="font-mono">{f.ref}</span> · {dateFmt.format(f.createdAt)}
                    {f.paidAt && <> · paid {dateFmt.format(f.paidAt)}</>}
                    {f.status === "due" && isOverdue(f) && <span className="font-semibold text-ember"> · overdue</span>}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold tabular-nums">{formatGhs(f.amountPesewas)}</span>
                  {f.status === "due" && !viewer ? (
                    <LinkButton href={payUrl(f.token)} size="sm">
                      Pay
                    </LinkButton>
                  ) : (
                    <span className="rounded-full bg-navy/[0.06] px-2.5 py-0.5 text-[12.5px] font-semibold text-navy/70">{feeStatusLabel(f.status)}</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-navy/65">No commission yet. It&apos;s a percentage of each deal with a customer who came through The Plug.</p>
        )}
      </AccountPanel>
    </div>
  );
}
