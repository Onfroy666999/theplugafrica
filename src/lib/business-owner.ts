import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAdmin, type AdminUser } from "./auth";
import { db } from "./db";
import { getUser, requireUser, type Visitor } from "./users";

// Business owners (issue #154): a visitor account linked to one business. They get the business area at /business.

const INCLUDE = {
  credentials: { orderBy: { position: "asc" as const } },
  services: { select: { id: true, slug: true, name: true } },
  waitlist: { select: { ref: true }, take: 1 },
  owner: { select: { email: true, name: true } },
  listingFee: true,
};

export const ownedBusiness = (u: { id: string }) => db.business.findUnique({ where: { ownerId: u.id }, include: INCLUDE });

export type OwnedBusiness = NonNullable<Awaited<ReturnType<typeof ownedBusiness>>>;

/**
 * "View as this business" (#156): a team member opens a business's dashboard exactly as its owner sees it, read-only.
 * The cookie only picks the business; the admin session is checked on every request.
 */
export const VIEW_AS_COOKIE = "plug_view_as";

async function viewingAs(): Promise<{ admin: AdminUser; business: OwnedBusiness } | null> {
  const id = (await cookies()).get(VIEW_AS_COOKIE)?.value;
  if (!id) return null;
  const admin = await getAdmin();
  if (!admin) return null;
  const business = await db.business.findUnique({ where: { id }, include: INCLUDE });
  return business ? { admin, business } : null;
}

/**
 * For /business pages: the owner and their business, or a team member viewing it (then `viewer` is set and every
 * form is hidden). Otherwise off to sign in, or to their personal account if they don't own a business.
 */
export async function requireOwner(next = "/business"): Promise<{ user: Visitor | null; business: OwnedBusiness; viewer: AdminUser | null }> {
  const view = await viewingAs();
  if (view) return { user: await getUser(), business: view.business, viewer: view.admin };
  const user = await requireUser(next);
  const business = await ownedBusiness(user);
  if (!business) redirect("/account");
  return { user, business, viewer: null };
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
