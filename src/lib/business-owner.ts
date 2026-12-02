import "server-only";
import { redirect } from "next/navigation";
import { db } from "./db";
import { requireUser, type Visitor } from "./users";

// Business owners (issue #154): a visitor account linked to one business. They get the business area at /business.

export const ownedBusiness = (u: Visitor) =>
  db.business.findUnique({
    where: { ownerId: u.id },
    include: { credentials: { orderBy: { position: "asc" } }, services: { select: { id: true, slug: true, name: true } }, waitlist: { select: { ref: true }, take: 1 } },
  });

export type OwnedBusiness = NonNullable<Awaited<ReturnType<typeof ownedBusiness>>>;

/** For /business pages: the signed-in owner and their business, or off to sign in / their account. */
export async function requireOwner(next = "/business") {
  const user = await requireUser(next);
  const business = await ownedBusiness(user);
  if (!business) redirect("/account");
  return { user, business };
}

/** Where a business is in getting listed, step by step. */
export function onboarding(b: Pick<OwnedBusiness, "documentsSentAt" | "agreementSignedAt" | "submittedAt" | "status" | "credentials">) {
  const checks = b.credentials.filter((c) => c.state === "verified").length;
  const steps = {
    documents: Boolean(b.documentsSentAt),
    agreement: Boolean(b.agreementSignedAt),
    listing: Boolean(b.submittedAt) || ["in_review", "verified"].includes(b.status),
    verified: b.status === "verified",
  };
  const done = Object.values(steps).filter(Boolean).length;
  return { steps, done, total: 4, checks, checksTotal: b.credentials.length, canBuildListing: steps.documents && steps.agreement };
}

/** The business's reference for emails to the team: its waitlist reference if it came from the waitlist. */
export const businessRef = (b: Pick<OwnedBusiness, "waitlist" | "slug">) => b.waitlist[0]?.ref ?? b.slug;
