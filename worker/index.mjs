// The Worker's entry (issue #163). Every request goes to the Next.js app that OpenNext builds into .open-next/.
// Cloudflare's cron triggers (wrangler.jsonc, production only: the two Workers share one database) run the jobs by
// calling a route inside this Worker, with a one-time key nothing outside can know: the daily job at 08:00
// (/api/cron/daily), and every hour the pushes held during people's quiet hours (/api/cron/hourly, issue #227).
import handler from "../.open-next/worker.js";

/** Must match the daily trigger in wrangler.jsonc; every other trigger runs the hourly job. */
const DAILY = "0 8 * * *";

const worker = {
  fetch: handler.fetch,

  async scheduled(controller, env, ctx) {
    const key = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
    globalThis.__plugCronKey = key;
    const job = controller.cron === DAILY ? "daily" : "hourly";
    const req = new Request(`https://theplugafrica.org/api/cron/${job}`, { method: "POST", headers: { "x-plug-cron": key } });
    ctx.waitUntil(
      Promise.resolve(handler.fetch(req, env, ctx))
        .then(async (res) => console.log(`Cron ${controller.cron}: ${res.status} ${await res.text()}`))
        .catch((err) => console.error(`Cron ${controller.cron} failed: ${err}`))
        .finally(() => {
          globalThis.__plugCronKey = undefined;
        }),
    );
  },
};

export default worker;
