import { cronAllowed } from "@/lib/cron-auth";
import { type Delivery, EMAIL_GAP_MS, deliverEmail } from "@/lib/email";
import { deliverPushes } from "@/lib/push";
import type { OutboxMessage } from "@/lib/queue";

// The outbox queue's consumer (issue #235). The Worker's queue() handler (worker/index.mjs) posts each batch here
// in-process, with a one-time key like the scheduled jobs, and acknowledges or retries each message by the answer.
// Emails go one at a time with a gap, and the queue runs one batch at a time (wrangler.jsonc), so Resend's
// 10-a-second limit holds.

export const dynamic = "force-dynamic";

const isMessage = (m: unknown): m is OutboxMessage => {
  const o = m as OutboxMessage;
  return !!o && (o.kind === "email" || o.kind === "push") && typeof o.id === "string" && o.id.length > 0 && o.id.length <= 40;
};

export async function POST(req: Request) {
  if (!cronAllowed(req)) return new Response("Not allowed", { status: 401 });
  const body = (await req.json().catch(() => null)) as { messages?: unknown } | null;
  const messages = Array.isArray(body?.messages) ? body.messages.slice(0, 100) : [];
  const results: Delivery[] = [];
  let lastEmail = 0;
  for (const m of messages) {
    if (!isMessage(m)) {
      results.push("failed");
      continue;
    }
    if (m.kind === "email") {
      const wait = lastEmail + EMAIL_GAP_MS - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      lastEmail = Date.now();
      results.push(await deliverEmail(m.id).catch((): Delivery => "retry"));
    } else {
      const r = await deliverPushes([m.id]).catch(() => ({ sent: 0, retry: true }));
      results.push(r.retry ? "retry" : r.sent ? "sent" : "done");
    }
  }
  return Response.json({ results });
}
