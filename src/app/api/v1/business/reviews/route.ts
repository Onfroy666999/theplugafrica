import { ok } from "@/lib/api";
import { ownerReviewOut, ownerRoute } from "@/lib/api-business";
import { businessReviewSummary, businessReviews } from "@/lib/business-dashboard";

/** Approved reviews, newest first, with the rating spread and how often each tag was chosen ("Known for"). */
export const GET = ownerRoute(async (_req: Request, _ctx: unknown, o) => {
  const [summary, reviews] = await Promise.all([businessReviewSummary(o.business.id), businessReviews(o.business.id)]);
  return ok({ summary, results: reviews.map(ownerReviewOut) }, { cache: false });
});
