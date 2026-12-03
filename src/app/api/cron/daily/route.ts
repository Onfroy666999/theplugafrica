import { runDailyJobs } from "@/lib/follow-ups";

// The daily job (issue #163): follow-ups, deal reminders and expiring quotes. Cloudflare's cron trigger calls the
// Worker's scheduled() (worker/index.mjs), which calls this route in-process with a one-time key it has just put on
// globalThis, so nothing outside the Worker can trigger it. CRON_SECRET (optional) allows a manual or test run.

export const dynamic = "force-dynamic";

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function POST(req: Request) {
  const key = req.headers.get("x-plug-cron") ?? "";
  const inProcess = (globalThis as { __plugCronKey?: string }).__plugCronKey ?? "";
  const secret = process.env.CRON_SECRET ?? "";
  const allowed = key.length >= 32 && ((inProcess.length >= 32 && same(key, inProcess)) || (secret.length >= 32 && same(key, secret)));
  if (!allowed) return new Response("Not allowed", { status: 401 });
  const out = await runDailyJobs();
  // Counts only: no customer details in the logs.
  console.log(`Daily jobs: ${JSON.stringify(out)}`);
  return Response.json(out);
}
