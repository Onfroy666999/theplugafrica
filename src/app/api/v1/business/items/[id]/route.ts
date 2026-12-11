import { badJson, fail, ok, readJson } from "@/lib/api";
import { ownerAnswer, ownerItemOut, ownerRoute } from "@/lib/api-business";
import { db } from "@/lib/db";
import { deleteItem, saveItem, toItemView } from "@/lib/sale-items-server";

type Params = { params: Promise<{ id: string }> };

/** One of the owner's items (#224). 404 when it isn't theirs or was deleted. */
export const GET = ownerRoute(async (_req: Request, { params }: Params, o) => {
  const { id } = await params;
  const row = await db.saleItem.findFirst({ where: { id, businessId: o.business.id } });
  if (!row) return fail(404, "not_found", "This item was deleted.");
  return ok({ item: ownerItemOut(toItemView(row), o.business.slug) }, { cache: false });
});

/** Saves the whole item: the same body as POST /business/items. Editing answers "Still for sale?" too. */
export const PATCH = ownerRoute(async (req: Request, { params }: Params, o) => {
  const { id } = await params;
  const body = await readJson(req);
  if (!body) return badJson();
  const r = await saveItem(o.business.id, { ...body, id });
  if (!r.ok) return ownerAnswer(r);
  const row = await db.saleItem.findUniqueOrThrow({ where: { id: r.id } });
  return ownerAnswer({ ok: true, id: r.id, item: ownerItemOut(toItemView(row), o.business.slug) });
});

/** Deletes the item for good. Its photos stay in storage until the team's cleanup. */
export const DELETE = ownerRoute(async (_req: Request, { params }: Params, o) => {
  const { id } = await params;
  return ownerAnswer(await deleteItem(o.business.id, id));
});
