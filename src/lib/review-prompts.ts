import "server-only";
import { getPublicListings } from "./data";
import { db } from "./db";
import { FIRST_FOLLOW_UP_DAYS } from "./follow-ups";
import { toCardListing, type CardListing } from "./listings";

// The apps' prompt card (#219), the in-app side of the "Did you go ahead?" follow-up emails (#163):
//  - "went_ahead": a contact this person made 3 to 30 days ago, not answered yet (or "not yet" a week or more ago).
//  - "review": a contact they went ahead with (they said yes, or a deal was recorded) that has no review yet.
// Closing the card hides it for good (`Enquiry.promptHiddenAt`). Example businesses never get one: they can't be reviewed.

export const ASK_AGAIN_DAYS = 7;
const OLDEST_ASK_DAYS = 30;
const OLDEST_REVIEW_DAYS = 90;
const DAY = 86_400_000;

export type PromptKind = "went_ahead" | "review";
export type Prompt = { ref: string; ask: PromptKind; contactedAt: Date; listing: CardListing };

/** What to ask this person about, newest contact first (at most `take`). */
export async function promptsFor(userId: string, now = new Date(), take = 5): Promise<Prompt[]> {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const rows = await db.enquiry.findMany({
    where: {
      userId,
      promptHiddenAt: null,
      businessId: { not: null },
      business: { isExample: false },
      createdAt: { gte: ago(OLDEST_REVIEW_DAYS) },
    },
    orderBy: { createdAt: "desc" },
    take: 40,
    select: { ref: true, createdAt: true, followUpAnswer: true, followUpAnsweredAt: true, business: { select: { slug: true } }, _count: { select: { deals: true } } },
  });
  if (!rows.length) return [];

  const reviewed = new Set((await db.review.findMany({ where: { ref: { in: rows.map((r) => r.ref) } }, select: { ref: true } })).map((r) => r.ref));
  // Only businesses that are public now (In review or Verified), as cards.
  const cards = new Map((await getPublicListings()).filter((l) => !l.isExample).map((l) => [l.slug, toCardListing(l)]));

  const out: Prompt[] = [];
  for (const r of rows) {
    const listing = r.business && cards.get(r.business.slug);
    if (!listing) continue;
    const wentAhead = r.followUpAnswer === "yes" || r._count.deals > 0;
    let ask: PromptKind | null = null;
    if (wentAhead) ask = reviewed.has(r.ref) ? null : "review";
    else if (r.followUpAnswer === "no" || r.createdAt < ago(OLDEST_ASK_DAYS) || r.createdAt > ago(FIRST_FOLLOW_UP_DAYS)) ask = null;
    else if (r.followUpAnswer === "talking") ask = r.followUpAnsweredAt && r.followUpAnsweredAt <= ago(ASK_AGAIN_DAYS) ? "went_ahead" : null;
    else ask = "went_ahead";
    if (ask) out.push({ ref: r.ref, ask, contactedAt: r.createdAt, listing });
    if (out.length >= take) break;
  }
  return out;
}

/** Close the card for one of this person's contacts. False when it isn't theirs. */
export async function hidePrompt(userId: string, ref: string) {
  const r = await db.enquiry.updateMany({ where: { ref, userId, promptHiddenAt: null }, data: { promptHiddenAt: new Date() } });
  return r.count > 0 || (await db.enquiry.count({ where: { ref, userId } })) > 0;
}
