import "server-only";
import type { Prisma } from "@prisma/client";
import { accountFees, accountRequests, accountSaved } from "./account-data";
import { db } from "./db";
import { CATS } from "./directory";
import { layout, sendEmail } from "./email";
import { CITIES } from "./listings";
import { isPushToken } from "./push";
import { mergePrefs, readPrefs } from "./push-prefs";
import type { Visitor } from "./users";

// The app's Settings for a signed-in person (issue #227): city, interests, notification choices, the phones that get
// pushes, and a copy of their data. One copy of each rule, used by the API (src/app/api/v1/me/...).

/** Categories a person can be "into": every category but Emergency, which is for everyone. */
export const INTEREST_KEYS: string[] = CATS.filter((c) => c.key !== "emergency").map((c) => c.key);

export type Settings = { city: string | null; interests: string[]; notifications: ReturnType<typeof readPrefs> };

export async function getSettings(userId: string): Promise<Settings> {
  const u = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { city: true, interests: true, notifyPrefs: true } });
  return { city: u.city, interests: u.interests.filter((k) => INTEREST_KEYS.includes(k)), notifications: readPrefs(u.notifyPrefs) };
}

export type SettingsChange = { ok: true; settings: Settings } | { ok: false; error: string };

/** A change from the app; anything left out stays as it is. `city: null` means every city. */
export async function saveSettings(userId: string, body: Record<string, unknown>): Promise<SettingsChange> {
  const data: Prisma.UserUpdateInput = {};
  if (body.city !== undefined) {
    if (body.city !== null && (typeof body.city !== "string" || !CITIES.includes(body.city))) return { ok: false, error: `City must be one of ${CITIES.join(", ")}, or null for every city.` };
    data.city = body.city;
  }
  if (body.interests !== undefined) {
    if (!Array.isArray(body.interests) || body.interests.some((k) => typeof k !== "string" || !INTEREST_KEYS.includes(k))) return { ok: false, error: "Interests must be category keys from /categories." };
    data.interests = [...new Set(body.interests as string[])];
  }
  if (body.notifications !== undefined) {
    const current = await getSettings(userId);
    const next = mergePrefs(current.notifications, body.notifications);
    if (!next) return { ok: false, error: "Notifications: switch only the kinds listed, with true or false, and times as HH:MM." };
    data.notifyPrefs = next;
  }
  if (Object.keys(data).length) await db.user.update({ where: { id: userId }, data });
  return { ok: true, settings: await getSettings(userId) };
}

/** This phone gets this person's pushes. A token signed in to another account before moves to this one. */
export async function registerDevice(userId: string, token: unknown, platform: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isPushToken(token)) return { ok: false, error: "Send the Expo push token, as ExponentPushToken[...]." };
  if (platform !== "ios" && platform !== "android") return { ok: false, error: 'Platform must be "ios" or "android".' };
  // A few phones each is plenty; past that, the oldest is forgotten.
  await db.pushDevice.upsert({ where: { token }, create: { userId, token, platform }, update: { userId, platform, lastSeenAt: new Date() } });
  const extra = await db.pushDevice.findMany({ where: { userId }, orderBy: { lastSeenAt: "desc" }, skip: 10, select: { id: true } });
  if (extra.length) await db.pushDevice.deleteMany({ where: { id: { in: extra.map((d) => d.id) } } });
  return { ok: true };
}

/** Signing out on a phone: it stops getting this person's pushes. Only their own device can be removed. */
export async function forgetDevice(userId: string, token: unknown) {
  if (typeof token !== "string") return;
  await db.pushDevice.deleteMany({ where: { userId, token } });
}

export const EXPORT_EVERY_MS = 86_400_000;

/**
 * "Get a copy of my data": emails the person what The Plug holds about them, as a JSON file. At most once a day.
 * Returns false when it was asked for too recently.
 */
export async function emailMyData(u: Visitor, now = new Date()): Promise<{ ok: true } | { ok: false; error: string; code: "limited" | "not_sent" }> {
  const claimed = await db.user.updateMany({ where: { id: u.id, OR: [{ dataExportAt: null }, { dataExportAt: { lt: new Date(now.getTime() - EXPORT_EVERY_MS) } }] }, data: { dataExportAt: now } });
  if (!claimed.count) return { ok: false, code: "limited", error: "We've already emailed you a copy today. Try again tomorrow." };
  const [settings, requests, saved, fees, membership, devices, deals] = await Promise.all([
    getSettings(u.id),
    accountRequests(u, 500),
    accountSaved(u),
    accountFees(u, 500),
    db.membership.findUnique({ where: { userId: u.id }, select: { status: true, currentPeriodEnd: true, createdAt: true } }),
    db.pushDevice.findMany({ where: { userId: u.id }, select: { platform: true, createdAt: true } }),
    db.conciergeDeal.findMany({
      where: { OR: [{ customerEmail: { equals: u.email, mode: "insensitive" } }, { enquiry: { userId: u.id } }, { request: { userId: u.id } }] },
      select: { businessName: true, description: true, valuePesewas: true, customerStatus: true, createdAt: true },
    }),
  ]);
  const data = {
    exportedAt: now.toISOString(),
    account: { email: u.email, name: u.name, phone: u.phone, createdAt: u.createdAt.toISOString() },
    settings,
    phonesWithNotifications: devices,
    savedBusinesses: saved.map((s) => ({ name: s.name, city: s.city })),
    requests: requests.map((r) => ({ ref: r.ref, title: r.title, detail: r.detail, status: r.status, date: r.date.toISOString() })),
    deals: deals.map((d) => ({ business: d.businessName, for: d.description, pricePesewas: d.valuePesewas, yourAnswer: d.customerStatus, date: d.createdAt.toISOString() })),
    feesToThePlug: fees.map((f) => ({ ref: f.ref, status: f.status, amountPesewas: f.amountPesewas, for: f.deal.description })),
    conciergeMembership: membership,
  };
  const sent = await sendEmail({
    to: u.email,
    subject: "Your data from The Plug Africa",
    ...layout({
      heading: "Here's a copy of your data",
      intro: "You asked for a copy of what The Plug Africa holds about you. It's attached as a file (your-plug-data.json). If something in it is wrong, reply to this email, or change it in the app.",
      rows: [
        ["Requests", String(requests.length)],
        ["Saved businesses", String(saved.length)],
        ["Deals", String(deals.length)],
      ],
    }),
    attachments: [{ filename: "your-plug-data.json", content: Buffer.from(JSON.stringify(data, null, 2), "utf8").toString("base64") }],
  });
  if (!sent) {
    await db.user.update({ where: { id: u.id }, data: { dataExportAt: null } });
    return { ok: false, code: "not_sent", error: "We couldn't send the email just now. Please try again later." };
  }
  return { ok: true };
}
