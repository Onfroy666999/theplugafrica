import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";

// The outbox queue (issue #235): emails and push notifications are handed to Cloudflare Queues instead of being sent
// while the person waits. The Worker's queue() handler (worker/index.mjs) gives each batch back to
// /api/queue/outbox, which sends them at the providers' pace and asks for a retry when one is refused.
//
// A message carries only what to send and its id ({ kind, id }); the email or push itself waits in the database
// (OutboxEmail, PushMessage), so no address or text is stored in Cloudflare's queue.
//
// Only on Workers: `next start`, the tests and `next dev` have no queue consumer, so there everything is sent at once,
// as before. (`next dev` gets the binding from wrangler.jsonc, but nothing would ever read the queue.)

export type OutboxMessage = { kind: "email" | "push"; id: string };

type QueueLike = { send(body: OutboxMessage): Promise<unknown> };

function outbox(): QueueLike | null {
  if (process.env.NODE_ENV === "development") return null;
  try {
    return ((getCloudflareContext().env as { OUTBOX?: QueueLike }).OUTBOX ?? null) as QueueLike | null;
  } catch {
    return null;
  }
}

/** True when there's a queue to hand messages to; false means send now. */
export const queueOn = () => outbox() !== null;

/** Hands a message to the queue. False when there's no queue or Cloudflare refused it: the caller then sends at once. */
export async function enqueue(m: OutboxMessage): Promise<boolean> {
  const q = outbox();
  if (!q) return false;
  try {
    await q.send(m);
    return true;
  } catch {
    console.error(`Queue refused a message (${m.kind}): sending it now instead`);
    return false;
  }
}
