import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountPanel } from "@/components/account/AccountShell";
import { LinkButton } from "@/components/ui/Button";
import { businessDeals } from "@/lib/business-dashboard";
import { requireOwner } from "@/lib/business-owner";
import { percentLabel } from "@/lib/fees";
import { formatGhs } from "@/lib/membership-plan";
import { CustomerPill, dateFmt, PageTitle, StatTile } from "../parts";

/** Deals & sales (issue #156): every deal through The Plug, what the customer said, and The Plug's fee on it. */
export default async function Deals() {
  const { business: b, viewer } = await requireOwner("/business/deals");
  if (!["in_review", "verified"].includes(b.status)) redirect("/business");
  const deals = await businessDeals(b.id);
  const total = deals.reduce((s, d) => s + d.valuePesewas, 0);
  const confirmed = deals.filter((d) => d.customerStatus === "confirmed");

  return (
    <div className="space-y-5">
      <PageTitle
        title="Deals & sales"
        sub="Every deal with a customer who came through The Plug. Customers confirm the price you recorded."
        action={!viewer && <LinkButton href="/business/leads">Record a deal</LinkButton>}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile label="Sales from The Plug" value={formatGhs(total)} note={`${deals.length} deal${deals.length === 1 ? "" : "s"} in all`} />
        <StatTile label="Confirmed by customers" value={confirmed.length} note={formatGhs(confirmed.reduce((s, d) => s + d.valuePesewas, 0))} tone="ok" />
        <StatTile label="Waiting for the customer" value={deals.filter((d) => d.customerStatus === "awaiting").length} />
      </div>
      <AccountPanel>
        {deals.length ? (
          <ul className="divide-y divide-line">
            {deals.map((d) => {
              const fee = d.fees[0];
              return (
                <li key={d.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-4 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{d.description}</p>
                    <p className="mt-0.5 text-[14px] text-navy/65">
                      {d.customerName || "A customer"} · <span className="font-mono">{d.request?.ref ?? d.enquiry?.ref}</span> · {dateFmt.format(d.createdAt)} ·{" "}
                      {d.kind === "direct" ? (d.recordedByBusiness ? "recorded by you" : "recorded by The Plug") : "through the concierge"}
                    </p>
                    <div className="mt-2"><CustomerPill status={d.customerStatus} /></div>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular-nums">{formatGhs(d.valuePesewas)}</p>
                    {fee && (
                      <p className="mt-0.5 text-[13px] text-navy/65">
                        Fee {formatGhs(fee.amountPesewas)} ({percentLabel(d.businessRate)}) ·{" "}
                        {fee.status === "due" ? <Link href="/business/fees" className="font-semibold text-ember hover:underline">due</Link> : fee.status}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-[15px] leading-relaxed text-navy/65">No deals yet. When you agree a price with a customer from The Plug, record it from their lead.</p>
        )}
      </AccountPanel>
      <p className="text-[13.5px] text-navy/65">
        A customer can report a price that isn&apos;t what you agreed; only The Plug&apos;s team sees the report, and we&apos;ll contact you about it.
      </p>
    </div>
  );
}
