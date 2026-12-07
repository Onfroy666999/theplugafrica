import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { stripPhotoMetadata } from "./photo-metadata";
import { onWorkers } from "./runtime";
import { deleteFromStorage, storageEnabled, uploadToStorage } from "./storage";

// Photo uploads (issues #3, #154), shared by the admin and business owners: Supabase Storage when configured, otherwise
// public/uploads on a local server. Every file is checked before any is saved.

const MAX_BYTES = 6 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** True when the file's first bytes match its declared type, so a renamed non-image is rejected. */
function looksLike(ext: string, b: Uint8Array) {
  if (ext === "jpg") return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (ext === "png") return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  if (ext === "webp") return String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP";
  return false;
}

export async function storePhotos(input: FormDataEntryValue[]): Promise<{ ok: true; paths: string[] } | { ok: false; error: string }> {
  const files = input.filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { ok: false, error: "Choose at least one photo." };
  if (!storageEnabled() && onWorkers) return { ok: false, error: "Photo storage isn't set up on this site yet." };

  const ready: { name: string; bytes: ArrayBuffer; type: string }[] = [];
  for (const f of files) {
    const ext = TYPES[f.type];
    if (!ext) return { ok: false, error: `${f.name}: use JPG, PNG or WebP.` };
    if (f.size > MAX_BYTES) return { ok: false, error: `${f.name} is over 6 MB.` };
    const bytes = await f.arrayBuffer();
    if (!looksLike(ext, new Uint8Array(bytes.slice(0, 12)))) return { ok: false, error: `${f.name} isn't a valid ${ext.toUpperCase()} image.` };
    // Without the location, device and other details a camera embeds (#191); the picture itself is untouched.
    const clean = stripPhotoMetadata(ext, new Uint8Array(bytes));
    ready.push({ name: `${Date.now().toString(36)}-${randomBytes(6).toString("hex")}.${ext}`, bytes: clean.slice().buffer, type: f.type });
  }

  try {
    if (storageEnabled()) {
      // If one file fails, remove the ones that did upload: nothing is left in storage that no business can use (#94).
      const results = await Promise.allSettled(ready.map((r) => uploadToStorage(r.name, r.bytes, r.type)));
      const done = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
      if (done.length < results.length) {
        await deleteFromStorage(done).catch(() => 0);
        throw new Error("One or more photos didn't upload");
      }
      return { ok: true, paths: done };
    }
    const dir = path.join(process.cwd(), "public", "uploads");
    await mkdir(dir, { recursive: true });
    for (const r of ready) await writeFile(path.join(dir, r.name), Buffer.from(r.bytes));
    return { ok: true, paths: ready.map((r) => `/uploads/${r.name}`) };
  } catch (e) {
    console.error(e);
    return { ok: false, error: "The upload didn't go through. Try again in a moment." };
  }
}
