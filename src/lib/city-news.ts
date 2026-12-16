import "server-only";
import { db } from "./db";
import { pushTo } from "./push";

// "New in Accra" (issue #227), part of the daily job: when a business is Verified for the first time, people who
// chose its city in the app, and are into its category (or chose nothing), get one push about it. One push per person
// per day: several new businesses become "3 new businesses in Accra". Each business is announced once.

const DAY = 86_400_000;
/** Only businesses verified in the last few days: switching this on doesn't announce old ones. */
const RECENT_DAYS = 3;

export async function runCityNews(now = new Date()) {
  const fresh = await db.business.findMany({
    where: { status: "verified", isExample: false, cityPushedAt: null, verifiedAt: { gte: new Date(now.getTime() - RECENT_DAYS * DAY) } },
    take: 50,
    select: { id: true },
  });
  if (!fresh.length) return { cityNews: 0 };
  // Claimed first, so two runs can't announce the same business.
  await db.business.updateMany({ where: { id: { in: fresh.map((b) => b.id) }, cityPushedAt: null }, data: { cityPushedAt: now } });
  const mine = await db.business.findMany({ where: { id: { in: fresh.map((b) => b.id) }, cityPushedAt: now }, select: { name: true, slug: true, city: true, category: true } });
  if (!mine.length) return { cityNews: 0 };

  const people = await db.user.findMany({
    where: { city: { in: [...new Set(mine.map((b) => b.city))] }, pushDevices: { some: {} } },
    take: 5000,
    select: { id: true, city: true, interests: true },
  });
  let sent = 0;
  for (const p of people) {
    const matches = mine.filter((b) => b.city === p.city && (!p.interests.length || p.interests.includes(b.category)));
    if (!matches.length) continue;
    const one = matches.length === 1 ? matches[0] : null;
    const r = await pushTo(p.id, "newInCity", {
      title: one ? `New in ${p.city}: ${one.name}` : `${matches.length} new businesses in ${p.city}`,
      body: one ? "Just checked and verified by The Plug. Have a look." : `Just checked and verified by The Plug: ${matches.map((b) => b.name).slice(0, 3).join(", ")}${matches.length > 3 ? " and more" : ""}.`,
      url: one ? `/listing/${one.slug}` : "/",
    }, now);
    if (r !== "skipped") sent++;
  }
  return { cityNews: sent };
}
