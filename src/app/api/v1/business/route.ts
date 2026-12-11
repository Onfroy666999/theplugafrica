import { ok } from "@/lib/api";
import { businessOut, dealOut, ownerItemOut, ownerRoute } from "@/lib/api-business";
import { businessBadges, businessDeals, businessLeads, businessOverview } from "@/lib/business-dashboard";
import { db } from "@/lib/db";
import { describeListingFee } from "@/lib/listing-fee";
import { pageCompleteness } from "@/lib/listing-completeness";
import { viewsSummary } from "@/lib/listing-views";
import { ghs } from "@/lib/prices";
import { itemsToCheck, kindsForBusiness } from "@/lib/sale-items-server";

/**
 * The owner's business and their Today screen (#221): the month's deals with six months of bars, the last 30 days,
 * and what needs them now. 404 `not_an_owner` when this account has no business (the app then shows no business mode).
 */
export const GET = ownerRoute(async (_req: Request, _ctx: unknown, o) => {
  const b = o.business;
  const [overview, badges, views, page, deals, leads, kinds, toCheck] = await Promise.all([
    businessOverview(b.id),
    businessBadges(b.id),
    viewsSummary(b.id),
    db.business.findUniqueOrThrow({ where: { id: b.id }, select: { images: true, about: true, hours: true, payments: true, areasServed: true, fromPesewas: true, details: true, _count: { select: { priceItems: true, saleItems: true } } } }),
    businessDeals(b.id),
    businessLeads(b.id, 50),
    kindsForBusiness(b.id),
    itemsToCheck(b.id),
  ]);
  const [thisMonth, lastMonth] = [overview.months[5], overview.months[4]];
  const toConfirm = deals.filter((d) => d.businessStatus === "awaiting");
  const feesDue = deals.flatMap((d) => d.fees.filter((f) => f.status === "due").map((f) => ({ deal: d, fee: f })));
  const newLeads = leads.filter((l) => l.state === "new");
  return ok(
    {
      business: { ...businessOut(o, { completeness: pageCompleteness(page), listingFee: describeListingFee(b.listingFee) }), prices: page._count.priceItems, items: page._count.saleItems, sells: kinds.map((k) => ({ key: k.key, one: k.one, many: k.many })) },
      month: {
        label: thisMonth.long,
        deals: { pesewas: thisMonth.pesewas, currency: "GHS", text: ghs(thisMonth.pesewas) },
        // Percentage change on last month; null when last month had nothing to compare with.
        change: lastMonth.pesewas ? Math.round(((thisMonth.pesewas - lastMonth.pesewas) / lastMonth.pesewas) * 100) : null,
        previousLabel: lastMonth.long.split(" ")[0],
        bars: overview.months.map((m) => ({ label: m.label, pesewas: m.pesewas })),
      },
      last30: { views: views.last30, viewsChange: views.change, leads: overview.leads, deals: overview.deals },
      badges,
      needs: {
        toConfirm: toConfirm.map(dealOut),
        newLeads: { count: newLeads.length, names: newLeads.slice(0, 3).map((l) => l.name), oldestAt: newLeads.at(-1)?.createdAt.toISOString() ?? null },
        // Items unchanged for 30 days (#224): one tap each, Still for sale or Sold.
        stillForSale: { count: toCheck.length, items: toCheck.slice(0, 3).map((i) => ownerItemOut(i, b.slug)) },
        feesDue: { count: feesDue.length, total: { pesewas: feesDue.reduce((s, x) => s + x.fee.amountPesewas, 0), currency: "GHS", text: ghs(feesDue.reduce((s, x) => s + x.fee.amountPesewas, 0)) }, first: feesDue[0] ? dealOut(feesDue[0].deal) : null },
      },
    },
    { cache: false },
  );
});
