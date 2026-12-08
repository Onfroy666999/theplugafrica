import "server-only";
import { publicWhere } from "./data";
import { db } from "./db";
import { getMembership } from "./membership";
import { disableSubscription } from "./paystack";

// What a visitor does to their own account, shared by the website's actions and the API (issue #213), so the rules
// are written once.

/**
 * Deletes the account, its saved businesses, its sign-in codes and its app sessions. Requests already sent stay with
 * the team (they are the record of an introduction), but are no longer linked to an account.
 */
export async function deleteUser(u: { id: string; email: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  // A running membership is cancelled with Paystack first, so nobody keeps being charged for a deleted account.
  const m = await getMembership(u.id);
  if (m && ["active", "past_due"].includes(m.status) && !m.subscriptionCode)
    return { ok: false, error: "Your membership is still being set up with Paystack, so your account can't be deleted yet. Please try again in a few minutes." };
  if (m && ["active", "past_due", "pending"].includes(m.status) && m.subscriptionCode) {
    if (!m.emailToken || !(await disableSubscription(m.subscriptionCode, m.emailToken)))
      return { ok: false, error: "We couldn't cancel your membership with Paystack just now, so your account wasn't deleted. Please try again in a minute." };
  }
  await db.user.delete({ where: { id: u.id } });
  await db.signInCode.deleteMany({ where: { email: u.email } });
  return { ok: true };
}

/** Saves or unsaves a public business for this visitor. false when the business isn't listed. Safe to repeat. */
export async function setSaved(userId: string, slug: string, saved: boolean) {
  const b = await db.business.findFirst({ where: { slug, ...publicWhere() }, select: { id: true } });
  if (!b) return false;
  if (saved) await db.savedBusiness.upsert({ where: { userId_businessId: { userId, businessId: b.id } }, create: { userId, businessId: b.id }, update: {} });
  else await db.savedBusiness.deleteMany({ where: { userId, businessId: b.id } });
  return true;
}
