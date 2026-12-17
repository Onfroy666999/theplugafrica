import "server-only";
import { alertEmailOf } from "./business-emails";
import { publicWhere } from "./data";
import { db } from "./db";
import { pushTo } from "./push";
import { layout, sendEmail } from "./email";
import { ghs } from "./prices";
import { PUBLIC_ITEM_STATUSES, itemKind } from "./sale-items";
import { SITE_URL } from "./site";

// "Still for sale?" (#224), part of the daily job. Buyers trust a list that's up to date, so an item on show that
// hasn't changed for 30 days is asked about once: by email, and on Today in the app. Any answer or edit clears the
// question (sale-items-server.ts). Still unanswered 14 days later, the item is hidden: never deleted, one tap shows it.

export const STILL_ASK_DAYS = 30;
export const STILL_HIDE_DAYS = 14;
/** Businesses emailed per run; the rest are asked the next day. */
const BATCH = 40;
const DAY = 86_400_000;

export async function runStockChecks(now = new Date()) {
  const out = { itemsHidden: 0, itemsAsked: 0, sellersAsked: 0 };

  const hidden = await db.saleItem.updateMany({
    where: { status: { in: PUBLIC_ITEM_STATUSES }, askedAt: { lte: new Date(now.getTime() - STILL_HIDE_DAYS * DAY) } },
    data: { status: "hidden", askedAt: null },
  });
  out.itemsHidden = hidden.count;

  // Sellers with something to ask about: the business is on the site, the item is on show and unchanged for 30 days.
  const stale = { status: { in: PUBLIC_ITEM_STATUSES }, askedAt: null, updatedAt: { lte: new Date(now.getTime() - STILL_ASK_DAYS * DAY) } };
  const sellers = await db.business.findMany({
    where: { ...publicWhere(), saleItems: { some: stale } },
    take: BATCH,
    select: { id: true, name: true, alertEmail: true, ownerId: true, owner: { select: { email: true } } },
  });
  for (const b of sellers) {
    const items = await db.saleItem.findMany({ where: { businessId: b.id, ...stale }, orderBy: { updatedAt: "asc" }, select: { id: true, kind: true, title: true, pricePesewas: true } });
    // Claimed before the email goes, so two runs can't both send it.
    const claimed = await db.saleItem.updateMany({ where: { id: { in: items.map((i) => i.id) }, askedAt: null }, data: { askedAt: now } });
    if (!claimed.count) continue;
    out.itemsAsked += claimed.count;
    await pushTo(b.ownerId, "stock", { title: items.length === 1 ? `Is your ${items[0].title} still for sale?` : `Are these ${items.length} items still for sale?`, body: "Tap to answer. Unanswered items are hidden in 14 days.", url: "/stock" });
    const to = alertEmailOf(b);
    if (!to) continue;
    const n = items.length;
    const word = n === 1 ? (itemKind(items[0].kind)?.one ?? "item") : "items";
    const sent = await sendEmail({
      to,
      subject: n === 1 ? `Is your ${items[0].title} still for sale?` : `Are these ${n} items still for sale?`,
      ...layout({
        heading: n === 1 ? "Is it still for sale?" : `Are these ${n} items still for sale?`,
        intro: `${n === 1 ? `This ${word} hasn't` : "These items haven't"} changed on ${b.name}'s page for ${STILL_ASK_DAYS} days. Buyers trust a list that's up to date: tell us ${n === 1 ? "it's" : "they're"} still for sale, or mark ${n === 1 ? "it" : "them"} sold, in the app or on your dashboard. Without an answer in ${STILL_HIDE_DAYS} days, ${n === 1 ? "it's" : "they're"} hidden from your page. Nothing is deleted.`,
        rows: items.slice(0, 8).map((i): [string, string] => [i.title, ghs(i.pricePesewas)]).concat(n > 8 ? [[`And ${n - 8} more`, ""]] : []),
        button: { label: "Answer on your dashboard", href: `${SITE_URL}/business/prices` },
      }),
    });
    if (sent) out.sellersAsked++;
  }
  return out;
}
