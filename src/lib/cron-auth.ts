import "server-only";

// Who may run the scheduled jobs (issues #163, #227): the Worker's own scheduled() handler, which puts a one-time key
// on globalThis and calls the route in-process (worker/index.mjs), or a caller with CRON_SECRET (tests, a manual run).

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function cronAllowed(req: Request) {
  const key = req.headers.get("x-plug-cron") ?? "";
  const inProcess = (globalThis as { __plugCronKey?: string }).__plugCronKey ?? "";
  const secret = process.env.CRON_SECRET ?? "";
  return key.length >= 32 && ((inProcess.length >= 32 && same(key, inProcess)) || (secret.length >= 32 && same(key, secret)));
}
