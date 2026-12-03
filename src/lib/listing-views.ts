import "server-only";
import { getAdmin } from "./auth";
import { db } from "./db";
import { hit, visitorId } from "./protect";
import { getUser } from "./users";

// Listing views (issue #171): people who opened a listing, one per visitor per business per day. Counted from a
// beacon the listing page sends once it has loaded in a browser, so link previews and most crawlers never count.
// The owner and The Plug's team aren't counted. Only a salted hash of the visitor is used, and only as a counter key.

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|headless|lighthouse|curl|wget|python|node-fetch|axios/i;
const DAY = 86_400_000;
const today = (now = new Date()) => new Date(now.toISOString().slice(0, 10));

/** Counts one view if this visitor hasn't been counted for this business today. Returns whether it counted. */
export async function countView(slug: string, userAgent: string) {
  if (!userAgent || BOT.test(userAgent)) return false;
  const b = await db.business.findUnique({ where: { slug }, select: { id: true, status: true, ownerId: true, isExample: true } });
  if (!b || b.isExample || !["in_review", "verified"].includes(b.status)) return false;
  const [user, admin] = await Promise.all([getUser(), getAdmin()]);
  if (admin || (user && user.id === b.ownerId)) return false;
  const day = today();
  if ((await hit(`view:${b.id}:${await visitorId()}:${day.toISOString().slice(0, 10)}`, 2 * 86_400)) > 1) return false;
  await db.listingViewDay.upsert({ where: { businessId_day: { businessId: b.id, day } }, create: { businessId: b.id, day, views: 1 }, update: { views: { increment: 1 } } });
  return true;
}

/** Views in the last 30 days and the 30 before, for the dashboard. */
export async function viewsSummary(businessId: string, now = new Date()) {
  const end = today(now);
  const from = new Date(end.getTime() - 29 * DAY);
  const before = new Date(from.getTime() - 30 * DAY);
  const [recent, previous] = await Promise.all([
    db.listingViewDay.aggregate({ where: { businessId, day: { gte: from, lte: end } }, _sum: { views: true } }),
    db.listingViewDay.aggregate({ where: { businessId, day: { gte: before, lt: from } }, _sum: { views: true } }),
  ]);
  const last30 = recent._sum.views ?? 0;
  const prev30 = previous._sum.views ?? 0;
  return { last30, prev30, change: prev30 ? Math.round(((last30 - prev30) / prev30) * 100) : null };
}
