import { redirect } from "next/navigation";
import { businessLeads } from "@/lib/business-dashboard";
import { CONCIERGE_FEE_PERCENT } from "@/lib/fees";
import { requireOwner } from "@/lib/business-owner";
import { QUOTE_DAYS } from "@/lib/quotes";
import { LeadsBoard } from "./LeadsBoard";
import { PageTitle } from "../parts";

/** Leads & requests (issue #156, mockup H): everyone who reached the business through The Plug, and recording deals. */
export default async function Leads({ searchParams }: { searchParams: Promise<{ lead?: string }> }) {
  const { business: b, viewer } = await requireOwner("/business/leads");
  if (!["in_review", "verified"].includes(b.status)) redirect("/business");
  const leads = await businessLeads(b.id);
  const { lead } = await searchParams;
  return (
    <div className="space-y-5">
      <PageTitle title="Leads & requests" sub="Everyone who contacted you through The Plug. Quote their reference when you reply." />
      <LeadsBoard
        readOnly={Boolean(viewer)}
        percent={CONCIERGE_FEE_PERCENT}
        initial={typeof lead === "string" ? lead : undefined}
        quoteDays={[...QUOTE_DAYS]}
        leads={leads.map((l) => ({ ...l, createdAt: l.createdAt.toISOString(), quote: l.quote && { ...l.quote, validUntil: l.quote.validUntil.toISOString() } }))}
      />
    </div>
  );
}
