import "server-only";
import { db } from "./db";
import { pushTo, pushToEmail } from "./push";
import { layout, sendEmail } from "./email";
import { addBusinessFee, createDeal, dealUrl, feeForEmail, sendFeeEmail, token } from "./fee-server";
import { businessRate, parseCedis } from "./fees";
import { formatGhs } from "./membership-plan";
import { notifyTeam } from "./notify";
import { expireQuotes } from "./quotes";
import { SITE_URL } from "./site";
import { runCityNews } from "./city-news";
import { runStockChecks } from "./stock-checks";
import { alertEmailOf } from "./business-emails";

// Follow-ups (issue #163, automatic deal recording B), run once a day by the scheduled job:
//  - "Did you go ahead?" to customers who contacted a business directly: 3 days after, then 10 days after if there's
//    no answer yet (or they were still talking). Yes + the price records a deal the business then confirms or disputes;
//    the business's fee is due only once it confirms.
//  - The deal reminder: a few days after the thank-you email, if the customer hasn't confirmed or reported yet.
//  - Quotes past their date are marked expired.
// Every email is claimed in the database before it's sent, so two runs (or both Workers) can't send it twice.

export const FIRST_FOLLOW_UP_DAYS = 3;
export const SECOND_FOLLOW_UP_DAYS = 10;
/** Contacts older than this never get a first follow-up (so switching this on doesn't email months of old leads). */
const OLDEST_DAYS = 30;
export const DEAL_REMINDER_DAYS = 4;
/** Per run and per kind, to stay well inside a Worker's time limit; the rest go the next day. */
const BATCH = 40;
const DAY = 86_400_000;

export const followUpUrl = (t: string) => `${SITE_URL}/follow-up/${t}`;
const ago = (now: Date, days: number) => new Date(now.getTime() - days * DAY);

const LEAD = {
  id: true, ref: true, name: true, email: true, followUpToken: true, userId: true,
  user: { select: { email: true, name: true } },
  business: { select: { name: true } },
} as const;

/** Leads a follow-up may go to: a listed real business, an email to write to, no deal and no live quote. */
const eligible = {
  businessId: { not: null },
  business: { status: { in: ["in_review", "verified"] }, isExample: false },
  OR: [{ email: { not: null } }, { user: { isNot: null } }],
  deals: { none: {} },
  quotes: { none: { status: { in: ["sent", "accepted"] } } },
  businessState: { not: "closed" },
};

async function sendFollowUp(e: { ref: string; name: string | null; email: string | null; followUpToken: string | null; userId?: string | null; user: { email: string; name: string | null } | null; business: { name: string } | null }, second: boolean) {
  const to = e.email ?? e.user?.email;
  if (!to || !e.followUpToken || !e.business) return false;
  // In the app too (issue #227): Home shows the same question as a card.
  const push = { title: `Did you go ahead with ${e.business.name}?`, body: "Tell us in a tap. It helps keep every business on The Plug honest.", url: "/" };
  await (e.userId ? pushTo(e.userId, "followUps", push) : pushToEmail(to, "followUps", push));
  const first = (e.name ?? e.user?.name ?? "").split(" ")[0];
  const link = followUpUrl(e.followUpToken);
  return sendEmail({
    to,
    subject: `${second ? "Still deciding? " : ""}Did you go ahead with ${e.business.name}? (${e.ref})`,
    ...layout({
      heading: second ? `Any news from ${e.business.name}?` : `Did you go ahead with ${e.business.name}?`,
      intro: `${first ? `${first}, you` : "You"} contacted ${e.business.name} through The Plug (${e.ref}). If you agreed a deal, tell us what it was for and the price: it takes a few seconds, and it means you can review them and tell us if anything goes wrong.`,
      button: { label: "Yes, we agreed a deal", href: `${link}?answer=yes` },
      secondary: { label: "Not yet, or no", href: link },
      footer: "You pay the business directly, never The Plug, and telling us costs you nothing. We won't ask again after this.",
    }),
  });
}

async function sendDealReminder(d: { customerEmail: string | null; customerName: string | null; customerToken: string | null; businessName: string; description: string }) {
  if (!d.customerEmail || !d.customerToken) return false;
  const first = d.customerName?.split(" ")[0];
  return sendEmail({
    to: d.customerEmail,
    subject: `How did it go with ${d.businessName}?`,
    ...layout({
      heading: `How did it go with ${d.businessName}?`,
      intro: `${first ? `${first}, a` : "A"} few days ago we sent you the summary of your deal for ${d.description}. Once the work is done, please confirm it and leave a short review, or tell us if something isn't right.`,
      button: { label: "Confirm and review", href: dealUrl(d.customerToken) },
      secondary: { label: "Report an issue", href: `${dealUrl(d.customerToken)}?issue=1` },
      footer: "Only The Plug's team sees a report. This is the only reminder we'll send.",
    }),
  });
}

/** The daily job. Returns what it did, for the logs and the tests. */
export async function runDailyJobs(now = new Date()) {
  const out = { firstFollowUps: 0, secondFollowUps: 0, dealReminders: 0, quotesExpired: 0 };
  out.quotesExpired = await expireQuotes(now);

  const firsts = await db.enquiry.findMany({
    where: { ...eligible, followUp1At: null, followUpAnswer: null, createdAt: { lte: ago(now, FIRST_FOLLOW_UP_DAYS), gte: ago(now, OLDEST_DAYS) } },
    orderBy: { createdAt: "asc" },
    take: BATCH,
    select: LEAD,
  });
  for (const e of firsts) {
    const t = e.followUpToken ?? token();
    const claimed = await db.enquiry.updateMany({ where: { id: e.id, followUp1At: null }, data: { followUp1At: now, followUpToken: t } });
    if (claimed.count && (await sendFollowUp({ ...e, followUpToken: t }, false))) out.firstFollowUps++;
  }

  const seconds = await db.enquiry.findMany({
    where: {
      ...eligible,
      followUp1At: { not: null, lte: ago(now, SECOND_FOLLOW_UP_DAYS - FIRST_FOLLOW_UP_DAYS - 2) },
      followUp2At: null,
      AND: [{ OR: [{ followUpAnswer: null }, { followUpAnswer: "talking" }] }],
      createdAt: { lte: ago(now, SECOND_FOLLOW_UP_DAYS) },
    },
    orderBy: { createdAt: "asc" },
    take: BATCH,
    select: LEAD,
  });
  for (const e of seconds) {
    const claimed = await db.enquiry.updateMany({ where: { id: e.id, followUp2At: null }, data: { followUp2At: now } });
    if (claimed.count && (await sendFollowUp(e, true))) out.secondFollowUps++;
  }

  const deals = await db.conciergeDeal.findMany({
    where: { customerStatus: "awaiting", customerEmail: { not: null }, customerToken: { not: null }, reminderSentAt: null, thanksSentAt: { lte: ago(now, DEAL_REMINDER_DAYS) }, createdAt: { gte: ago(now, 60) } },
    orderBy: { createdAt: "asc" },
    take: BATCH,
    select: { id: true, customerEmail: true, customerName: true, customerToken: true, businessName: true, description: true },
  });
  for (const d of deals) {
    const claimed = await db.conciergeDeal.updateMany({ where: { id: d.id, reminderSentAt: null }, data: { reminderSentAt: now } });
    if (claimed.count && (await sendDealReminder(d))) out.dealReminders++;
  }

  // Items for sale unchanged for a month: "Still for sale?" (#224). Newly verified businesses: "New in Accra" (#227).
  return { ...out, ...(await runStockChecks(now)), ...(await runCityNews(now)) };
}

export type FollowUpAnswer = { ok: true } | { ok: false; error: string; field?: string; code: "invalid" | "not_found" | "answered" };

/** The customer's answer from the follow-up page. "yes" needs what the deal was for and its price. */
export function answerFollowUp(t: string, answer: string, deal: { description?: string; value?: string } = {}): Promise<FollowUpAnswer> {
  return answerContact({ followUpToken: t }, answer, deal);
}

/**
 * The same answer from the apps' "Did you go ahead?" card (#219), for a contact the signed-in person made. One set of
 * rules for both: a "yes" records the deal exactly as the follow-up page does.
 */
export function answerOwnContact(userId: string, ref: string, answer: string, deal: { description?: string; value?: string } = {}): Promise<FollowUpAnswer> {
  return answerContact({ ref, userId }, answer, deal);
}

async function answerContact(where: { followUpToken: string } | { ref: string; userId: string }, answer: string, deal: { description?: string; value?: string }): Promise<FollowUpAnswer> {
  if (!["yes", "talking", "no"].includes(answer)) return { ok: false, code: "invalid", error: "Choose an answer." };
  const e = await db.enquiry.findFirst({
    where,
    select: {
      id: true, ref: true, name: true, email: true, phone: true, followUpAnswer: true,
      user: { select: { name: true, email: true, phone: true } },
      business: { select: { id: true, name: true, alertEmail: true, owner: { select: { email: true } } } },
      _count: { select: { deals: true } },
    },
  });
  if (!e?.business) return { ok: false, code: "not_found", error: "We couldn't find this contact." };
  if (e._count.deals) return { ok: false, code: "answered", error: "This deal is already recorded. Thank you." };
  if (answer !== "yes") {
    await db.enquiry.update({ where: { id: e.id }, data: { followUpAnswer: answer, followUpAnsweredAt: new Date() } });
    return { ok: true };
  }

  const description = (deal.description ?? "").trim().slice(0, 200);
  if (description.length < 3) return { ok: false, code: "invalid", error: "Say what the deal was for.", field: "description" };
  const value = parseCedis(deal.value);
  if (!value) return { ok: false, code: "invalid", error: "Enter the price you agreed in cedis, for example 1200 or 1,200.50.", field: "value" };
  // Claim the answer first: a double click can't record two deals.
  const claimed = await db.enquiry.updateMany({ where: { id: e.id, OR: [{ followUpAnswer: null }, { followUpAnswer: { not: "yes" } }] }, data: { followUpAnswer: "yes", followUpAnsweredAt: new Date() } });
  if (!claimed.count) return { ok: false, code: "answered", error: "You've already told us about this deal. Thank you." };

  const b = e.business;
  const created = await createDeal({
    kind: "direct",
    requestId: null,
    enquiryId: e.id,
    customerContact: { name: e.name ?? e.user?.name ?? "", email: e.email ?? e.user?.email ?? null, phone: e.phone ?? e.user?.phone ?? null },
    businessId: b.id,
    businessName: b.name,
    description,
    valuePesewas: value,
    customerRate: 0,
    businessRate: businessRate(),
    customer: null,
    business: null, // no fee until the business confirms
    recordedById: null,
    source: "customer",
    businessStatus: "awaiting",
  });
  await db.conciergeDeal.update({ where: { id: created.id }, data: { customerStatus: "confirmed", customerRespondedAt: new Date() } });

  const alertTo = alertEmailOf(b);
  if (alertTo)
    await sendEmail({
      to: alertTo,
      subject: `Please confirm a deal: ${description} (${e.ref})`,
      ...layout({
        heading: "A customer told us you agreed a deal",
        intro: `Your customer from The Plug (${e.ref}) says you agreed the deal below. Please confirm it, or tell us if it isn't right. The Plug's fee is due only once you confirm.`,
        rows: [["For", description], ["Price", formatGhs(value)], ["Their reference", e.ref]],
        button: { label: "Confirm or dispute it", href: `${SITE_URL}/business/deals` },
      }),
    });
  notifyTeam(
    `Customer reported a deal with ${b.name}: ${formatGhs(value)}`,
    `The customer on ${e.ref} says they agreed ${formatGhs(value)} with ${b.name} for ${description}. ${b.owner ? "The business has been asked to confirm it in its dashboard." : "This business has no owner account: confirm it with them and mark it in Admin › Fees."}`,
    "/admin/fees",
  );
  return { ok: true };
}

export type DealResponse = { ok: true } | { ok: false; error: string };

/**
 * The business (or the team for it) confirms or disputes a deal the customer reported. Confirming adds the business's
 * fee and emails its pay link; disputing tells the team, who follow it up.
 */
export async function respondToReportedDeal(dealId: string, businessId: string | null, response: "confirmed" | "disputed", note: string, feeTo: { name: string; email: string | null; phone: string | null }): Promise<DealResponse> {
  const d = await db.conciergeDeal.findFirst({ where: { id: dealId, ...(businessId ? { businessId } : {}) }, select: { id: true, businessName: true, description: true, valuePesewas: true, businessStatus: true, enquiry: { select: { ref: true } } } });
  if (!d) return { ok: false, error: "That deal isn't one of yours." };
  const clean = note.trim().slice(0, 500) || null;
  if (response === "disputed" && !clean) return { ok: false, error: "Tell us what isn't right, so our team can sort it out." };
  const claimed = await db.conciergeDeal.updateMany({ where: { id: d.id, businessStatus: "awaiting" }, data: { businessStatus: response, businessRespondedAt: new Date(), businessNote: clean } });
  if (!claimed.count) return { ok: false, error: "This deal has already been answered." };
  if (response === "confirmed") {
    const fee = await addBusinessFee(d.id, feeTo);
    if (fee) {
      const full = await feeForEmail(fee.id);
      if (full) await sendFeeEmail(full);
    }
  } else {
    notifyTeam(`${d.businessName} disputes a deal the customer reported`, `${d.businessName} says the deal on ${d.enquiry?.ref ?? "a contact"} (${d.description}, ${formatGhs(d.valuePesewas)}) isn't right: "${clean}". Contact both sides.`, "/admin/fees");
  }
  return { ok: true };
}
