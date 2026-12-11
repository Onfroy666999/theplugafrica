"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { copySupabaseToR2, publicPrefix, r2Enabled, r2Prefix } from "@/lib/storage";

// Admin › Site photos (#223): owners move photos uploaded before R2 from Supabase Storage into R2. Each call copies a
// batch (a Worker request has a time limit); the screen calls again until nothing is left. Once everything is copied,
// every stored address is rewritten in one go. The Supabase copies are kept: nothing is deleted here.

export type MoveResult = { ok: true; copied: number; left: number; failed: number; rewritten: number } | { ok: false; error: string };

export async function movePhotosToR2(): Promise<MoveResult> {
  const admin = await requireAdmin("delete");
  const from = publicPrefix();
  if (!r2Enabled() || !from) return { ok: false, error: "Both R2 and Supabase Storage need to be set up on this site to move photos." };
  const to = r2Prefix();
  const r = await copySupabaseToR2(40);
  let rewritten = 0;
  if (r.left === 0) {
    // Every address that starts with the Supabase prefix now has its file in R2 under the same key.
    const like = `%${from.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const counts = await db.$transaction([
      db.$executeRaw`UPDATE "Business" SET images = replace(images, ${from}, ${to}) WHERE images LIKE ${like}`,
      db.$executeRaw`UPDATE "SaleItem" SET images = replace(images, ${from}, ${to}) WHERE images LIKE ${like}`,
      db.$executeRaw`UPDATE "Service" SET image = replace(image, ${from}, ${to}) WHERE image LIKE ${like}`,
      db.$executeRaw`UPDATE "SiteImage" SET url = replace(url, ${from}, ${to}) WHERE url LIKE ${like}`,
    ]);
    rewritten = counts.reduce((a, b) => a + b, 0);
    revalidatePath("/", "layout");
  }
  if (r.copied || rewritten) {
    await audit(admin, "photos.upload", `Moved ${r.copied} ${r.copied === 1 ? "photo" : "photos"} to R2${rewritten ? `; updated the addresses on ${rewritten} ${rewritten === 1 ? "record" : "records"}` : ""}`);
  }
  return { ok: true, ...r, rewritten };
}

/** How many saved records still point at Supabase Storage (0 when there's nothing to move). */
export async function photosLeftOnSupabase(): Promise<number> {
  await requireAdmin();
  const from = publicPrefix();
  if (!from) return 0;
  const [b, s, v, p] = await Promise.all([
    db.business.count({ where: { images: { contains: from } } }),
    db.saleItem.count({ where: { images: { contains: from } } }),
    db.service.count({ where: { image: { contains: from } } }),
    db.siteImage.count({ where: { url: { contains: from } } }),
  ]);
  return b + s + v + p;
}
