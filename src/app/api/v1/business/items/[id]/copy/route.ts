import { ownerAnswer, ownerItemOut, ownerRoute } from "@/lib/api-business";
import { db } from "@/lib/db";
import { copyItem, toItemView } from "@/lib/sale-items-server";

/** A new item like this one, without its photos, hidden until it has them (#224). Answers { ok, id, item }. */
export const POST = ownerRoute(async (_req: Request, { params }: { params: Promise<{ id: string }> }, o) => {
  const { id } = await params;
  const r = await copyItem(o.business.id, id);
  if (!r.ok) return ownerAnswer(r);
  const row = await db.saleItem.findUniqueOrThrow({ where: { id: r.id } });
  return ownerAnswer({ ok: true, id: r.id, item: ownerItemOut(toItemView(row), o.business.slug) });
});
