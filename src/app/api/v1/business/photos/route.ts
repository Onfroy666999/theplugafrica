import { fail, tooMany } from "@/lib/api";
import { ownerAnswer, ownerRoute, photoOut } from "@/lib/api-business";
import { storePhotos } from "@/lib/photo-upload";
import { hit } from "@/lib/protect";
import { MAX_ITEM_PHOTOS } from "@/lib/sale-items";

/** Photos are shrunk on the phone first (about 1600 px, a few hundred KB each), so this is generous. */
const MAX_BYTES = 40 * 1024 * 1024;

/**
 * Uploads photos for the owner's items or page (#224): multipart/form-data with up to 12 `files` (JPG, PNG or WebP,
 * 6 MB each). The same checks as the website, and the same hourly limit per business. Answers { ok, photos: [{ path,
 * url }] }: send the `path`s back in an item's `images`.
 */
export const POST = ownerRoute(async (req: Request, _ctx: unknown, o) => {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) return fail(400, "bad_request", "Send the photos as multipart/form-data, in fields named files.");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return fail(413, "too_large", "That's too much at once. Send fewer photos.");
  if ((await hit(`owner-photos:${o.business.id}`, 3600)) > 30) return tooMany(3600, "You've uploaded a lot of photos in the last hour. Please try again later.");
  const form = await req.formData().catch(() => null);
  if (!form) return fail(400, "bad_request", "Send the photos as multipart/form-data, in fields named files.");
  const files = form.getAll("files");
  if (files.length > MAX_ITEM_PHOTOS) return ownerAnswer({ ok: false, error: `Up to ${MAX_ITEM_PHOTOS} photos at a time.`, field: "files" });
  const r = await storePhotos(files);
  if (!r.ok) return ownerAnswer({ ok: false, error: r.error, field: "files" });
  return ownerAnswer({ ok: true, photos: r.paths.map(photoOut) });
});
