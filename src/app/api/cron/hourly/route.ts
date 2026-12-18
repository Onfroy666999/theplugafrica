import { cronAllowed } from "@/lib/cron-auth";
import { sweepEmails } from "@/lib/email";
import { flushPushes } from "@/lib/push";

// The hourly job (issue #227): sends the push notifications held during people's quiet hours, and (issue #235) any
// email still waiting in the outbox after 10 minutes. Called like the daily job (see ../daily/route.ts and
// worker/index.mjs).

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!cronAllowed(req)) return new Response("Not allowed", { status: 401 });
  const out = { ...(await flushPushes()), ...(await sweepEmails()) };
  console.log(`Hourly jobs: ${JSON.stringify(out)}`);
  return Response.json(out);
}
