import "server-only";
import { db } from "./db";
import { type NotifyKind, readPrefs, sendAfter } from "./push-prefs";

// Push notifications to the mobile apps (issue #227), through Expo's push service: the apps register an Expo push
// token per phone (PushDevice). A push is only made when the person has a phone registered and that kind switched on;
// in their quiet hours it waits in PushMessage until the hourly job (flushPushes) sends it.
// Pushes go alongside emails, never instead of them. They carry no customer's phone or email.

const EXPO_URL = process.env.EXPO_PUSH_URL || "https://exp.host/--/api/v2/push/send";
/** Expo accepts at most 100 messages per call. */
const CHUNK = 100;
const KEEP_DAYS = 30;

/** An Expo push token as the app sends it. */
export const isPushToken = (t: unknown): t is string => typeof t === "string" && t.length <= 200 && /^Expo(nent)?PushToken\[[A-Za-z0-9_\-]+\]$/.test(t);

export type Push = { title: string; body: string; /** The app screen it opens, e.g. "/requests". */ url?: string };

/**
 * Sends (or keeps for after quiet hours) a push to one person. Never throws: a failed push must not break what
 * triggered it. Returns "sent", "held" or "skipped".
 */
export async function pushTo(userId: string | null | undefined, kind: NotifyKind, p: Push, now = new Date()): Promise<"sent" | "held" | "skipped"> {
  if (!userId) return "skipped";
  try {
    const u = await db.user.findUnique({ where: { id: userId }, select: { notifyPrefs: true, _count: { select: { pushDevices: true } } } });
    if (!u || !u._count.pushDevices) return "skipped";
    const prefs = readPrefs(u.notifyPrefs);
    if (!prefs.kinds[kind]) return "skipped";
    const after = sendAfter(prefs, now);
    const m = await db.pushMessage.create({ data: { userId, kind, title: p.title.slice(0, 120), body: p.body.slice(0, 300), url: p.url ?? null, sendAfter: after } });
    if (after > now) return "held";
    await deliver([m.id], now);
    return "sent";
  } catch {
    console.error("Push not sent: unexpected error");
    return "skipped";
  }
}

/** The same, for a person known only by email (a deal or lead from before they had an account linked). */
export async function pushToEmail(email: string | null | undefined, kind: NotifyKind, p: Push) {
  if (!email) return "skipped" as const;
  const u = await db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } }).catch(() => null);
  return pushTo(u?.id, kind, p);
}

/** Pushes held for quiet hours whose time has come, plus clearing old ones. Run by the hourly job. */
export async function flushPushes(now = new Date()) {
  const due = await db.pushMessage.findMany({ where: { sentAt: null, sendAfter: { lte: now } }, orderBy: { sendAfter: "asc" }, take: 500, select: { id: true } });
  const sent = due.length ? await deliver(due.map((d) => d.id), now) : 0;
  const cleared = await db.pushMessage.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - KEEP_DAYS * 86_400_000) } } });
  return { pushesSent: sent, pushesCleared: cleared.count };
}

/** Claims the messages (so two runs can't both send one), then sends each to every phone of its person. */
async function deliver(ids: string[], now: Date) {
  const claimed = await db.pushMessage.updateMany({ where: { id: { in: ids }, sentAt: null }, data: { sentAt: now } });
  if (!claimed.count) return 0;
  const messages = await db.pushMessage.findMany({ where: { id: { in: ids }, sentAt: now }, select: { title: true, body: true, url: true, user: { select: { pushDevices: { select: { token: true } } } } } });
  const out = messages.flatMap((m) =>
    m.user.pushDevices.map((d) => ({ to: d.token, title: m.title, body: m.body, sound: "default", channelId: "default", data: m.url ? { url: m.url } : {} })),
  );
  for (let i = 0; i < out.length; i += CHUNK) await sendToExpo(out.slice(i, i + CHUNK));
  return claimed.count;
}

type Ticket = { status: "ok" | "error"; details?: { error?: string } };

async function sendToExpo(batch: { to: string }[]) {
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
    if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
    const res = await fetch(EXPO_URL, { method: "POST", headers, body: JSON.stringify(batch) });
    // Status only in the logs: no tokens or message text.
    if (!res.ok) return console.error(`Push not sent: Expo returned ${res.status}`);
    const tickets = ((await res.json().catch(() => ({}))) as { data?: Ticket[] }).data ?? [];
    // A phone that uninstalled the app (or turned notifications off for good) is forgotten.
    const gone = tickets.flatMap((t, i) => (t.status === "error" && t.details?.error === "DeviceNotRegistered" && batch[i] ? [batch[i].to] : []));
    if (gone.length) await db.pushDevice.deleteMany({ where: { token: { in: gone } } });
  } catch {
    console.error("Push not sent: Expo unreachable");
  }
}
