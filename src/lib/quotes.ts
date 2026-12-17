import "server-only";
import { db } from "./db";
import { pushTo, pushToEmail } from "./push";
import { layout, sendEmail } from "./email";
import { createDeal, feeForEmail, sendDealThanks, sendFeeEmail } from "./fee-server";
import { businessRate } from "./fees";
import { formatGhs } from "./membership-plan";
import { notifyTeam } from "./notify";
import { SITE_URL } from "./site";
import { alertEmailOf } from "./business-emails";

// Quotes on The Plug (issue #162, automatic deal recording A): a business sends a quote to someone who contacted it
// through The Plug; the customer accepts or declines it from an emailed link (no account needed: the token is the
// proof). Accepting records the direct deal: only the business pays The Plug's fee, and the customer has already
// agreed the price, so the deal is confirmed on their side.

export const QUOTE_DAYS = [7, 14, 30] as const;
export const quoteUrl = (t: string) => `${SITE_URL}/quote/${t}`;

const longDate = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Accra" }).format(d);

/** The customer's address for a lead: what they typed, else their account's. Never shown to the business. */
export const customerEmailOf = (e: { email: string | null; user: { email: string } | null }) => e.email ?? e.user?.email ?? null;

/** Emails the quote to the customer. Returns whether it was sent. */
export async function sendQuoteEmail(quoteId: string) {
  const q = await db.quote.findUnique({
    where: { id: quoteId },
    include: { business: { select: { name: true } }, enquiry: { select: { ref: true, name: true, email: true, userId: true, user: { select: { email: true, name: true } } } } },
  });
  const to = q && customerEmailOf(q.enquiry);
  if (!q || !to) return false;
  const first = (q.enquiry.name ?? q.enquiry.user?.name ?? "").split(" ")[0];
  // And in the app (issue #227): the quote opens on the website, where it's accepted.
  const push = { title: `A quote from ${q.business.name}`, body: `${formatGhs(q.pricePesewas)} for ${q.description}`, url: quoteUrl(q.token) };
  await (q.enquiry.userId ? pushTo(q.enquiry.userId, "replies", push) : pushToEmail(to, "replies", push));
  return sendEmail({
    to,
    subject: `${q.business.name} sent you a quote: ${formatGhs(q.pricePesewas)} (${q.ref})`,
    ...layout({
      heading: `A quote from ${q.business.name}`,
      intro: `${first ? `${first}, you` : "You"} contacted ${q.business.name} through The Plug (${q.enquiry.ref}). They've sent you a quote. Accept it on The Plug and we'll keep a record of what you agreed.`,
      rows: [
        ["For", q.description],
        ["Details", q.details],
        ["Price", `${formatGhs(q.pricePesewas)}, paid directly to ${q.business.name}`],
        ["The Plug's fee to you", "None"],
        ["Valid until", longDate(q.validUntil)],
        ["Quote", q.ref],
      ],
      button: { label: "See the quote", href: quoteUrl(q.token) },
      footer: "Accepting records the deal with The Plug, so you can confirm it went well, leave a review, or tell us if something isn't right. You pay the business directly, never The Plug.",
    }),
  });
}

export type QuoteAnswer = { ok: true; status: "accepted" | "declined" } | { ok: false; error: string };

const loadQuote = (token: string) =>
  db.quote.findUnique({
    where: { token },
    include: {
      business: { select: { id: true, name: true, phone: true, email: true, alertEmail: true, owner: { select: { email: true } } } },
      enquiry: { select: { id: true, ref: true, name: true, email: true, phone: true, user: { select: { name: true, email: true, phone: true } } } },
    },
  });

/** Why a quote can't be answered any more, or null if it can. Expired quotes are marked as such here too. */
async function closed(q: NonNullable<Awaited<ReturnType<typeof loadQuote>>>, now = new Date()) {
  if (q.status === "accepted") return "You've already accepted this quote.";
  if (q.status === "declined") return "You've already declined this quote.";
  if (q.status === "withdrawn") return `${q.business.name} replaced this quote with a newer one. Check your email for it.`;
  if (q.status === "expired" || q.validUntil < now) {
    if (q.status === "sent") await db.quote.updateMany({ where: { id: q.id, status: "sent" }, data: { status: "expired" } });
    return `This quote expired on ${longDate(q.validUntil)}. Ask ${q.business.name} for a new one.`;
  }
  return null;
}

/** The customer accepts: the deal is recorded, the business is told and gets its fee link, the customer a summary. */
export async function acceptQuote(token: string): Promise<QuoteAnswer> {
  const q = await loadQuote(token);
  if (!q) return { ok: false, error: "We couldn't find this quote." };
  const why = await closed(q);
  if (why) return { ok: false, error: why };
  // Claim the quote first, so two clicks can't record two deals.
  const claimed = await db.quote.updateMany({ where: { id: q.id, status: "sent" }, data: { status: "accepted", respondedAt: new Date() } });
  if (!claimed.count) return { ok: false, error: "You've already answered this quote." };

  const e = q.enquiry;
  const deal = await createDeal({
    kind: "direct",
    requestId: null,
    enquiryId: e.id,
    customerContact: { name: e.name ?? e.user?.name ?? "", email: e.email ?? e.user?.email ?? null, phone: e.phone ?? e.user?.phone ?? null },
    businessId: q.business.id,
    businessName: q.business.name,
    description: q.description,
    valuePesewas: q.pricePesewas,
    customerRate: 0,
    businessRate: businessRate(),
    customer: null,
    business: { name: q.business.name, email: q.business.owner?.email ?? q.business.email, phone: q.business.phone },
    recordedById: null,
    source: "quote",
  });
  await db.$transaction([
    db.quote.update({ where: { id: q.id }, data: { dealId: deal.id } }),
    db.conciergeDeal.update({ where: { id: deal.id }, data: { customerStatus: "confirmed", customerRespondedAt: new Date() } }),
  ]);
  await sendDealThanks(deal.id);
  const fee = deal.fees[0];
  if (fee) {
    const full = await feeForEmail(fee.id);
    if (full) await sendFeeEmail(full);
  }
  const owner = alertEmailOf(q.business);
  if (owner)
    await sendEmail({
      to: owner,
      subject: `Quote accepted: ${q.description} (${q.ref})`,
      ...layout({
        heading: `${(e.name ?? e.user?.name ?? "Your customer").split(" ")[0]} accepted your quote`,
        intro: `The deal is recorded on The Plug. Go ahead with the work and agree payment directly with your customer, as usual.`,
        rows: [["For", q.description], ["Price", formatGhs(q.pricePesewas)], ["Their reference", e.ref], ["The Plug's fee", fee ? `${formatGhs(fee.amountPesewas)}: we've emailed you the link to pay it` : "None"]],
        button: { label: "See your deals", href: `${SITE_URL}/business/deals` },
      }),
    });
  notifyTeam(`Quote accepted: ${q.business.name}, ${formatGhs(q.pricePesewas)}`, `A customer accepted ${q.business.name}'s quote ${q.ref} (${q.description}) on ${e.ref}. The deal was recorded automatically.`, "/admin/fees");
  return { ok: true, status: "accepted" };
}

/** The customer declines, optionally saying why. The business is told. */
export async function declineQuote(token: string, reason: string): Promise<QuoteAnswer> {
  const q = await loadQuote(token);
  if (!q) return { ok: false, error: "We couldn't find this quote." };
  const why = await closed(q);
  if (why) return { ok: false, error: why };
  const note = reason.trim().slice(0, 500) || null;
  const claimed = await db.quote.updateMany({ where: { id: q.id, status: "sent" }, data: { status: "declined", declineReason: note, respondedAt: new Date() } });
  if (!claimed.count) return { ok: false, error: "You've already answered this quote." };
  const owner = alertEmailOf(q.business);
  if (owner)
    await sendEmail({
      to: owner,
      subject: `Quote declined: ${q.description} (${q.ref})`,
      ...layout({
        heading: "Your quote was declined",
        intro: `Your customer (${q.enquiry.ref}) declined your quote for ${q.description}.${note ? "" : " They didn't say why."} You can send a new one from the lead.`,
        rows: [["Their reason", note], ["Price quoted", formatGhs(q.pricePesewas)]],
        button: { label: "See your leads", href: `${SITE_URL}/business/leads` },
      }),
    });
  return { ok: true, status: "declined" };
}

/** Marks quotes past their date as expired (the daily job, #163). */
export async function expireQuotes(now = new Date()) {
  return (await db.quote.updateMany({ where: { status: "sent", validUntil: { lt: now } }, data: { status: "expired" } })).count;
}
