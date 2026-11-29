import "server-only";
import { getPublicListings } from "./data";
import { db } from "./db";
import { getCat } from "./directory";
import { toCardListing } from "./listings";
import type { Visitor } from "./users";

// What a signed-in visitor's account shows (issues #82, #136): one place, so the overview and each section agree.

// What a visitor sees for each status the team sets in the admin.
const CONCIERGE_STATUS: Record<string, string> = { new: "Received", in_progress: "In progress", done: "Done", closed: "Closed" };
const REQUEST_STATUS: Record<string, string> = { new: "Sent", contacted: "Business contacted", converted: "Done", closed: "Closed" };

export type RequestRow = { ref: string; title: string; detail: string | null; status: string; tone: "progress" | "ok" | "neutral"; date: Date; href: string | null };

/** Requests sent while signed in, and earlier ones sent with this (now verified) email address. */
const mine = (u: Visitor) => ({ OR: [{ userId: u.id }, { email: { equals: u.email, mode: "insensitive" as const } }] });

export async function accountRequests(u: Visitor, take = 50): Promise<RequestRow[]> {
  const [concierge, enquiries] = await Promise.all([
    db.conciergeRequest.findMany({
      where: mine(u),
      orderBy: { createdAt: "desc" },
      take,
      select: { ref: true, category: true, service: true, status: true, createdAt: true, business: { select: { name: true } } },
    }),
    db.enquiry.findMany({
      where: mine(u),
      orderBy: { createdAt: "desc" },
      take,
      select: { ref: true, kind: true, status: true, createdAt: true, business: { select: { name: true, slug: true } } },
    }),
  ]);
  const tone = (s: string): RequestRow["tone"] => (["in_progress", "new"].includes(s) ? "progress" : ["contacted", "converted", "done"].includes(s) ? "ok" : "neutral");
  return [
    ...concierge.map((c) => ({
      ref: c.ref,
      title: c.business ? `Concierge request: ${c.business.name}` : "Concierge request",
      detail: [getCat(c.category)?.name ?? c.category, c.service].filter(Boolean).join(" · "),
      status: CONCIERGE_STATUS[c.status] ?? c.status,
      tone: tone(c.status),
      date: c.createdAt,
      href: null,
    })),
    ...enquiries.map((e) => ({
      ref: e.ref,
      title: e.kind === "request" ? `Request to ${e.business?.name ?? "a business"}` : `Contact details for ${e.business?.name ?? "a business"}`,
      detail: e.kind === "request" ? null : "Quote this code when you contact them, so they know you came through The Plug.",
      status: e.kind === "request" ? (REQUEST_STATUS[e.status] ?? e.status) : "Shared with you",
      tone: e.kind === "request" ? tone(e.status) : ("neutral" as const),
      date: e.createdAt,
      href: e.business ? `/listing/${e.business.slug}` : null,
    })),
  ]
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, take);
}

/** Concierge fees on this visitor's requests (#84): their side only, not the business's. */
export function accountFees(u: Visitor, take = 50) {
  return db.conciergeFee.findMany({
    where: { party: "customer", status: { in: ["due", "paid"] }, deal: { request: mine(u) } },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }], // "due" before "paid"
    take,
    select: { ref: true, token: true, status: true, amountPesewas: true, paidAt: true, createdAt: true, deal: { select: { description: true, businessName: true } } },
  });
}

/** Saved businesses that are still public, in the order they were saved (newest first). */
export async function accountSaved(u: Visitor) {
  const [rows, listings] = await Promise.all([
    db.savedBusiness.findMany({ where: { userId: u.id }, orderBy: { createdAt: "desc" }, select: { business: { select: { slug: true } } } }),
    getPublicListings(),
  ]);
  const order = rows.map((s) => s.business.slug);
  return listings.filter((l) => order.includes(l.slug)).sort((a, b) => order.indexOf(a.slug) - order.indexOf(b.slug)).map(toCardListing);
}

/** Small numbers for the side menu. */
export async function accountCounts(u: Visitor) {
  const [concierge, enquiries, saved, due] = await Promise.all([
    db.conciergeRequest.count({ where: mine(u) }),
    db.enquiry.count({ where: mine(u) }),
    db.savedBusiness.count({ where: { userId: u.id } }),
    db.conciergeFee.count({ where: { party: "customer", status: "due", deal: { request: mine(u) } } }),
  ]);
  return { requests: concierge + enquiries, saved, due };
}

export const accountDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Accra" });
