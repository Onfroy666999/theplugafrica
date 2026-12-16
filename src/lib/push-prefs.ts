// A person's notification choices (issue #227): one switch per kind, and quiet hours. Stored as JSON on
// User.notifyPrefs; anything missing takes its default, so adding a kind later needs no migration.
// Client-safe: no database here.

/** Every kind of push, its default and who it's for. Keys are stored: never rename one, add new ones at the end. */
export const NOTIFY_KINDS = {
  replies: { on: true, owner: false, label: "Replies and quotes" },
  deals: { on: true, owner: false, label: "Deals to confirm" },
  followUps: { on: true, owner: false, label: "Did you go ahead?" },
  newInCity: { on: true, owner: false, label: "New in your city" },
  news: { on: false, owner: false, label: "News and offers" },
  leads: { on: true, owner: true, label: "New leads" },
  reviews: { on: true, owner: true, label: "New reviews" },
  stock: { on: true, owner: true, label: "Still for sale?" },
} as const;

export type NotifyKind = keyof typeof NOTIFY_KINDS;
export const isNotifyKind = (k: string): k is NotifyKind => Object.hasOwn(NOTIFY_KINDS, k);

export type NotifyPrefs = { kinds: Record<NotifyKind, boolean>; quiet: { on: boolean; from: string; until: string } };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const DEFAULT_QUIET = { on: true, from: "22:00", until: "07:00" };

/** The stored JSON (or nothing) as complete choices. */
export function readPrefs(raw: unknown): NotifyPrefs {
  const o = (raw && typeof raw === "object" ? raw : {}) as { kinds?: Record<string, unknown>; quiet?: Record<string, unknown> };
  const kinds = {} as Record<NotifyKind, boolean>;
  for (const k of Object.keys(NOTIFY_KINDS) as NotifyKind[]) kinds[k] = typeof o.kinds?.[k] === "boolean" ? (o.kinds[k] as boolean) : NOTIFY_KINDS[k].on;
  const q = o.quiet ?? {};
  return {
    kinds,
    quiet: {
      on: typeof q.on === "boolean" ? q.on : DEFAULT_QUIET.on,
      from: typeof q.from === "string" && HHMM.test(q.from) ? q.from : DEFAULT_QUIET.from,
      until: typeof q.until === "string" && HHMM.test(q.until) ? q.until : DEFAULT_QUIET.until,
    },
  };
}

/**
 * Applies a change from the app. Unknown kinds and badly formed times are refused (null), so a typo can't silently
 * switch nothing.
 */
export function mergePrefs(current: NotifyPrefs, patch: unknown): NotifyPrefs | null {
  if (!patch || typeof patch !== "object") return null;
  const p = patch as { kinds?: unknown; quiet?: unknown };
  const next: NotifyPrefs = { kinds: { ...current.kinds }, quiet: { ...current.quiet } };
  if (p.kinds !== undefined) {
    if (!p.kinds || typeof p.kinds !== "object") return null;
    for (const [k, v] of Object.entries(p.kinds)) {
      if (!isNotifyKind(k) || typeof v !== "boolean") return null;
      next.kinds[k] = v;
    }
  }
  if (p.quiet !== undefined) {
    if (!p.quiet || typeof p.quiet !== "object") return null;
    const q = p.quiet as Record<string, unknown>;
    if (q.on !== undefined) {
      if (typeof q.on !== "boolean") return null;
      next.quiet.on = q.on;
    }
    for (const f of ["from", "until"] as const) {
      if (q[f] === undefined) continue;
      if (typeof q[f] !== "string" || !HHMM.test(q[f] as string)) return null;
      next.quiet[f] = q[f] as string;
    }
  }
  return next;
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/**
 * When a push may go out: now, or the end of the person's quiet hours. Times are Ghana time, which is UTC all year
 * (no daylight saving), so UTC hours are used directly. Quiet hours may cross midnight (22:00 to 07:00).
 */
export function sendAfter(prefs: NotifyPrefs, now = new Date()): Date {
  const q = prefs.quiet;
  if (!q.on || q.from === q.until) return now;
  const from = minutes(q.from);
  const until = minutes(q.until);
  const t = now.getUTCHours() * 60 + now.getUTCMinutes();
  const quiet = from < until ? t >= from && t < until : t >= from || t < until;
  if (!quiet) return now;
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), Math.floor(until / 60), until % 60));
  if (end <= now) end.setUTCDate(end.getUTCDate() + 1);
  return end;
}
