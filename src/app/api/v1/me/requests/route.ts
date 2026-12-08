import { ok, userRoute } from "@/lib/api";
import { accountRequests } from "@/lib/account-data";
import { abs } from "@/lib/site";

/**
 * This person's requests (issue #215), newest first: concierge requests, requests to businesses and contact details
 * received, each with its reference and how far it has got. The same list as the website's account.
 */
export const GET = userRoute(async (_req: Request, _ctx: unknown, user) =>
  ok({
    results: (await accountRequests(user)).map((r) => ({
      ref: r.ref,
      kind: r.ref.startsWith("CNC") ? "concierge" : r.detail === null ? "request" : "contact",
      title: r.title,
      detail: r.detail,
      status: r.status,
      tone: r.tone,
      date: r.date.toISOString(),
      listingSlug: r.href?.replace("/listing/", "") ?? null,
      url: r.href ? abs(r.href) : null,
    })),
  }),
);
