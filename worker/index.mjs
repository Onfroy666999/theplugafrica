// The Worker's entry (issue #163). Every request goes to the Next.js app that OpenNext builds into .open-next/;
// once a day, Cloudflare's cron trigger (wrangler.jsonc, production only: the two Workers share one database) runs
// the daily job by calling /api/cron/daily inside this Worker, with a one-time key nothing outside can know.
import handler from "../.open-next/worker.js";

const worker = {
  fetch: handler.fetch,

  async scheduled(controller, env, ctx) {
    const key = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
    globalThis.__plugCronKey = key;
    const req = new Request("https://theplugafrica.org/api/cron/daily", { method: "POST", headers: { "x-plug-cron": key } });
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
