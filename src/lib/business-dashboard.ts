import "server-only";
import { db } from "./db";
import type { LeadState } from "./lead-states";

// What a business sees on its dashboard (issue #156, mockup G). Customers' phone numbers and email addresses are
// never selected here: the business knows people by name and reference, and replies through the channel the customer
// used (they rang or messaged the business directly, or the concierge put them in touch).

export type Lead = {
  id: string;
  ref: string;
  /** contact: took the business's number; request: sent a request through the site; concierge: arranged by The Plug. */
  via: "contact" | "request" | "concierge";
  name: string;
  summary: string;
  when: string | null; // preferred date and time of day, if given
  createdAt: Date;
  state: LeadState;
  /** Only direct leads can have a deal recorded by the business; the concierge records its own. */
  canRecord: boolean;
  deal: { valuePesewas: number; customerStatus: string } | null;
};

const whenOf = (date: string | null, time: string | null) => [date, time].filter(Boolean).join(", ") || null;

/** Everyone who reached the business through The Plug, newest first. */
export async function businessLeads(businessId: string, take = 200): Promise<Lead[]> {
  const [enquiries, requests] = await Promise.all([
    db.enquiry.findMany({
      where: { businessId },
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true, ref: true, kind: true, name: true, message: true, area: true, preferredDate: true, timeOfDay: true, createdAt: true, businessState: true,
        user: { select: { name: true } },
        deals: { select: { valuePesewas: true, customerStatus: true }, orderBy: { createdAt: "desc" }, take: 1 },
      },
    }),
    db.conciergeRequest.findMany({
      where: { businessId },
      orderBy: { createdAt: "desc" },
      take,
      select: { id: true, ref: true, name: true, service: true, details: true, preferredDate: true, timeOfDay: true, createdAt: true, status: true, deals: { select: { valuePesewas: true, customerStatus: true }, orderBy: { createdAt: "desc" }, take: 1 } },
    }),
  ]);
  const leads: Lead[] = [
    ...enquiries.map((e): Lead => {
      const deal = e.deals[0] ?? null;
      return {
        id: e.id,
        ref: e.ref,
        via: e.kind === "request" ? "request" : "contact",
        name: e.name || e.user?.name || "A customer",
        summary: e.message?.trim() || (e.kind === "request" ? "Sent a request" : "Took your contact details"),
        when: whenOf(e.preferredDate, e.timeOfDay),
        createdAt: e.createdAt,
        state: deal ? "deal" : (["new", "replied", "closed"].includes(e.businessState) ? e.businessState : "new") as LeadState,
        canRecord: true,
        deal,
      };
    }),
    ...requests.map((r): Lead => {
      const deal = r.deals[0] ?? null;
      return {
        id: r.id,
        ref: r.ref,
        via: "concierge",
        name: r.name,
        summary: [r.service, r.details].filter(Boolean).join(": "),
        when: whenOf(r.preferredDate, r.timeOfDay),
        createdAt: r.createdAt,
        state: deal ? "deal" : r.status === "closed" ? "closed" : r.status === "new" ? "new" : "replied",
        canRecord: false,
        deal,
      };
    }),
  ];
  return leads.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, take);
}

/** The business's deals with its own side of the fees. */
export const businessDeals = (businessId: string) =>
  db.conciergeDeal.findMany({
    where: { businessId },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true, kind: true, description: true, valuePesewas: true, businessRate: true, customerName: true, customerStatus: true, recordedByBusiness: true, createdAt: true,
      request: { select: { ref: true } },
      enquiry: { select: { ref: true } },
      fees: { where: { party: "business" }, select: { id: true, ref: true, token: true, amountPesewas: true, status: true, sentAt: true, createdAt: true, paidAt: true } },
    },
  });
export type BusinessDeal = Awaited<ReturnType<typeof businessDeals>>[number];

const DAY = 86_400_000;

/** The overview's numbers: the last 30 days, and sales by month for the last six months (Accra time = UTC). */
export async function businessOverview(businessId: string, now = new Date()) {
  const since = new Date(now.getTime() - 30 * DAY);
  const sixMonths = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));
  const [enquiries, requests, recent, monthly, feesDue, newLeads, oldestNew, reviews] = await Promise.all([
    db.enquiry.count({ where: { businessId, createdAt: { gte: since } } }),
    db.conciergeRequest.count({ where: { businessId, createdAt: { gte: since } } }),
    db.conciergeDeal.findMany({ where: { businessId, createdAt: { gte: since } }, select: { valuePesewas: true, customerStatus: true } }),
    db.conciergeDeal.findMany({ where: { businessId, createdAt: { gte: sixMonths } }, select: { valuePesewas: true, createdAt: true } }),
    db.conciergeFee.findMany({ where: { party: "business", status: "due", deal: { businessId } }, select: { amountPesewas: true } }),
    db.enquiry.count({ where: { businessId, businessState: "new", deals: { none: {} } } }),
    db.enquiry.findFirst({ where: { businessId, businessState: "new", deals: { none: {} } }, orderBy: { createdAt: "asc" }, select: { name: true, createdAt: true } }),
    db.review.findMany({ where: { businessId, status: "approved" }, orderBy: { createdAt: "desc" }, take: 2, select: { id: true, name: true, rating: true, body: true, ref: true, createdAt: true } }),
  ]);
  const months = Array.from({ length: 6 }, (_, i) => {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1));
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    const pesewas = monthly.filter((d) => d.createdAt >= start && d.createdAt < end).reduce((s, d) => s + d.valuePesewas, 0);
    return { label: new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" }).format(start), long: new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(start), pesewas };
  });
  return {
    leads: enquiries + requests,
    leadsSplit: { direct: enquiries, concierge: requests },
    deals: recent.length,
    confirmed: recent.filter((d) => d.customerStatus === "confirmed").length,
    salesPesewas: recent.reduce((s, d) => s + d.valuePesewas, 0),
    months,
    feesDue: { count: feesDue.length, pesewas: feesDue.reduce((s, f) => s + f.amountPesewas, 0) },
    newLeads,
    oldestNew,
    reviews,
  };
}

/** Counts for the side menu. */
export async function businessBadges(businessId: string) {
  const [newLeads, feesDue] = await Promise.all([
    db.enquiry.count({ where: { businessId, businessState: "new", deals: { none: {} } } }),
    db.conciergeFee.count({ where: { party: "business", status: "due", deal: { businessId } } }),
  ]);
  return { newLeads, feesDue };
}

export const businessReviews = (businessId: string) =>
  db.review.findMany({ where: { businessId, status: "approved" }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, name: true, rating: true, body: true, ref: true, response: true, createdAt: true } });
