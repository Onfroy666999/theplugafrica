import { ok } from "@/lib/api";
import { dealOut, ownerRoute } from "@/lib/api-business";
import { businessDeals } from "@/lib/business-dashboard";

/** The business's deals, newest first, with its side of The Plug's fee. Deals waiting for it to confirm come first. */
export const GET = ownerRoute(async (_req: Request, _ctx: unknown, o) => {
  const deals = await businessDeals(o.business.id);
  const waiting = deals.filter((d) => d.businessStatus === "awaiting");
  return ok({ results: [...waiting, ...deals.filter((d) => d.businessStatus !== "awaiting")].map(dealOut) }, { cache: false });
});
