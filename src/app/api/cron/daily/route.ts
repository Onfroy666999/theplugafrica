import { cronAllowed } from "@/lib/cron-auth";
import { runDailyJobs } from "@/lib/follow-ups";

// The daily job (issue #163): follow-ups, deal reminders, expiring quotes, "Still for sale?" and "New in Accra".
// Cloudflare's cron trigger calls the Worker's scheduled() (worker/index.mjs), which calls this route in-process with
// a one-time key it has just put on globalThis, so nothing outside the Worker can trigger it. CRON_SECRET (optional)
// allows a manual or test run.

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!cronAllowed(req)) return new Response("Not allowed", { status: 401 });
  const out = await runDailyJobs();
  // Counts only: no customer details in the logs.
  console.log(`Daily jobs: ${JSON.stringify(out)}`);
  return Response.json(out);
}
