import "server-only";
import { z } from "zod";
import { cleanDetails, fieldsFor, parseDetails } from "./category-details";
import { db } from "./db";
import { parseCedis } from "./fees";
import { DAYS, PAYMENT_METHODS, parseHours } from "./hours";
import { PRICE_UNITS, lowestPrice } from "./prices";

// Saving a listing's price list, category details and practical info (issue #175). Used by the business's dashboard
// and by the admin; each caller checks who may edit which business first.

export type ExtrasResult = { ok: true } | { ok: false; error: string };

export const MAX_PRICE_ITEMS = 60;

const ItemSchema = z.object({
  group: z.string().trim().max(40).default(""),
  name: z.string().trim().min(2, "Give every price a name.").max(120),
  note: z.string().trim().max(200).optional().transform((v) => v || null),
  duration: z.string().trim().max(30).optional().transform((v) => v || null),
  unit: z.enum(PRICE_UNITS.map((u) => u.value) as [string, ...string[]]),
  price: z.string().trim().max(30).optional().default(""),
  popular: z.boolean().optional().default(false),
});

/** Replaces the whole price list. Prices are typed in cedis; "quote" items have none. */
export async function savePriceList(businessId: string, raw: unknown): Promise<ExtrasResult> {
  const arr = z.array(z.unknown()).max(MAX_PRICE_ITEMS, `Up to ${MAX_PRICE_ITEMS} prices.`).safeParse(raw);
  if (!arr.success) return { ok: false, error: arr.error.issues[0].message };
  const items = [];
  for (const [i, r] of arr.data.entries()) {
    const p = ItemSchema.safeParse(r);
    if (!p.success) return { ok: false, error: `Price ${i + 1}: ${p.error.issues[0].message}` };
    const d = p.data;
    let pricePesewas: number | null = null;
    if (d.unit !== "quote") {
      pricePesewas = parseCedis(d.price);
      if (!pricePesewas) return { ok: false, error: `Price ${i + 1} (${d.name}): enter the price in cedis, or choose "On request".` };
    }
    items.push({ group: d.group, name: d.name, note: d.note, duration: d.duration, unit: d.unit, pricePesewas, popular: d.popular, position: i });
  }
  // Only one "most asked for" per group reads as a recommendation; more becomes noise.
  const seen = new Set<string>();
  for (const it of items) {
    if (!it.popular) continue;
    if (seen.has(it.group)) it.popular = false;
    else seen.add(it.group);
  }
  const low = lowestPrice(items);
  await db.$transaction([
    db.priceItem.deleteMany({ where: { businessId } }),
    db.priceItem.createMany({ data: items.map((it) => ({ ...it, businessId })) }),
    db.business.update({ where: { id: businessId }, data: { fromPesewas: low?.pesewas ?? null, fromUnit: low?.unit ?? null } }),
  ]);
  return { ok: true };
}

/** The category's own questions: only valid answers are kept. */
export async function saveDetails(businessId: string, category: string, raw: unknown): Promise<ExtrasResult> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Something went wrong. Please try again." };
  await db.business.update({ where: { id: businessId }, data: { details: JSON.stringify(cleanDetails(category, raw as Record<string, unknown>)) } });
  return { ok: true };
}

const PracticalSchema = z.object({
  hours: z.record(z.string(), z.unknown()),
  payments: z.array(z.string()).max(PAYMENT_METHODS.length),
  areas: z.string().trim().max(200),
  sinceYear: z.union([z.literal(""), z.coerce.number().int().min(1900).max(new Date().getUTCFullYear())]),
});

/** Opening hours, payment methods, areas served and the year the business started. */
export async function savePractical(businessId: string, raw: unknown): Promise<ExtrasResult> {
  const p = PracticalSchema.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0].path[0] === "sinceYear" ? "Enter the year you started, for example 2016." : "Check the hours and details." };
  const hours = parseHours(JSON.stringify(p.data.hours));
  for (const d of DAYS) {
    const h = hours[d.key];
    if (h && h.close <= h.open) return { ok: false, error: `${d.long}: closing time must be after opening time.` };
  }
  const payments = PAYMENT_METHODS.map((m) => m.value).filter((v) => p.data.payments.includes(v)).join(",");
  await db.business.update({
    where: { id: businessId },
    data: { hours: JSON.stringify(hours), payments, areasServed: p.data.areas, sinceYear: p.data.sinceYear === "" ? null : p.data.sinceYear },
  });
  return { ok: true };
}

/** Everything the "Prices & details" editors start from, for one business. */
export async function loadExtras(businessId: string) {
  const b = await db.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { category: true, details: true, hours: true, payments: true, areasServed: true, sinceYear: true, priceItems: { orderBy: { position: "asc" } } },
  });
  return {
    items: b.priceItems.map((i) => ({
      key: i.id,
      group: i.group,
      name: i.name,
      note: i.note ?? "",
      duration: i.duration ?? "",
      unit: i.unit,
      price: i.pricePesewas == null ? "" : String(i.pricePesewas / 100),
      popular: i.popular,
    })),
    fields: fieldsFor(b.category),
    details: parseDetails(b.details),
    practical: { hours: parseHours(b.hours), payments: b.payments ? b.payments.split(",") : [], areas: b.areasServed, sinceYear: b.sinceYear ? String(b.sinceYear) : "" },
  };
}
