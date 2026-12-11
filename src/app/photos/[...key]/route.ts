import { photoBucket } from "@/lib/storage";

// Serves an R2 photo (#223) when the bucket has no public custom domain (PHOTOS_URL), and in `next dev`, whose
// PHOTOS binding is a local copy. Only keys under uploads/ with a plain file name; nothing else in the bucket.

export async function GET(_req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const parts = (await params).key;
  const key = parts.join("/");
  const bucket = photoBucket();
  if (!bucket || parts.length !== 2 || parts[0] !== "uploads" || !/^[A-Za-z0-9._-]+\.(jpe?g|png|webp)$/i.test(parts[1]) || key.includes("..")) {
    return new Response("Not found", { status: 404 });
  }
  const obj = await bucket.get(key);
  if (!obj) return new Response("Not found", { status: 404 });
  const type = obj.httpMetadata?.contentType;
  return new Response(obj.body, {
    headers: {
      "Content-Type": type && /^image\/(jpeg|png|webp)$/.test(type) ? type : "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
      ETag: obj.httpEtag,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
