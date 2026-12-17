import { cronAllowed } from "@/lib/cron-auth";
import { flushPushes } from "@/lib/push";

// The hourly job (issue #227): sends the push notifications held during people's quiet hours. Called like the daily
// job (see ../daily/route.ts and worker/index.mjs).

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!cronAllowed(req)) return new Response("Not allowed", { status: 401 });
  const out = await flushPushes();
  console.log(`Hourly jobs: ${JSON.stringify(out)}`);
  return Response.json(out);
}
