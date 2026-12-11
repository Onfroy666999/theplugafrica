import { badJson, fail, ok, readJson } from "@/lib/api";
import { kindOut, ownerAnswer, ownerItemOut, ownerRoute } from "@/lib/api-business";
import { db } from "@/lib/db";
import { abs } from "@/lib/site";
import { ITEM_STATUSES } from "@/lib/sale-items";
import { MAX_ITEMS, kindsForBusiness, saveItem, toItemView } from "@/lib/sale-items-server";

type Params = { params: Promise<Record<string, never>> };

/**
 * The owner's stock (#224): every item, sold and hidden ones too, newest first; the kinds the business sells, with
 * their questions and guided photos; and counts. An empty `kinds` means the business sells nothing (no Stock screen).
 */
export const GET = ownerRoute(async (_req: Request, _ctx: Params, o) => {
  const [kinds, rows] = await Promise.all([kindsForBusiness(o.business.id), db.saleItem.findMany({ where: { businessId: o.business.id }, orderBy: { createdAt: "desc" } })]);
  const items = rows.map(toItemView);
  const counts = Object.fromEntries(ITEM_STATUSES.map((s) => [s.value, items.filter((i) => i.status === s.value).length]));
  return ok(
    {
      kinds: kinds.map(kindOut),
      counts: { all: items.length, ...counts, stillForSale: items.filter((i) => i.asked && ["shown", "arriving"].includes(i.status)).length },
      max: MAX_ITEMS,
      items: items.map((i) => ownerItemOut(i, o.business.slug)),
      // Spreadsheet import is on the website, where a seller has a computer.
      importUrl: abs("/business/prices"),
    },
    { cache: false },
  );
});

/**
 * Adds an item. Body: { kind (when the business sells more than one), price, was?, about?, images: [path…],
 * status: "shown" | "arriving" | "sold" | "hidden", arrivesOn?: "YYYY-MM-DD", details: { [field key]: answer } }.
 * `images` are `path`s from POST /business/photos. Answers 200 { ok, id, item } or 422 invalid with the field.
 */
export const POST = ownerRoute(async (req: Request, _ctx: Params, o) => {
  const body = await readJson(req);
  if (!body) return badJson();
  if ("id" in body) return fail(400, "bad_request", "To change an item, use PATCH /business/items/{id}.");
  const r = await saveItem(o.business.id, body);
  if (!r.ok) return ownerAnswer(r);
  const row = await db.saleItem.findUniqueOrThrow({ where: { id: r.id } });
  return ownerAnswer({ ok: true, id: r.id, item: ownerItemOut(toItemView(row), o.business.slug) });
});
