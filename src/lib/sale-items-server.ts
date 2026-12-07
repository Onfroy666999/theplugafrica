import "server-only";
import { z } from "zod";
import { cleanAnswers, parseDetails } from "./category-details";
import { parseImages, publicWhere } from "./data";
import { db } from "./db";
import { parseCedis } from "./fees";
import { ITEM_STATUSES, MAX_ITEM_PHOTOS, PUBLIC_ITEM_STATUSES, itemKind, itemKindForService, itemKindsFor, itemTitle, type ItemHit, type SaleItemView } from "./sale-items";
import { isAllowedPhoto } from "./storage";

// Saving and reading items for sale (issues #183 and #187). The business's dashboard and the admin call these after checking who
// may edit which business.

export type ItemResult = { ok: true; id: string } | { ok: false; error: string; field?: string };

export const MAX_ITEMS = 300;

const ItemSchema = z.object({
  id: z.string().max(40).optional(),
  /** Which kind of item, when the business sells more than one. */
  kind: z.string().max(20).optional(),
  price: z.string().trim().min(1, "Enter the price in cedis.").max(30),
  was: z.string().trim().max(30).optional().default(""),
  about: z.string().trim().max(2000).optional().default(""),
  images: z.array(z.string().max(500)).max(MAX_ITEM_PHOTOS, `Up to ${MAX_ITEM_PHOTOS} photos.`),
  status: z.enum(ITEM_STATUSES.map((s) => s.value) as [string, ...string[]]),
  arrivesOn: z.union([z.literal(""), z.iso.date()]).optional().default(""),
  details: z.record(z.string(), z.unknown()),
});

/** The kinds of item a business sells, from its services (cars for Vehicles for sale, and so on). */
export async function kindsForBusiness(businessId: string) {
  const b = await db.business.findUnique({ where: { id: businessId }, select: { services: { select: { slug: true } } } });
  return b ? itemKindsFor(b.services.map((s) => s.slug)) : [];
}

/** Adds an item, or updates one of this business's items. */
export async function saveItem(businessId: string, raw: unknown): Promise<ItemResult> {
  const kinds = await kindsForBusiness(businessId);
  if (!kinds.length) return { ok: false, error: "Add the matching service to your listing first (for cars: Vehicles for sale)." };
  const p = ItemSchema.safeParse(raw);
  if (!p.success) {
    const i = p.error.issues[0];
    return { ok: false, error: i.message, field: String(i.path[0]) };
  }
  const d = p.data;
  // An item keeps the kind it was added as; a new one takes the kind named, or the only one the business sells.
  const old = d.id ? await db.saleItem.findFirst({ where: { id: d.id, businessId }, select: { kind: true, soldAt: true } }) : null;
  if (d.id && !old) return { ok: false, error: "This item was deleted. Reload the page." };
  const wanted = old?.kind ?? d.kind ?? (kinds.length === 1 ? kinds[0].key : "");
  const kind = kinds.find((k) => k.key === wanted) ?? (old ? itemKind(old.kind) : undefined);
  if (!kind) return { ok: false, error: "Choose what kind of item this is." };
  const details = cleanAnswers(kind.fields, d.details);
  for (const f of kind.fields) if (f.required && details[f.key] === undefined) return { ok: false, error: `Add the ${f.label.toLowerCase()}.`, field: f.key };
  const title = itemTitle(kind.key, details);
  if (title.length < 3) return { ok: false, error: `Add a little more, so customers know which ${kind.one} it is.`, field: kind.titleKeys.at(-1) };
  const price = parseCedis(d.price);
  if (!price) return { ok: false, error: "Enter the price in cedis, for example 212000.", field: "price" };
  const was = d.was ? parseCedis(d.was) : null;
  if (d.was && (!was || was <= price)) return { ok: false, error: "The earlier price must be higher than the price now, or leave it empty.", field: "was" };
  if (!d.images.every(isAllowedPhoto)) return { ok: false, error: "The photos are invalid. Upload them again.", field: "images" };
  if (d.status === "arriving" && d.arrivesOn && new Date(d.arrivesOn) < new Date(Date.now() - 86_400_000 * 30)) return { ok: false, error: "The arrival date is long past. Mark it as shown instead.", field: "arrivesOn" };

  const data = {
    kind: kind.key,
    title,
    pricePesewas: price,
    wasPesewas: was,
    details: JSON.stringify(details),
    about: d.about,
    images: JSON.stringify(d.images),
    status: d.status,
    arrivesOn: d.status === "arriving" && d.arrivesOn ? new Date(`${d.arrivesOn}T12:00:00Z`) : null,
  };
  if (d.id && old) {
    await db.saleItem.update({ where: { id: d.id }, data: { ...data, soldAt: d.status === "sold" ? (old.soldAt ?? new Date()) : null } });
    return { ok: true, id: d.id };
  }
  if ((await db.saleItem.count({ where: { businessId } })) >= MAX_ITEMS) return { ok: false, error: `Up to ${MAX_ITEMS} items. Delete sold ones you no longer need.` };
  const row = await db.saleItem.create({ data: { ...data, businessId, soldAt: d.status === "sold" ? new Date() : null } });
  return { ok: true, id: row.id };
}

/** Shown, arriving or sold, from the list's quick buttons. */
export async function setItemStatus(businessId: string, id: string, status: string): Promise<ItemResult> {
  if (!ITEM_STATUSES.some((s) => s.value === status)) return { ok: false, error: "Something went wrong. Please try again." };
  const old = await db.saleItem.findFirst({ where: { id: String(id), businessId }, select: { id: true, soldAt: true } });
  if (!old) return { ok: false, error: "This item was deleted. Reload the page." };
  await db.saleItem.update({ where: { id: old.id }, data: { status, soldAt: status === "sold" ? (old.soldAt ?? new Date()) : null } });
  return { ok: true, id: old.id };
}

export async function deleteItem(businessId: string, id: string): Promise<ItemResult> {
  const r = await db.saleItem.deleteMany({ where: { id: String(id), businessId } });
  return r.count ? { ok: true, id: String(id) } : { ok: false, error: "This item was already deleted." };
}

type Row = { id: string; kind: string; title: string; pricePesewas: number; wasPesewas: number | null; details: string; about: string; images: string; status: string; arrivesOn: Date | null; createdAt: Date };

export const toItemView = (r: Row): SaleItemView => ({
  id: r.id,
  kind: r.kind,
  title: r.title,
  pricePesewas: r.pricePesewas,
  wasPesewas: r.wasPesewas,
  details: parseDetails(r.details),
  about: r.about,
  images: parseImages(r.images),
  status: r.status,
  arrivesOn: r.arrivesOn ? r.arrivesOn.toISOString() : null,
  createdAt: r.createdAt.toISOString(),
});

/** Everything the editor needs: each kind the business sells with its items, sold ones too. */
export async function loadItems(businessId: string) {
  const kinds = await kindsForBusiness(businessId);
  if (!kinds.length) return [];
  const rows = (await db.saleItem.findMany({ where: { businessId }, orderBy: { createdAt: "desc" } })).map(toItemView);
  return kinds.map((k) => ({ kind: k.key, items: rows.filter((r) => r.kind === k.key) }));
}

/** A public business's items on show (shown and arriving), newest first. */
export async function getPublicItems(businessId: string): Promise<SaleItemView[]> {
  const rows = await db.saleItem.findMany({ where: { businessId, status: { in: PUBLIC_ITEM_STATUSES } }, orderBy: { createdAt: "desc" } });
  return rows.map(toItemView).filter((i) => itemKind(i.kind));
}

/** One item on show, with its public business's slug and id; null when either isn't public. */
export async function getPublicItem(slug: string, id: string) {
  const row = await db.saleItem.findFirst({
    where: { id, status: { in: PUBLIC_ITEM_STATUSES }, business: { slug, ...publicWhere() } },
    include: { business: { select: { id: true } } },
  });
  return row ? { item: toItemView(row), businessId: row.business.id } : null;
}

/**
 * Every item on show under one service, from all its public sellers (issue #187): what the service page searches.
 * Trimmed for the browser: the cover photo only, and no description.
 */
export async function getServiceItems(category: string, serviceSlug: string, city?: string): Promise<ItemHit[]> {
  const kind = itemKindForService(serviceSlug);
  if (!kind) return [];
  const rows = await db.saleItem.findMany({
    where: {
      kind: kind.key,
      status: { in: PUBLIC_ITEM_STATUSES },
      business: { ...publicWhere(), category, services: { some: { slug: serviceSlug, category } }, ...(city && { city }) },
    },
    include: { business: { select: { slug: true, name: true, area: true, city: true, status: true, isExample: true } } },
    orderBy: { createdAt: "desc" },
    take: 2000,
  });
  return rows.map((r) => {
    const v = toItemView(r);
    return {
      ...v,
      about: "",
      images: v.images.slice(0, 1),
      seller: { slug: r.business.slug, name: r.business.name, area: r.business.area, city: r.business.city, status: r.business.status === "verified" ? "verified" : "in-review", isExample: r.business.isExample },
    };
  });
}

/** Items on show for the sitemap. */
export async function publicItemPaths() {
  const rows = await db.saleItem.findMany({
    where: { status: { in: PUBLIC_ITEM_STATUSES }, business: { ...publicWhere(), isExample: false } },
    select: { id: true, updatedAt: true, business: { select: { slug: true } } },
    take: 5000,
  });
  return rows.map((r) => ({ path: `/listing/${r.business.slug}/item/${r.id}`, updatedAt: r.updatedAt }));
}
