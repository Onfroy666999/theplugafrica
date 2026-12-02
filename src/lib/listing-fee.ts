import "server-only";
import { db } from "./db";
import { notifyTeam } from "./notify";
import { listingPlanCode, type PaystackTransaction } from "./paystack";
import { normaliseEmail } from "./signin-code";
import type { PaystackEvent } from "./membership";

// The monthly listing fee (issue #156): a Paystack subscription on the listing plan, paid by the business owner once
// the business is Verified. It works like the concierge membership (#83), keyed by business instead of by person.

export const getListingFee = (businessId: string) => db.listingSubscription.findUnique({ where: { businessId } });

/** Paying now, or within the paid month after cancelling or a failed charge. */
export function listingFeePaid(s: { status: string; currentPeriodEnd: Date | null } | null | undefined, now = new Date()) {
  if (!s) return false;
  if (s.status === "active") return true;
  if (["non_renewing", "past_due", "cancelled"].includes(s.status)) return Boolean(s.currentPeriodEnd && s.currentPeriodEnd > now);
  return false;
}

/** Can start (or restart) a subscription: nothing running and nothing still paid for. */
export const canStartListingFee = (s: { status: string; currentPeriodEnd: Date | null } | null | undefined, now = new Date()) =>
  !s || (s.status !== "active" && s.status !== "past_due" && !listingFeePaid(s, now));

const planOf = (p: PaystackTransaction["plan"], o?: PaystackTransaction["plan_object"]) => (typeof p === "string" ? p : (p?.plan_code ?? o?.plan_code ?? null));

/**
 * Back from checkout: a successful payment on the listing plan by the owner starts the subscription. Only a checkout
 * that was started (pending) can be confirmed, with a payment made after it started.
 */
export async function confirmListingCheckout(businessId: string, email: string, t: PaystackTransaction | null) {
  if (!t || t.status !== "success") return false;
  if (normaliseEmail(t.customer?.email ?? "") !== normaliseEmail(email)) return false;
  if (planOf(t.plan, t.plan_object) !== listingPlanCode()) return false;
  const s = await getListingFee(businessId);
  if (!s || s.status !== "pending") return false;
  if (t.paid_at && new Date(t.paid_at).getTime() < s.updatedAt.getTime() - 60_000) return false;
  await activate(businessId, { customerCode: t.customer?.customer_code ?? null, lastEvent: "checkout" });
  return true;
}

async function activate(businessId: string, data: { customerCode?: string | null; subscriptionCode?: string | null; emailToken?: string | null; currentPeriodEnd?: Date | null; lastEvent: string }) {
  const before = await getListingFee(businessId);
  const fresh = !before || !listingFeePaid(before);
  const set = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined && v !== null));
  await db.listingSubscription.upsert({
    where: { businessId },
    create: { businessId, status: "active", planCode: listingPlanCode(), startedAt: new Date(), ...set },
    update: { status: "active", planCode: listingPlanCode(), cancelledAt: null, ...(fresh && { startedAt: new Date() }), ...set },
  });
  if (fresh) {
    const b = await db.business.findUnique({ where: { id: businessId }, select: { name: true } });
    if (b) notifyTeam(`${b.name} started paying the listing fee`, `${b.name} set up its monthly listing fee through Paystack.`, `/admin/businesses/${businessId}`);
  }
}

/** Is this webhook event about a listing fee? By its plan, or by a subscription we already hold for a business. */
export async function isListingEvent(e: PaystackEvent) {
  const d = e.data ?? {};
  const plan = typeof d.plan === "string" ? d.plan : (d.plan?.plan_code ?? d.subscription?.plan?.plan_code);
  if (plan) return Boolean(listingPlanCode()) && plan === listingPlanCode();
  const code = d.subscription_code ?? d.subscription?.subscription_code;
  return code ? Boolean(await db.listingSubscription.findUnique({ where: { subscriptionCode: code }, select: { id: true } })) : false;
}

const date = (s?: string | null) => (s ? new Date(s) : undefined);

/** Applies one webhook event for a listing fee. The business is found by its subscription, else by its owner's email. */
export async function applyListingEvent(e: PaystackEvent): Promise<string> {
  const d = e.data ?? {};
  const sub = d.subscription ?? d;
  const code = d.subscription_code ?? d.subscription?.subscription_code;
  let businessId = code ? (await db.listingSubscription.findUnique({ where: { subscriptionCode: code }, select: { businessId: true } }))?.businessId : undefined;
  if (!businessId) {
    const email = normaliseEmail(d.customer?.email ?? "");
    const owner = email ? await db.user.findUnique({ where: { email }, select: { business: { select: { id: true } } } }) : null;
    businessId = owner?.business?.id;
  }
  if (!businessId) return "ignored: no business for this listing fee";
  const where = { businessId };

  switch (e.event) {
    case "subscription.create":
      await activate(businessId, { subscriptionCode: d.subscription_code, emailToken: d.email_token, customerCode: d.customer?.customer_code, currentPeriodEnd: date(d.next_payment_date), lastEvent: e.event });
      return "listing active";
    case "charge.success":
      await activate(businessId, { customerCode: d.customer?.customer_code, lastEvent: e.event });
      return "listing active";
    case "invoice.create":
    case "invoice.update":
      if (!d.paid) return "ignored: unpaid invoice";
      await activate(businessId, { currentPeriodEnd: date(sub.next_payment_date), subscriptionCode: sub.subscription_code, lastEvent: e.event });
      return "listing active";
    case "invoice.payment_failed":
      await db.listingSubscription.updateMany({ where, data: { status: "past_due", lastEvent: e.event } });
      await db.listingSubscription.updateMany({ where: { ...where, currentPeriodEnd: null }, data: { currentPeriodEnd: new Date() } });
      return "listing past_due";
    case "subscription.not_renew":
      await db.listingSubscription.updateMany({ where, data: { status: "non_renewing", currentPeriodEnd: date(d.next_payment_date), lastEvent: e.event } });
      return "listing non_renewing";
    case "subscription.disable":
      await db.listingSubscription.updateMany({ where, data: { status: "cancelled", cancelledAt: new Date(), lastEvent: e.event } });
      return "listing cancelled";
    default:
      return `ignored: ${e.event}`;
  }
}

/** One line for the owner and the admin. */
export function describeListingFee(s: { status: string; currentPeriodEnd: Date | null } | null | undefined, now = new Date()) {
  const d = (x: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Accra" }).format(x);
  if (!s || s.status === "pending") return "Not set up yet";
  if (s.status === "active") return s.currentPeriodEnd ? `Paid monthly · next payment ${d(s.currentPeriodEnd)}` : "Paid monthly";
  if (s.status === "past_due") return "The last payment failed: please update your card";
  if (listingFeePaid(s, now)) return `Cancelled · paid until ${d(s.currentPeriodEnd!)}`;
  return "Cancelled";
}
