import { ok } from "@/lib/api";
import { leadOut, ownerRoute } from "@/lib/api-business";
import { businessLeads } from "@/lib/business-dashboard";

/** Everyone who reached the business through The Plug, newest first (up to 200). Names only: never a phone or email. */
export const GET = ownerRoute(async (_req: Request, _ctx: unknown, o) => ok({ results: (await businessLeads(o.business.id)).map(leadOut) }, { cache: false }));
