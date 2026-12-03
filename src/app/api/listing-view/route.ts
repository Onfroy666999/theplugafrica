import { countView } from "@/lib/listing-views";

// The listing page's view beacon (issue #171). Always answers 204: a visitor learns nothing from it.
export async function POST(req: Request) {
  const slug = (await req.text().catch(() => "")).trim().slice(0, 100);
  if (/^[a-z0-9-]{1,100}$/.test(slug)) await countView(slug, req.headers.get("user-agent") ?? "").catch(() => false);
  return new Response(null, { status: 204 });
}
