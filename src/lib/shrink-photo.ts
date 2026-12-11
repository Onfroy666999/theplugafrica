// Shrinks photos in the browser before they're uploaded (#223), so a phone photo of 4–8 MB goes up as a few hundred KB:
// faster on mobile data, and far less storage. Used by every upload form; the server still checks each file and removes
// its metadata. Browser-only (canvas); a photo that can't be read here is sent as it is.

/** Longest side, in pixels. Items for sale are shown smaller than business and site photos. */
export const PHOTO_SIZES = { item: 1600, business: 2000, site: 2400 } as const;
const QUALITY = 0.82;
/** Already small enough: sent untouched. */
const SMALL = 500 * 1024;

const TYPES = ["image/jpeg", "image/png", "image/webp"];

/** A JPEG no longer than `max` on its longest side, upright, without its metadata; or the original when that's smaller. */
export async function shrinkPhoto(file: File, max: number = PHOTO_SIZES.business): Promise<File> {
  if (!TYPES.includes(file.type) || typeof createImageBitmap !== "function") return file;
  let bitmap: ImageBitmap;
  try {
    // "from-image" turns the pixels upright, since the camera's orientation tag doesn't survive the canvas.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file;
  }
  try {
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= SMALL) return file;
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    // A PNG's see-through parts would turn black in a JPEG.
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", QUALITY));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "photo"}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
  } finally {
    bitmap.close();
  }
}

/** Shrinks several photos one at a time (a phone may not have the memory for many full-size photos at once). */
export async function shrinkPhotos(files: Iterable<File>, max?: number): Promise<File[]> {
  const out: File[] = [];
  for (const f of files) out.push(await shrinkPhoto(f, max));
  return out;
}
