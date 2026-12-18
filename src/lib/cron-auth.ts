import "server-only";

// Who may run the scheduled jobs (issues #163, #227) and the outbox queue's consumer (#235): the Worker's own
// scheduled() and queue() handlers, which each add a one-time key to globalThis.__plugKeys for the length of the call
// and call the route in-process (worker/index.mjs), or a caller with CRON_SECRET (tests, a manual run).

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function cronAllowed(req: Request) {
  const key = req.headers.get("x-plug-cron") ?? "";
  if (key.length < 32) return false;
  const inProcess = [...((globalThis as { __plugKeys?: Set<string> }).__plugKeys ?? [])];
  const secret = process.env.CRON_SECRET ?? "";
  return inProcess.some((k) => k.length >= 32 && same(key, k)) || (secret.length >= 32 && same(key, secret));
}
