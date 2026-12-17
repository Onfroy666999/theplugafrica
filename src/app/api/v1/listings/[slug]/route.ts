import { isSlug, itemOut, listingOut, notFound, ok, route } from "@/lib/api";
import { currentSlugFor, getApprovedReviews, getPublicListing } from "@/lib/data";
import { reviewTagLabels } from "@/lib/review-tags";
import { getPublicItems } from "@/lib/sale-items-server";

/** One listing (issue #209): its page's content, approved reviews and the items it has for sale. */
export const GET = route(async (_: Request, { params }: { params: Promise<{ slug: string }> }) => {
  const { slug } = await params;
  if (!isSlug(slug)) return notFound("That listing");
  let l = await getPublicListing(slug);
  // A business that changed its name keeps answering at its old address.
  if (!l) {
    const now = await currentSlugFor(slug);
    l = now ? await getPublicListing(now) : null;
  }
  if (!l) return notFound("That listing");
  const [reviews, items] = await Promise.all([l.isExample ? [] : getApprovedReviews(l.slug), l.forSale && l.id ? getPublicItems(l.id) : []]);
  return ok({
    listing: listingOut(l),
    reviews: reviews.map((r) => ({ name: r.name, rating: r.rating, body: r.body, tags: reviewTagLabels(r.tags), date: r.date.toISOString(), response: r.response })),
    items: items.map((i) => itemOut(i, { listingSlug: l.slug })),
  });
});
