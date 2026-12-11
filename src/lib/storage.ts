import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";

// Uploaded photo storage (issues #3, #223).
//
// New photos go to Cloudflare R2 through the Worker's PHOTOS binding (bucket `theplugafrica-photos`). They're served
// from PHOTOS_URL (the bucket's public custom domain, https://photos.theplugafrica.org, a var in wrangler.jsonc), which
// Cloudflare caches and where downloads are free. On Workers that's required: OpenNext's image resizer fetches relative
// addresses from the static files only, so it couldn't read a photo served by a route. `next dev` keeps its local R2
// copy and serves it at /photos/<key> (src/app/photos/[...key]/route.ts).
//
// Photos uploaded before #223 live in Supabase Storage (SUPABASE_URL + SUPABASE_SECRET_KEY). Their addresses stay
// valid, they can still be deleted, and Admin › Photos moves them to R2 (moveToR2 below).
//
// With neither (a local `next start`), uploads are saved to public/uploads by photo-upload.ts.
//
// Every file is stored under the key uploads/<name>, in both places, so a moved photo keeps its name.

const BUCKET = process.env.SUPABASE_BUCKET || "business-photos";
const ROUTE = "/photos/";

// The few R2 calls we use (the full types come from @cloudflare/workers-types, which this project doesn't load).
type R2Object = { key: string; uploaded: Date; httpMetadata?: { contentType?: string } };
type R2Body = R2Object & { body: ReadableStream; httpEtag: string };
type R2List = { objects: R2Object[]; truncated: boolean; cursor?: string };
export type R2Like = {
  put(key: string, value: ArrayBuffer | ReadableStream, options?: { httpMetadata?: { contentType?: string; cacheControl?: string }; onlyIf?: { etagDoesNotMatch: string } }): Promise<R2Object | null>;
  get(key: string): Promise<R2Body | null>;
  head(key: string): Promise<R2Object | null>;
  delete(keys: string | string[]): Promise<void>;
  list(options?: { prefix?: string; cursor?: string; limit?: number }): Promise<R2List>;
};

/** The R2 bucket when this Worker (or `next dev`) has the PHOTOS binding; null on a plain Node server. */
export function photoBucket(): R2Like | null {
  try {
    return ((getCloudflareContext().env as { PHOTOS?: R2Like }).PHOTOS ?? null) as R2Like | null;
  } catch {
    return null;
  }
}

function supabase() {
  const url = process.env.SUPABASE_URL?.replace(/\/+$/, "");
  const key = process.env.SUPABASE_SECRET_KEY;
  return url && key ? { url, key } : null;
}

/** R2 is usable: bound, and (outside development) with its public address set. */
const r2Ready = () => photoBucket() !== null && (process.env.NODE_ENV === "development" || r2Prefix() !== ROUTE);

/** True when uploads go to cloud storage (R2, or Supabase for sites not moved yet). */
export const storageEnabled = () => r2Ready() || supabase() !== null;
export const r2Enabled = r2Ready;

/** Public address prefix of R2 photos: the custom domain, or this site's /photos/ route in development. Ends with "/". */
export function r2Prefix() {
  if (process.env.NODE_ENV === "development") return ROUTE;
  const base = process.env.PHOTOS_URL?.trim().replace(/\/+$/, "");
  return base && /^https:\/\/[a-z0-9.-]+$/i.test(base) ? `${base}/` : ROUTE;
}

/** Public address prefix of Supabase photos, e.g. https://<ref>.supabase.co/storage/v1/object/public/business-photos/ */
export function publicPrefix() {
  const url = process.env.SUPABASE_URL?.replace(/\/+$/, "");
  return url ? `${url}/storage/v1/object/public/${BUCKET}/` : null;
}

/** The R2 key of an R2 photo address, or null for any other address. Only keys under uploads/ with a plain name. */
export function r2Key(src: string): string | null {
  for (const prefix of new Set([r2Prefix(), ROUTE])) {
    if (!src.startsWith(prefix)) continue;
    const key = src.slice(prefix.length);
    return /^uploads\/[A-Za-z0-9._-]+$/.test(key) && !key.includes("..") ? key : null;
  }
  return null;
}

/** Photos the site may show: licensed/local files ("/images/...", "/uploads/...", "/photos/..."), R2 photos or our Supabase bucket. */
export function isAllowedPhoto(src: string) {
  if (src.startsWith("/") && !src.startsWith("//") && !src.startsWith("/\\")) return true;
  if (r2Key(src)) return true;
  const prefix = publicPrefix();
  return prefix !== null && src.startsWith(prefix);
}

const sbHeaders = (key: string) => ({ apikey: key, Authorization: `Bearer ${key}` });

/** Uploads one file and returns its public address: R2 when bound, otherwise Supabase. */
export async function uploadToStorage(name: string, body: ArrayBuffer, contentType: string): Promise<string> {
  const key = `uploads/${name}`;
  const bucket = r2Ready() ? photoBucket() : null;
  if (bucket) {
    await bucket.put(key, body, { httpMetadata: { contentType, cacheControl: "public, max-age=31536000, immutable" } });
    return `${r2Prefix()}${key}`;
  }
  const c = supabase();
  if (!c) throw new Error("Storage is not configured.");
  const res = await fetch(`${c.url}/storage/v1/object/${BUCKET}/${key}`, {
    method: "POST",
    headers: { ...sbHeaders(c.key), "Content-Type": contentType, "Cache-Control": "max-age=31536000", "x-upsert": "false" },
    body,
  });
  if (!res.ok) throw new Error(`Storage upload failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  return `${publicPrefix()}${key}`;
}

/** Deletes uploaded files by their public addresses, wherever they're stored. Returns how many were removed. */
export async function deleteFromStorage(urls: string[]): Promise<number> {
  let removed = 0;
  const bucket = photoBucket();
  const keys = urls.map(r2Key).filter((k): k is string => k !== null);
  if (bucket && keys.length) {
    for (let i = 0; i < keys.length; i += 1000) await bucket.delete(keys.slice(i, i + 1000));
    removed += keys.length;
  }
  const c = supabase();
  const prefix = publicPrefix();
  const paths = prefix ? urls.filter((u) => u.startsWith(prefix)).map((u) => u.slice(prefix.length)) : [];
  if (c && paths.length) {
    const res = await fetch(`${c.url}/storage/v1/object/${BUCKET}`, {
      method: "DELETE",
      headers: { ...sbHeaders(c.key), "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: paths }),
    });
    if (!res.ok) throw new Error(`Storage delete failed (${res.status})`);
    removed += ((await res.json().catch(() => [])) as unknown[]).length || paths.length;
  }
  return removed;
}

type StoredFile = { url: string; key: string; createdAt: Date };

async function listR2(limit = 5000): Promise<StoredFile[]> {
  const bucket = photoBucket();
  if (!bucket) return [];
  const out: StoredFile[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: "uploads/", cursor, limit: 1000 });
    for (const o of page.objects) out.push({ url: `${r2Prefix()}${o.key}`, key: o.key, createdAt: new Date(o.uploaded) });
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor && out.length < limit);
  return out;
}

async function listSupabase(limit = 5000): Promise<StoredFile[]> {
  const c = supabase();
  if (!c) return [];
  const out: StoredFile[] = [];
  for (let offset = 0; out.length < limit; offset += 1000) {
    const res = await fetch(`${c.url}/storage/v1/object/list/${BUCKET}`, {
      method: "POST",
      headers: { ...sbHeaders(c.key), "Content-Type": "application/json" },
      body: JSON.stringify({ prefix: "uploads", limit: 1000, offset, sortBy: { column: "created_at", order: "asc" } }),
    });
    if (!res.ok) break;
    const rows = (await res.json()) as { name: string; id: string | null; created_at?: string }[];
    for (const r of rows) if (r.id) out.push({ url: `${publicPrefix()}uploads/${r.name}`, key: `uploads/${r.name}`, createdAt: new Date(r.created_at ?? 0) });
    if (rows.length < 1000) break;
  }
  return out;
}

/** Uploaded photos with their upload time, oldest first, from R2 and Supabase (for cleaning up). */
export async function listStorageFiles(): Promise<{ url: string; createdAt: Date }[]> {
  const [a, b] = await Promise.all([listR2(), listSupabase()]);
  return [...a, ...b].sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime());
}

/** Public addresses of uploaded photos, newest first (the admin's photo library). */
export async function listStoragePhotos(): Promise<string[]> {
  const files = await listStorageFiles();
  return files
    .filter((f) => /\.(jpe?g|png|webp)$/i.test(f.url))
    .reverse()
    .slice(0, 500)
    .map((f) => f.url);
}

/**
 * Copies up to `batch` photos from Supabase into R2 (#223), keeping each key and skipping ones already there.
 * Returns how many were copied now and how many are still to copy. Nothing is deleted from Supabase here.
 */
export async function copySupabaseToR2(batch = 40): Promise<{ copied: number; left: number; failed: number }> {
  const bucket = r2Ready() ? photoBucket() : null;
  if (!bucket || !supabase()) return { copied: 0, left: 0, failed: 0 };
  const [old, have] = await Promise.all([listSupabase(), listR2()]);
  const there = new Set(have.map((f) => f.key));
  const todo = old.filter((f) => !there.has(f.key));
  let copied = 0;
  let failed = 0;
  for (const f of todo.slice(0, batch)) {
    const res = await fetch(f.url);
    if (!res.ok) {
      failed++;
      continue;
    }
    const type = res.headers.get("content-type") ?? "";
    await bucket.put(f.key, await res.arrayBuffer(), { httpMetadata: { contentType: /^image\/(jpeg|png|webp)$/.test(type) ? type : "image/jpeg", cacheControl: "public, max-age=31536000, immutable" } });
    copied++;
  }
  return { copied, failed, left: todo.length - copied };
}
