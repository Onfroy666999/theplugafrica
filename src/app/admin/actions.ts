"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { endSession, getAdmin, requireAdmin, startSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { saveDetails, savePractical, savePriceList, type ExtrasResult } from "@/lib/listing-extras";
import { answerStillForSale, copyItem, deleteItem, importItems, saveItem, setItemStatus, type ImportResult, type ItemResult } from "@/lib/sale-items-server";
import { VIEW_AS_COOKIE } from "@/lib/business-owner";
import { parseImages } from "@/lib/data";
import { notifyBusinessVerified, notifyTeam } from "@/lib/notify";
import { db } from "@/lib/db";
import { pushTo } from "@/lib/push";
import { clear, hit, unhit, visitorId } from "@/lib/protect";
import { storePhotos } from "@/lib/photo-upload";
import { claimSecondStep } from "@/lib/two-step";
import { deleteFromStorage, isAllowedPhoto, listStorageFiles, storageEnabled } from "@/lib/storage";
import { AVAILABILITY, type Availability } from "@/lib/availability";
import { CATS, LISTING_CATS, getCat, listsBusinesses } from "@/lib/directory";
import { BUSINESS_STATUS, CONCIERGE_STATUS, CREDENTIAL_STATE, ENQUIRY_STATUS, WAITLIST_STATUS, CONTACT_STATUS, canBeVerified, find, values } from "@/lib/status";

/* ---------------- Sign in / out ---------------- */

// Sign-in throttle, counted in the database so every Cloudflare isolate shares it (issues #7, #94):
// - 5 attempts per email from one visitor in 15 minutes;
// - 20 attempts per email from anywhere in an hour, so changing IP address doesn't give unlimited guesses.
// Each attempt is counted before the password is checked (in one SQL statement), so parallel requests can't all get a
// guess in. A correct sign-in clears the visitor's count: Kenneth signing in normally never meets the limit.
const LOGIN_WINDOW_S = 15 * 60;
const LOGIN_MAX = 5;
const EMAIL_WINDOW_S = 60 * 60;
const EMAIL_MAX = 20;
// Compared against when an email is unknown, so timing doesn't reveal which emails exist. A fixed hash of a random,
// discarded string: hashing one at runtime cost a second slow bcrypt run in every new Worker instance (issue #65).
const DUMMY_HASH = "$2b$12$maf4o8ehDUChsltPClrNCOw/UF/hbJTA.ucl2JXvmNRl7J5APlC4u";

/**
 * Signs in. Returns { ok: true } and the browser then opens the admin, or an error to show (issue #65). An account with
 * two-step sign-in on (issue #201) gets `step: "code"` after the right password: the form then sends the email, the
 * password and the code together, so nothing is signed in or remembered between the two steps.
 */
export async function login(_: unknown, fd: FormData): Promise<{ ok: true } | { ok?: false; error?: string; email: string; step?: "code" }> {
  const email = String(fd.get("email") ?? "").toLowerCase().trim();
  const password = String(fd.get("password") ?? "");
  const key = `login:${email}:${await visitorId()}`;
  const emailKey = `login-email:${email}`;
  const [mine, all] = await Promise.all([hit(key, LOGIN_WINDOW_S), hit(emailKey, EMAIL_WINDOW_S)]);
  if (mine > LOGIN_MAX || all > EMAIL_MAX) {
    // The first time an account is locked from everywhere, tell the team: someone may be guessing its password.
    if (all === EMAIL_MAX + 1 && (await db.admin.findUnique({ where: { email }, select: { id: true } })))
      notifyTeam(
        "Admin sign-in paused after many wrong passwords",
        `${email} had more than ${EMAIL_MAX} wrong sign-in attempts in an hour, from one or more places, so signing in to it is paused for up to an hour. If that wasn't you, an owner can send a new password link from Admin › Team.`,
        "/admin/team",
      );
    return { error: "Too many attempts. Wait a while and try again.", email };
  }

  const admin = email ? await db.admin.findUnique({ where: { email } }) : null;
  const ok = await bcrypt.compare(password, admin?.passwordHash ?? DUMMY_HASH);
  if (!admin || !ok) return { error: "That email and password don't match.", email };
  if (admin.totpEnabledAt) {
    const code = String(fd.get("code") ?? "").trim();
    if (!code) {
      // The password was right and no code has been guessed yet: this request doesn't count as an attempt.
      await Promise.all([unhit(key), unhit(emailKey)]);
      return { step: "code", email };
    }
    // A wrong code stays counted like a wrong password, so codes can't be guessed in bulk either.
    const used = await claimSecondStep(admin, code);
    if (!used) return { step: "code", error: "That code isn't right, or has been used already. Wait for the next one and try again.", email };
    if (used === "recovery") {
      const left = admin.recoveryCodes.length - 1;
      await audit(admin, "auth.recovery_code", `Signed in with a recovery code (${left} left)`, { type: "admin", id: admin.id });
    }
  }
  // Signed in: this visitor starts afresh, and this attempt comes off the account's count, so only wrong passwords add
  // up there (Kenneth signing in on several devices never pauses his own account).
  await Promise.all([clear(key), unhit(emailKey)]);
  await db.admin.update({ where: { id: admin.id }, data: { lastSignInAt: new Date() } });
  await audit(admin, "auth.sign_in", "Signed in");
  await startSession(admin);
  return { ok: true };
}

export async function logout() {
  // Signing out ends the session on the server too (#191): a copy of the cookie stops working, on every device.
  const me = await getAdmin();
  // Just over a second ahead: session checks allow a second of slack (token times are whole seconds), and a session
  // started moments before signing out must end too.
  if (me) await db.admin.update({ where: { id: me.id }, data: { sessionsSince: new Date(Date.now() + 1100) } });
  await endSession();
  redirect("/admin/login");
}

/* ---------------- Businesses ---------------- */

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80);

const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

const BusinessSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Add the business name").max(160),
  slug: z.string().trim().max(80).optional(),
  // Concierge-only categories (Business, #36) take listings only in their listing services (Lawyers, #132).
  category: z.enum(LISTING_CATS.map((c) => c.key) as [string, ...string[]]),
  mediated: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  availability: z.enum(AVAILABILITY.map((a) => a.value) as [Availability, ...Availability[]]).default("available"),
  kind: z.string().trim().min(2, "Add what kind of business it is").max(80),
  city: z.string().trim().min(2, "Add the city").max(60),
  area: z.string().trim().min(2, "Add the area or neighbourhood").max(80),
  blurb: z.string().trim().min(10, "Add a one-line summary").max(200),
  about: z.string().trim().min(20, "Add a fuller description").max(4000),
  price: z.string().trim().max(80).default("Price on request"),
  responds: z.string().trim().max(80).default("Usually replies within a day"),
  languages: z.string().trim().max(120).default("English"),
  phone: opt(40),
  whatsapp: opt(40),
  email: z.union([z.literal(""), z.email("Check the email address")]).optional().transform((v) => v || null),
  status: z.enum(values(BUSINESS_STATUS)),
  images: z.string().transform((s, ctx) => {
    try {
      const v = JSON.parse(s);
      if (Array.isArray(v) && v.every((x) => typeof x === "string" && isAllowedPhoto(x))) return v as string[];
    } catch {}
    ctx.addIssue({ code: "custom", message: "Images are invalid" });
    return z.NEVER;
  }),
  services: z
    .string()
    .default("[]")
    .transform((s, ctx) => {
      try {
        return z.array(z.string().min(1).max(40)).max(30).parse(JSON.parse(s));
      } catch {}
      ctx.addIssue({ code: "custom", message: "Services are invalid" });
      return z.NEVER;
    }),
  /** Waitlist entry this business was created from (issue #67); marked Listed once the business exists. */
  fromWaitlist: z.string().max(40).optional(),
  credentials: z.string().transform((s, ctx) => {
    try {
      const v = z.array(z.object({ label: z.string().trim().min(1).max(160), state: z.enum(values(CREDENTIAL_STATE)) })).parse(JSON.parse(s));
      return v;
    } catch {}
    ctx.addIssue({ code: "custom", message: "Credentials are invalid" });
    return z.NEVER;
  }),
});

export type SaveResult = { ok: true; id: string } | { ok: false; error: string; field?: string };

/** Readable names for the fields the activity log reports as changed. */
const BUSINESS_FIELDS: Record<string, string> = {
  name: "name", slug: "web address", category: "category", kind: "kind", city: "city", area: "area", blurb: "summary", about: "description",
  price: "price", responds: "response time", languages: "languages", phone: "phone", whatsapp: "WhatsApp", email: "email", status: "status",
  mediated: "contact through the concierge only", availability: "availability",
};
const statusLabel = (v: string) => find(BUSINESS_STATUS, v).label;

export async function saveBusiness(fd: FormData): Promise<SaveResult> {
  const admin = await requireAdmin("edit");
  const parsed = BusinessSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue.message, field: String(issue.path[0] ?? "") };
  }
  const { id, credentials, images, services: serviceIds, slug: rawSlug, fromWaitlist, ...d } = parsed.data;
  const slug = slugify(rawSlug || d.name);
  if (!slug) return { ok: false, error: "Add a web address (slug)", field: "slug" };
  const clash = await db.business.findUnique({ where: { slug }, select: { id: true } });
  if (clash && clash.id !== id) return { ok: false, error: `Another business already uses the address /listing/${slug}`, field: "slug" };
  if (d.status === "verified" && !canBeVerified(credentials))
    return { ok: false, error: "Every credential must be Checked before a business can be marked Verified.", field: "status" };

  // Services must belong to the business's category; at least one is required when the category has services.
  const chosen = await db.service.findMany({ where: { id: { in: serviceIds }, category: d.category }, select: { id: true, slug: true } });
  if (chosen.length !== serviceIds.length) return { ok: false, error: "Some chosen services belong to another category. Re-check the services.", field: "services" };
  // In Business, only the listing services (Lawyers) take businesses; the rest are delivered by The Plug (#132).
  if (chosen.some((s) => !listsBusinesses(d.category, s.slug))) return { ok: false, error: "That service is delivered by The Plug itself and can't list businesses.", field: "services" };
  const valid = chosen.map((s) => ({ id: s.id }));
  if (!valid.length && (await db.service.count({ where: { category: d.category } })) > 0)
    return { ok: false, error: "Choose at least one service so visitors can find this business.", field: "services" };

  const before = id
    ? await db.business.findUnique({ where: { id }, include: { credentials: { orderBy: { position: "asc" } }, services: { select: { id: true } } } })
    : null;
  const data = { ...d, slug, images: JSON.stringify(images), services: { set: valid } };
  // One transaction (issue #94): the business and its credentials are saved together or not at all, and a status
  // change running at the same moment waits for it instead of seeing the credentials half-replaced.
  const saved = await db.$transaction(async (tx) => {
    const b = id
      ? await tx.business.update({ where: { id }, data })
      : await tx.business.create({ data: { ...d, slug, images: JSON.stringify(images), services: { connect: valid } } });
    await tx.credential.deleteMany({ where: { businessId: b.id } });
    if (credentials.length) await tx.credential.createMany({ data: credentials.map((c, i) => ({ ...c, businessId: b.id, position: i })) });
    // A new web address: the old one keeps working as a redirect (issue #94). The new address is never an alias.
    if (before && before.slug !== slug) {
      await tx.slugAlias.upsert({ where: { slug: before.slug }, create: { slug: before.slug, businessId: b.id }, update: { businessId: b.id } });
    }
    await tx.slugAlias.deleteMany({ where: { slug } });
    return b;
  });

  const target = { type: "business", id: saved.id };
  if (!before) {
    await audit(admin, "business.create", `Added ${saved.name} (${statusLabel(saved.status)})${fromWaitlist ? " from the waitlist" : ""}`, target);
    if (fromWaitlist) {
      const w = await db.waitlistEntry.updateMany({ where: { id: fromWaitlist, status: { not: "onboarded" } }, data: { status: "onboarded" } });
      if (w.count) await audit(admin, "inbox.status", `Waitlist: ${saved.name} marked Listed`, { type: "waitlist", id: fromWaitlist });
      revalidatePath("/admin/waitlist");
    }
  }
  else {
    const after: Record<string, unknown> = { ...d, slug };
    const changed = Object.entries(BUSINESS_FIELDS)
      .filter(([k]) => String((before as Record<string, unknown>)[k] ?? "") !== String(after[k] ?? ""))
      .map(([k, label]) => (k === "status" ? `status (${statusLabel(before.status)} → ${statusLabel(d.status)})` : label));
    if (before.images !== JSON.stringify(images)) changed.push("photos");
    if (JSON.stringify(before.credentials.map((c) => [c.label, c.state])) !== JSON.stringify(credentials.map((c) => [c.label, c.state]))) changed.push("credentials");
    if (before.services.map((x) => x.id).sort().join() !== valid.map((x) => x.id).sort().join()) changed.push("services");
    if (changed.length) await audit(admin, "business.update", `Edited ${saved.name}: ${changed.join(", ")}`, target);
  }

  await tellOwnerIfVerified(saved.id);
  revalidatePath("/admin/businesses");
  return { ok: true, id: saved.id };
}

export async function setBusinessStatus(id: string, status: string) {
  const admin = await requireAdmin("edit");
  if (!z.enum(values(BUSINESS_STATUS)).safeParse(status).success) return { ok: false as const, error: "Unknown status." };
  // Locks the business while checking its credentials, so a save in progress finishes first (issue #94).
  const result = await db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ name: string; status: string }[]>`SELECT "name", "status" FROM "Business" WHERE "id" = ${id} FOR UPDATE`;
    const before = locked[0];
    if (!before) return { error: "This business no longer exists." };
    if (status === "verified") {
      const creds = await tx.credential.findMany({ where: { businessId: id }, select: { state: true } });
      if (!canBeVerified(creds)) return { error: "Check every credential before marking Verified." };
    }
    await tx.business.update({ where: { id }, data: { status } });
    return { before };
  });
  if ("error" in result) return { ok: false as const, error: result.error as string };
  const before = result.before;
  if (before && before.status !== status)
    await audit(admin, "business.status", `Changed ${before.name} from ${statusLabel(before.status)} to ${statusLabel(status)}`, { type: "business", id });
  await tellOwnerIfVerified(id);
  revalidatePath("/admin/businesses");
  return { ok: true as const };
}

/** The first time a business with an owner becomes Verified, email the owner (issue #154). Once only. */
async function tellOwnerIfVerified(id: string) {
  // When it first became Verified: the daily job tells people in its city about it (issue #227).
  await db.business.updateMany({ where: { id, status: "verified", verifiedAt: null }, data: { verifiedAt: new Date() } });
  const b = await db.business.findUnique({ where: { id }, select: { name: true, slug: true, status: true, verifiedEmailedAt: true, owner: { select: { email: true } } } });
  if (!b || b.status !== "verified" || !b.owner || b.verifiedEmailedAt) return;
  const claimed = await db.business.updateMany({ where: { id, verifiedEmailedAt: null }, data: { verifiedEmailedAt: new Date() } });
  if (claimed.count) notifyBusinessVerified({ email: b.owner.email, business: b.name, slug: b.slug });
}

export async function deleteBusiness(id: string) {
  const admin = await requireAdmin("delete");
  const b = await db.business.delete({ where: { id }, select: { name: true } });
  await audit(admin, "business.delete", `Deleted ${b.name}`, { type: "business", id });
  revalidatePath("/admin/businesses");
  redirect("/admin/businesses");
}

/* ---------------- Image upload ---------------- */

/** Admin photo uploads (issue #3): Supabase Storage when configured, otherwise public/uploads on a local server. */
export async function uploadImages(fd: FormData): Promise<{ ok: true; paths: string[] } | { ok: false; error: string }> {
  const admin = await requireAdmin("edit");
  const r = await storePhotos(fd.getAll("files"));
  if (r.ok) await audit(admin, "photos.upload", `Uploaded ${r.paths.length} ${r.paths.length === 1 ? "photo" : "photos"}`);
  return r;
}

/* ---------------- Inboxes ---------------- */

const INBOX = {
  enquiry: { statuses: ENQUIRY_STATUS, path: "/admin/enquiries", label: "Enquiry" },
  concierge: { statuses: CONCIERGE_STATUS, path: "/admin/concierge", label: "Concierge request" },
  waitlist: { statuses: WAITLIST_STATUS, path: "/admin/waitlist", label: "Waitlist entry" },
  contact: { statuses: CONTACT_STATUS, path: "/admin/messages", label: "Message" },
} as const;
export type InboxKind = keyof typeof INBOX;

/** Reference and status of an inbox record, for the activity log. */
function inboxRecord(kind: InboxKind, id: string) {
  const q = { where: { id }, select: { ref: true, status: true } };
  if (kind === "enquiry") return db.enquiry.findUnique(q);
  if (kind === "concierge") return db.conciergeRequest.findUnique(q);
  if (kind === "waitlist") return db.waitlistEntry.findUnique(q);
  return db.contactMessage.findUnique(q);
}

export async function updateInbox(kind: InboxKind, id: string, patch: { status?: string; notes?: string }) {
  const admin = await requireAdmin("edit");
  if (!Object.hasOwn(INBOX, kind)) return { ok: false as const, error: "Unknown inbox." };
  const cfg = INBOX[kind];
  const before = await inboxRecord(kind, id);
  if (!before) return { ok: false as const, error: "This entry was deleted." };
  const data: { status?: string; notes?: string | null } = {};
  if (patch.status !== undefined) {
    const s = z.enum(values(cfg.statuses)).safeParse(patch.status);
    if (!s.success) return { ok: false as const, error: "Unknown status." };
    data.status = s.data;
  }
  if (patch.notes !== undefined) data.notes = patch.notes.trim().slice(0, 4000) || null;
  if (kind === "enquiry") await db.enquiry.update({ where: { id }, data });
  if (kind === "concierge") {
    const r = await db.conciergeRequest.update({ where: { id }, data, select: { ref: true, userId: true, status: true } });
    // The person who asked hears when their request moves on (issue #227).
    if (data.status && data.status !== before.status && (r.status === "in_progress" || r.status === "done"))
      await pushTo(r.userId, "replies", {
        title: r.status === "done" ? "Your concierge request is done" : "A concierge is on your request",
        body: `${r.ref}: ${r.status === "done" ? "marked done. Tell us how it went." : "now in progress. We'll keep you posted."}`,
        url: "/requests",
      });
  }
  if (kind === "waitlist") await db.waitlistEntry.update({ where: { id }, data });
  if (kind === "contact") await db.contactMessage.update({ where: { id }, data });
  const label = (v: string) => cfg.statuses.find((x) => x.value === v)?.label ?? v;
  const target = { type: kind, id };
  if (before && data.status && data.status !== before.status)
    await audit(admin, "inbox.status", `${cfg.label} ${before.ref}: ${label(before.status)} → ${label(data.status)}`, target);
  if (before && patch.notes !== undefined) await audit(admin, "inbox.notes", `Edited notes on ${cfg.label.toLowerCase()} ${before.ref}`, target);
  revalidatePath(cfg.path);
  revalidatePath("/admin");
}

/** Owners can delete an inbox entry, for spam and tests (issue #67). */
export async function deleteInboxItem(kind: InboxKind, id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await requireAdmin("delete");
  if (!Object.hasOwn(INBOX, kind)) return { ok: false, error: "Unknown inbox." };
  const cfg = INBOX[kind];
  const before = await inboxRecord(kind, id);
  if (!before) return { ok: true };
  if (kind === "enquiry") {
    // A direct deal recorded on it (#144) is the record of fees owed or paid: it keeps its enquiry.
    if (await db.conciergeDeal.count({ where: { enquiryId: id } })) return { ok: false, error: "This enquiry has a recorded deal with fees, so it can't be deleted." };
    await db.enquiry.delete({ where: { id } });
  }
  if (kind === "concierge") {
    // A recorded deal is the record of fees owed or paid (#84): it keeps its request.
    if (await db.conciergeDeal.count({ where: { requestId: id } })) return { ok: false, error: "This request has a recorded deal with fees, so it can't be deleted." };
    await db.conciergeRequest.delete({ where: { id } });
  }
  if (kind === "waitlist") await db.waitlistEntry.delete({ where: { id } });
  if (kind === "contact") await db.contactMessage.delete({ where: { id } });
  await audit(admin, "inbox.delete", `Deleted ${cfg.label.toLowerCase()} ${before.ref}`, { type: kind, id });
  revalidatePath(cfg.path);
  revalidatePath("/admin");
  return { ok: true };
}

/** Assigns a concierge request to a team member, or clears it with an empty id (issue #67). */
export async function assignConcierge(id: string, adminId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await requireAdmin("edit");
  const to = adminId ? await db.admin.findUnique({ where: { id: adminId }, select: { id: true, name: true } }) : null;
  if (adminId && !to) return { ok: false, error: "That team member no longer exists." };
  if (!(await db.conciergeRequest.findUnique({ where: { id }, select: { id: true } }))) return { ok: false, error: "This request was deleted." };
  const r = await db.conciergeRequest.update({ where: { id }, data: { assignedToId: to?.id ?? null }, select: { ref: true } });
  await audit(admin, "inbox.assign", to ? `Assigned concierge request ${r.ref} to ${to.name}` : `Unassigned concierge request ${r.ref}`, { type: "concierge", id });
  revalidatePath("/admin/concierge");
  return { ok: true };
}

/* ---------------- Services (sub-categories, issue #26) ---------------- */

const CAT_KEYS = CATS.filter((c) => c.key !== "emergency").map((c) => c.key) as [string, ...string[]];

const ServiceSchema = z.object({
  id: z.string().optional(),
  category: z.enum(CAT_KEYS),
  name: z.string().trim().min(2, "Add a service name").max(80),
  slug: z.string().trim().max(60).optional(),
  description: z.string().trim().max(240).default(""),
  image: z.string().trim().max(300).refine((v) => v === "" || isAllowedPhoto(v), "Choose a photo from the library").default(""),
  visible: z.enum(["true", "false"]).default("true"),
});

const catName = (k: string) => getCat(k)?.name ?? k;

export async function saveService(fd: FormData): Promise<SaveResult> {
  const admin = await requireAdmin("edit");
  const parsed = ServiceSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue.message, field: String(issue.path[0] ?? "") };
  }
  const { id, slug: rawSlug, visible, ...d } = parsed.data;
  const slug = slugify(rawSlug || d.name);
  if (!slug) return { ok: false, error: "Add a web address", field: "slug" };
  const clash = await db.service.findUnique({ where: { category_slug: { category: d.category, slug } }, select: { id: true } });
  if (clash && clash.id !== id) return { ok: false, error: `This category already has a service at /${slug}`, field: "slug" };

  if (id) {
    const before = await db.service.findUnique({ where: { id }, select: { category: true } });
    if (before && before.category !== d.category) return { ok: false, error: "A service can't move to another category. Create it there instead.", field: "category" };
    await db.service.update({ where: { id }, data: { ...d, slug, visible: visible === "true" } });
    await audit(admin, "service.update", `Edited service ${d.name} in ${catName(d.category)}`, { type: "service", id });
    revalidatePath("/admin/services");
    return { ok: true, id };
  }
  const last = await db.service.findFirst({ where: { category: d.category }, orderBy: { position: "desc" }, select: { position: true } });
  const created = await db.service.create({ data: { ...d, slug, visible: visible === "true", position: (last?.position ?? -1) + 1 } });
  await audit(admin, "service.create", `Added service ${d.name} in ${catName(d.category)}`, { type: "service", id: created.id });
  revalidatePath("/admin/services");
  return { ok: true, id: created.id };
}

export async function setServiceVisible(id: string, visible: boolean) {
  const admin = await requireAdmin("edit");
  const s = await db.service.update({ where: { id }, data: { visible }, select: { name: true, category: true } });
  await audit(admin, "service.visible", `${visible ? "Showed" : "Hid"} service ${s.name} in ${catName(s.category)}`, { type: "service", id });
  revalidatePath("/admin/services");
}

/** Swap a service with its neighbour above (-1) or below (+1) within its category. */
export async function moveService(id: string, dir: -1 | 1) {
  const admin = await requireAdmin("edit");
  const svc = await db.service.findUnique({ where: { id } });
  if (!svc) return;
  const list = await db.service.findMany({ where: { category: svc.category }, orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true } });
  const i = list.findIndex((s) => s.id === id);
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await db.$transaction(list.map((s, pos) => db.service.update({ where: { id: s.id }, data: { position: pos } })));
  await audit(admin, "service.move", `Moved service ${svc.name} ${dir < 0 ? "up" : "down"} in ${catName(svc.category)}`, { type: "service", id });
  revalidatePath("/admin/services");
}

export async function deleteService(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await requireAdmin("delete");
  const n = await db.business.count({ where: { services: { some: { id } } } });
  if (n > 0) return { ok: false, error: `${n} ${n === 1 ? "business uses" : "businesses use"} this service. Move them to another service or hide it instead.` };
  const s = await db.service.delete({ where: { id }, select: { name: true, category: true } });
  await audit(admin, "service.delete", `Deleted service ${s.name} from ${catName(s.category)}`, { type: "service", id });
  revalidatePath("/admin/services");
  return { ok: true };
}

/**
 * Owners: delete uploaded photos that no business, item for sale, service or site photo uses (issues #94, #112). Only files more than a day old, so a
 * photo uploaded for a business that hasn't been saved yet is never taken. Photos still in use are never touched.
 */
export async function deleteUnusedPhotos(): Promise<{ ok: true; removed: number } | { ok: false; error: string }> {
  const admin = await requireAdmin("delete");
  if (!storageEnabled()) return { ok: false, error: "Photo storage isn't set up on this site." };
  const [files, businesses, items, services, sitePhotos] = await Promise.all([
    listStorageFiles(),
    db.business.findMany({ select: { images: true } }),
    db.saleItem.findMany({ select: { images: true } }),
    db.service.findMany({ select: { image: true } }),
    db.siteImage.findMany({ select: { url: true } }),
  ]);
  // Items for sale (#183) keep their own photos: they count as used too (#223).
  const used = new Set<string>([...businesses.flatMap((b) => parseImages(b.images)), ...items.flatMap((i) => parseImages(i.images)), ...services.map((s) => s.image), ...sitePhotos.map((p) => p.url)]);
  const dayAgo = Date.now() - 86_400_000;
  const unused = files.filter((f) => !used.has(f.url) && f.createdAt.getTime() < dayAgo).map((f) => f.url);
  if (!unused.length) return { ok: true, removed: 0 };
  const removed = await deleteFromStorage(unused);
  await audit(admin, "photos.upload", `Deleted ${unused.length} unused uploaded ${unused.length === 1 ? "photo" : "photos"}`);
  return { ok: true, removed };
}

/**
 * "View as this business" (#156): opens the business's dashboard exactly as its owner sees it, read-only, for any
 * team member. Logged in the activity log. The cookie lasts two hours and only applies under /business.
 */
export async function viewAsBusiness(id: string) {
  const admin = await requireAdmin();
  const b = await db.business.findUnique({ where: { id: String(id) }, select: { id: true, name: true } });
  if (!b) redirect("/admin/businesses");
  (await cookies()).set(VIEW_AS_COOKIE, b.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 2 * 3600 });
  await audit(admin, "business.view_as", `Viewed ${b.name}'s dashboard as the business`, { type: "business", id: b.id });
  redirect("/business");
}

/** Leaves "view as" and goes back to the business in the admin. */
export async function stopViewAs() {
  const jar = await cookies();
  const id = jar.get(VIEW_AS_COOKIE)?.value;
  jar.delete(VIEW_AS_COOKIE);
  redirect(id ? `/admin/businesses/${id}` : "/admin/businesses");
}

/** The team's per-business switch for payments through The Plug (#167). Also needs SPLIT_PAYMENTS=on to take effect. */
export async function setSplitPayments(id: string, on: boolean) {
  const admin = await requireAdmin("edit");
  const b = await db.business.findUnique({ where: { id: String(id) }, select: { id: true, name: true } });
  if (!b) return { ok: false as const, error: "This business was deleted." };
  await db.business.update({ where: { id: b.id }, data: { splitEnabled: Boolean(on) } });
  await audit(admin, "business.update", `${on ? "Allowed" : "Stopped"} payments through The Plug for ${b.name}`, { type: "business", id: b.id });
  revalidatePath(`/admin/businesses/${b.id}`);
  return { ok: true as const };
}

// ---- Prices, details and practical info for a business (issue #175): the same editors as the owner's dashboard ----

async function extrasTarget(id: string) {
  const admin = await requireAdmin("edit");
  const b = await db.business.findUnique({ where: { id: String(id) }, select: { id: true, name: true, slug: true, category: true } });
  return b ? { admin, b } : null;
}

async function extrasDone(t: { admin: { id: string; name: string }; b: { id: string; name: string; slug: string } }, what: string) {
  await audit(t.admin, "business.update", `Updated the ${what} of ${t.b.name}`, { type: "business", id: t.b.id });
  revalidatePath(`/admin/businesses/${t.b.id}`);
  revalidatePath(`/listing/${t.b.slug}`);
}

export async function adminSavePriceList(id: string, items: unknown): Promise<ExtrasResult> {
  const t = await extrasTarget(id);
  if (!t) return { ok: false, error: "This business was deleted." };
  const r = await savePriceList(t.b.id, items);
  if (r.ok) await extrasDone(t, "price list");
  return r;
}

export async function adminSaveDetails(id: string, answers: unknown): Promise<ExtrasResult> {
  const t = await extrasTarget(id);
  if (!t) return { ok: false, error: "This business was deleted." };
  const r = await saveDetails(t.b.id, t.b.category, answers);
  if (r.ok) await extrasDone(t, "details");
  return r;
}

export async function adminSavePractical(id: string, data: unknown): Promise<ExtrasResult> {
  const t = await extrasTarget(id);
  if (!t) return { ok: false, error: "This business was deleted." };
  const r = await savePractical(t.b.id, data);
  if (r.ok) await extrasDone(t, "opening hours and practical info");
  return r;
}

// ---- Items for sale (issue #183): the same editor as the business's ----

async function itemsDone(t: { admin: { id: string; name: string }; b: { id: string; name: string; slug: string } }, what: string, itemId: string) {
  await audit(t.admin, "business.update", `${what} for ${t.b.name}`, { type: "business", id: t.b.id });
  revalidatePath(`/admin/businesses/${t.b.id}`);
  revalidatePath(`/listing/${t.b.slug}`);
  revalidatePath(`/listing/${t.b.slug}/item/${itemId}`);
}

export async function adminSaveItem(id: string, item: unknown): Promise<ItemResult> {
  const t = await extrasTarget(id);
  if (!t) return { ok: false, error: "This business was deleted." };
  const isNew = !(item && typeof item === "object" && "id" in item && (item as { id?: unknown }).id);
  const r = await saveItem(t.b.id, item);
  if (r.ok) await itemsDone(t, isNew ? "Added an item for sale" : "Updated an item for sale", r.id);
  return r;
}

export async function adminSetItemStatus(id: string, itemId: string, status: string): Promise<ItemResult> {
  const t = await extrasTarget(id);
  if (!t) return { ok: false, error: "This business was deleted." };
  const r = await setItemStatus(t.b.id, itemId, status);
  if (r.ok) await itemsDone(t, `Marked an item for sale as ${status}`, r.id);
  return r;
}

export async function adminCopyItem(id: string, itemId: string): Promise<ItemResult> {
  const t = await extrasTarget(id);
  if (!t) return { ok: false, error: "This business was deleted." };
  const r = await copyItem(t.b.id, itemId);
  if (r.ok) await itemsDone(t, "Copied an item for sale", r.id);
  return r;
}

export async function adminAnswerStillForSale(id: string, itemId: string, answer: string): Promise<ItemResult> {
  const t = await extrasTarget(id);
  if (!t) return { ok: false, error: "This business was deleted." };
  const r = await answerStillForSale(t.b.id, itemId, answer);
  if (r.ok) await itemsDone(t, answer === "sold" ? "Marked an item for sale as sold" : "Confirmed an item is still for sale", r.id);
  return r;
}

export async function adminImportItems(id: string, kind: string, csv: string): Promise<ImportResult> {
  const t = await extrasTarget(id);
  if (!t) return { ok: false, error: "This business was deleted." };
  const r = await importItems(t.b.id, String(kind), String(csv));
  if (r.ok && r.added) {
    await audit(t.admin, "business.update", `Imported ${r.added} items for sale for ${t.b.name}`, { type: "business", id: t.b.id });
    revalidatePath(`/admin/businesses/${t.b.id}`);
  }
  return r;
}

export async function adminDeleteItem(id: string, itemId: string): Promise<ItemResult> {
  await requireAdmin("delete");
  const t = await extrasTarget(id);
  if (!t) return { ok: false, error: "This business was deleted." };
  const r = await deleteItem(t.b.id, itemId);
  if (r.ok) await itemsDone(t, "Deleted an item for sale", r.id);
  return r;
}
