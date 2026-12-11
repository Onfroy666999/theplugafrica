import "server-only";
import { z } from "zod";
import { cleanAnswers, parseDetails } from "./category-details";
import { parseImages, publicWhere } from "./data";
import { db } from "./db";
import { parseCedis } from "./fees";
import { ITEM_STATUSES, MAX_ITEM_PHOTOS, PUBLIC_ITEM_STATUSES, itemKind, itemKindForService, itemKindsFor, itemTitle, type ItemHit, type SaleItemView } from "./sale-items";
import { readImport } from "./item-import";
import { isAllowedPhoto } from "./storage";

// Saving and reading items for sale (issues #183 and #187). The business's dashboard and the admin call these after checking who
// may edit which business.

export type ItemResult = { ok: true; id: string } | { ok: false; error: string; field?: string };

export const MAX_ITEMS = 300;

const ItemSchema = z.object({
  id: z.string().max(40).optional(),
  /** Which kind of item, when the business sells more than one. */
  kind: z.string().max(20).optional(),
  price: z.string().trim().min(1, "Enter the price in cedis, for example 212000.").max(30),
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

type ItemInput = z.infer<typeof ItemSchema>;
type ItemKindDef = NonNullable<ReturnType<typeof itemKind>>;
type ItemData = { kind: string; title: string; pricePesewas: number; wasPesewas: number | null; details: string; about: string; images: string; status: string; arrivesOn: Date | null };
type Checked = { ok: true; data: ItemData } | { ok: false; error: string; field?: string };

/** The rules an item must meet, for a kind already chosen: one place for the editor, the apps and the spreadsheet import. */
function checkItem(kind: ItemKindDef, d: ItemInput): Checked {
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
  return {
    ok: true,
    data: {
      kind: kind.key,
      title,
      pricePesewas: price,
      wasPesewas: was,
      details: JSON.stringify(details),
      about: d.about,
      images: JSON.stringify(d.images),
      status: d.status,
      arrivesOn: d.status === "arriving" && d.arrivesOn ? new Date(`${d.arrivesOn}T12:00:00Z`) : null,
    },
  };
}

const parseItem = (raw: unknown): { ok: true; d: ItemInput } | { ok: false; error: string; field?: string } => {
  const p = ItemSchema.safeParse(raw);
  if (p.success) return { ok: true, d: p.data };
  const i = p.error.issues[0];
  return { ok: false, error: i.message, field: String(i.path[0]) };
};

/** Adds an item, or updates one of this business's items. */
export async function saveItem(businessId: string, raw: unknown): Promise<ItemResult> {
  const kinds = await kindsForBusiness(businessId);
  if (!kinds.length) return { ok: false, error: "Add the matching service to your listing first (for cars: Vehicles for sale)." };
  const p = parseItem(raw);
  if (!p.ok) return p;
  const d = p.d;
  // An item keeps the kind it was added as; a new one takes the kind named, or the only one the business sells.
  const old = d.id ? await db.saleItem.findFirst({ where: { id: d.id, businessId }, select: { kind: true, soldAt: true } }) : null;
  if (d.id && !old) return { ok: false, error: "This item was deleted. Reload the page." };
  const wanted = old?.kind ?? d.kind ?? (kinds.length === 1 ? kinds[0].key : "");
  const kind = kinds.find((k) => k.key === wanted) ?? (old ? itemKind(old.kind) : undefined);
  if (!kind) return { ok: false, error: "Choose what kind of item this is.", field: "kind" };
  const c = checkItem(kind, d);
  if (!c.ok) return c;
  const data = c.data;
  if (d.id && old) {
    // Editing an item answers "Still for sale?" too (#224).
    await db.saleItem.update({ where: { id: d.id }, data: { ...data, askedAt: null, soldAt: d.status === "sold" ? (old.soldAt ?? new Date()) : null } });
    return { ok: true, id: d.id };
  }
  if ((await db.saleItem.count({ where: { businessId } })) >= MAX_ITEMS) return { ok: false, error: `Up to ${MAX_ITEMS} items. Delete sold ones you no longer need.` };
  const row = await db.saleItem.create({ data: { ...data, businessId, soldAt: d.status === "sold" ? new Date() : null } });
  return { ok: true, id: row.id };
}

export type ImportProblem = { row: number; title: string; error: string };
export type ImportResult = { ok: true; added: number; problems: ImportProblem[] } | { ok: false; error: string };

/**
 * Adds the items in a spreadsheet (#224), read by item-import.ts from its columns. Every good row is added hidden,
 * without photos, until the seller adds them; a row with a problem is left out and listed with its row number, so
 * the seller can fix just those. Nothing is added when the file itself is wrong or there's no room for every row.
 */
export async function importItems(businessId: string, kindKey: string, csv: string): Promise<ImportResult> {
  const kind = (await kindsForBusiness(businessId)).find((k) => k.key === kindKey);
  if (!kind) return { ok: false, error: `This business doesn't sell ${itemKind(kindKey)?.many ?? "these items"}.` };
  const read = readImport(kind.key, csv);
  if (!read.ok) return read;
  if (!read.rows.length) return { ok: false, error: "The file has no items under the column names." };
  const room = MAX_ITEMS - (await db.saleItem.count({ where: { businessId } }));
  if (read.rows.length > room) return { ok: false, error: `The file has ${read.rows.length} items, and there's room for ${Math.max(0, room)} more (up to ${MAX_ITEMS}). Delete sold ones first, or split the file.` };
  const good: ItemData[] = [];
  const problems: ImportProblem[] = [];
  for (const r of read.rows) {
    if (!r.item) {
      problems.push({ row: r.row, title: r.title, error: r.error ?? "This row couldn't be read." });
      continue;
    }
    const p = parseItem({ ...r.item, images: [], status: "hidden" });
    const c = p.ok ? checkItem(kind, p.d) : p;
    if (c.ok) good.push(c.data);
    else problems.push({ row: r.row, title: r.title, error: c.error });
  }
  if (good.length) await db.saleItem.createMany({ data: good.map((g) => ({ ...g, businessId })) });
  return { ok: true, added: good.length, problems };
}

/** Shown, arriving (with the date, when given), sold or hidden, from the list's quick buttons and the apps. */
export async function setItemStatus(businessId: string, id: string, status: string, arrivesOn?: string): Promise<ItemResult> {
  if (!ITEM_STATUSES.some((s) => s.value === status)) return { ok: false, error: "Choose shown, arriving, sold or hidden.", field: "status" };
  if (arrivesOn !== undefined && arrivesOn !== "" && (!/^\d{4}-\d{2}-\d{2}$/.test(arrivesOn) || Number.isNaN(Date.parse(arrivesOn)))) return { ok: false, error: "Give the arrival date as YYYY-MM-DD.", field: "arrivesOn" };
  const old = await db.saleItem.findFirst({ where: { id: String(id), businessId }, select: { id: true, soldAt: true } });
  if (!old) return { ok: false, error: "This item was deleted. Reload the page." };
  await db.saleItem.update({
    where: { id: old.id },
    data: {
      status,
      askedAt: null,
      soldAt: status === "sold" ? (old.soldAt ?? new Date()) : null,
      ...(status === "arriving" && arrivesOn ? { arrivesOn: new Date(`${arrivesOn}T12:00:00Z`) } : {}),
    },
  });
  return { ok: true, id: old.id };
}

/**
 * A new item with the same kind, details, price and words as one of this business's items (#224). Never the photos:
 * buyers need to see the item itself. It starts hidden, until the seller adds its photos and shows it.
 */
export async function copyItem(businessId: string, id: string): Promise<ItemResult> {
  const from = await db.saleItem.findFirst({ where: { id: String(id), businessId } });
  if (!from) return { ok: false, error: "This item was deleted. Reload the page." };
  if ((await db.saleItem.count({ where: { businessId } })) >= MAX_ITEMS) return { ok: false, error: `Up to ${MAX_ITEMS} items. Delete sold ones you no longer need.` };
  const row = await db.saleItem.create({
    data: { businessId, kind: from.kind, title: from.title, pricePesewas: from.pricePesewas, wasPesewas: from.wasPesewas, details: from.details, about: from.about, images: "[]", status: "hidden" },
  });
  return { ok: true, id: row.id };
}

/** The seller's answer to "Still for sale?" (#224): "yes" keeps it on show for another 30 days, "sold" marks it sold. */
export async function answerStillForSale(businessId: string, id: string, answer: string): Promise<ItemResult> {
  if (answer !== "yes" && answer !== "sold") return { ok: false, error: "Answer yes or sold.", field: "answer" };
  const item = await db.saleItem.findFirst({ where: { id: String(id), businessId }, select: { id: true, soldAt: true } });
  if (!item) return { ok: false, error: "This item was deleted. Reload the page." };
  await db.saleItem.update({ where: { id: item.id }, data: answer === "yes" ? { askedAt: null } : { askedAt: null, status: "sold", soldAt: item.soldAt ?? new Date() } });
  return { ok: true, id: item.id };
}

/** This business's items waiting for an answer to "Still for sale?", oldest question first. */
export async function itemsToCheck(businessId: string) {
  const rows = await db.saleItem.findMany({ where: { businessId, askedAt: { not: null }, status: { in: PUBLIC_ITEM_STATUSES } }, orderBy: { askedAt: "asc" } });
  return rows.map(toItemView);
}

export async function deleteItem(businessId: string, id: string): Promise<ItemResult> {
  const r = await db.saleItem.deleteMany({ where: { id: String(id), businessId } });
  return r.count ? { ok: true, id: String(id) } : { ok: false, error: "This item was already deleted." };
}

type Row = { id: string; kind: string; title: string; pricePesewas: number; wasPesewas: number | null; details: string; about: string; images: string; status: string; arrivesOn: Date | null; askedAt?: Date | null; createdAt: Date; updatedAt?: Date };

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
  ...(r.askedAt && { asked: true }),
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
