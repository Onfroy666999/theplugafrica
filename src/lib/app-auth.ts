import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { db } from "./db";
import type { Visitor } from "./users";

// Signing in from the mobile apps (issue #213). The same accounts as the website, but no cookies: the app holds two
// tokens. The access token is short-lived and goes in the Authorization header of every request. The refresh token
// lasts much longer, is sent only to get a new access token, and is stored here only as a hash, so a copy of the
// database can't be used to sign in as anyone. Each device has its own AppSession, which can be ended on its own.

export const ACCESS_MINUTES = 30;
/** A session ends this long after the app last refreshed it. */
export const REFRESH_DAYS = 60;

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET is missing or too short.");
  return s;
}
// Its own key: a website cookie can't be used as an app token, or the reverse.
const key = () => new TextEncoder().encode(`${secret()}:app-access`);

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

async function hashToken(token: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`app-refresh:${token}`))));
}

/** 256 random bits, as text that is safe in JSON. */
const newRefreshToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));

const accessToken = (userId: string, sessionId: string) =>
  new SignJWT({ sid: sessionId }).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setAudience("app").setIssuedAt().setExpirationTime(`${ACCESS_MINUTES}m`).sign(key());

export type AppTokens = { accessToken: string; expiresIn: number; refreshToken: string };

const refreshEnd = () => new Date(Date.now() + REFRESH_DAYS * 86_400_000);

/** A new session on one device, after the emailed code was right. */
export async function startAppSession(userId: string, device?: string | null): Promise<AppTokens> {
  const refreshToken = newRefreshToken();
  const s = await db.appSession.create({ data: { userId, tokenHash: await hashToken(refreshToken), device: device || null, expiresAt: refreshEnd() }, select: { id: true } });
  // Now and then, clear sessions that ended more than a month ago.
  if (Math.random() < 0.05) await db.appSession.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 30 * 86_400_000) } } });
  return { accessToken: await accessToken(userId, s.id), expiresIn: ACCESS_MINUTES * 60, refreshToken };
}

const live = (s: { revokedAt: Date | null; expiresAt: Date; createdAt: Date; user: { sessionsSince: Date } }) =>
  !s.revokedAt && s.expiresAt > new Date() && s.createdAt.getTime() >= s.user.sessionsSince.getTime() - 1000;

/** A new access token for a refresh token that is still good; null otherwise. Using it keeps the session alive. */
export async function refreshAppSession(refreshToken: string): Promise<Omit<AppTokens, "refreshToken"> | null> {
  if (!/^[0-9a-f]{64}$/.test(refreshToken)) return null;
  const s = await db.appSession.findUnique({ where: { tokenHash: await hashToken(refreshToken) }, select: { id: true, userId: true, revokedAt: true, expiresAt: true, createdAt: true, user: { select: { sessionsSince: true } } } });
  if (!s || !live(s)) return null;
  await db.appSession.update({ where: { id: s.id }, data: { lastUsedAt: new Date(), expiresAt: refreshEnd() } });
  return { accessToken: await accessToken(s.userId, s.id), expiresIn: ACCESS_MINUTES * 60 };
}

export type AppUser = Visitor & { sessionId: string };

/**
 * The signed-in person behind a request, from `Authorization: Bearer <access token>`. Checked against the database
 * every time, so signing out or deleting the account stops a token at once, not when it expires.
 */
export async function appUser(req: Request): Promise<AppUser | null> {
  const m = /^Bearer ([A-Za-z0-9._-]{20,2000})$/.exec(req.headers.get("authorization") ?? "");
  if (!m) return null;
  let sid: string, sub: string;
  try {
    const { payload } = await jwtVerify(m[1], key(), { algorithms: ["HS256"], audience: "app" });
    if (!payload.sub || typeof payload.sid !== "string") return null;
    sub = payload.sub;
    sid = payload.sid;
  } catch {
    return null;
  }
  const s = await db.appSession.findUnique({
    where: { id: sid },
    select: { userId: true, revokedAt: true, expiresAt: true, createdAt: true, user: { select: { id: true, email: true, name: true, phone: true, createdAt: true, sessionsSince: true, lastSignInWith: true, googleSub: true } } },
  });
  if (!s || s.userId !== sub || !live(s)) return null;
  const u = s.user;
  return { id: u.id, email: u.email, name: u.name, phone: u.phone, createdAt: u.createdAt, lastSignInWith: u.lastSignInWith, google: !!u.googleSub, sessionId: sid };
}

/** Signs this device out. Other devices, and the website, stay signed in. */
export const endAppSession = (sessionId: string) => db.appSession.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });

/** Signs out by refresh token, for an app whose access token has already expired. */
export async function endAppSessionByToken(refreshToken: string) {
  if (!/^[0-9a-f]{64}$/.test(refreshToken)) return;
  await db.appSession.updateMany({ where: { tokenHash: await hashToken(refreshToken), revokedAt: null }, data: { revokedAt: new Date() } });
}
