// The Worker's entry (issue #163). Every request goes to the Next.js app that OpenNext builds into .open-next/.
// Cloudflare's cron triggers (wrangler.jsonc, production only: the two Workers share one database) run the jobs by
// calling a route inside this Worker, with a one-time key nothing outside can know: the daily job at 08:00
// (/api/cron/daily), and every hour the pushes held during people's quiet hours and any stuck emails
// (/api/cron/hourly, issues #227 and #235). The outbox queue (issue #235) works the same way: each batch of emails
// and pushes goes to /api/queue/outbox, and each message is acknowledged or retried by the answer.
import handler from "../.open-next/worker.js";

/** Must match the daily trigger in wrangler.jsonc; every other trigger runs the hourly job. */
const DAILY = "0 8 * * *";

/** A one-time key, valid while `run` lasts (checked by src/lib/cron-auth.ts). */
async function withKey(run) {
  const key = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
  const keys = (globalThis.__plugKeys ??= new Set());
  keys.add(key);
  try {
    return await run(key);
  } finally {
    keys.delete(key);
  }
}

/** Waits before a retry: 10 s, 20 s, 40 s… up to 15 minutes. */
const backoff = (attempts) => Math.min(900, 10 * 2 ** Math.max(0, attempts - 1));

const worker = {
  fetch: handler.fetch,

  async scheduled(controller, env, ctx) {
    const job = controller.cron === DAILY ? "daily" : "hourly";
    ctx.waitUntil(
      withKey(async (key) => {
        const req = new Request(`https://theplugafrica.org/api/cron/${job}`, { method: "POST", headers: { "x-plug-cron": key } });
        const res = await handler.fetch(req, env, ctx);
        console.log(`Cron ${controller.cron}: ${res.status} ${await res.text()}`);
      }).catch((err) => console.error(`Cron ${controller.cron} failed: ${err}`)),
    );
  },

  async queue(batch, env, ctx) {
    let results = [];
    try {
      results = await withKey(async (key) => {
        const req = new Request("https://theplugafrica.org/api/queue/outbox", {
          method: "POST",
          headers: { "x-plug-cron": key, "Content-Type": "application/json" },
          body: JSON.stringify({ messages: batch.messages.map((m) => m.body) }),
        });
        const res = await handler.fetch(req, env, ctx);
        if (!res.ok) throw new Error(`outbox answered ${res.status}`);
        return (await res.json()).results ?? [];
      });
    } catch (err) {
      // Nothing was confirmed: everything is tried again later. Sending is claimed per message, so nothing goes twice.
      console.error(`Outbox batch failed: ${err}`);
    }
    batch.messages.forEach((m, i) => {
      const r = results[i];
      if (r === "sent" || r === "done" || r === "failed") m.ack();
      else m.retry({ delaySeconds: backoff(m.attempts) });
    });
  },
};

export default worker;
