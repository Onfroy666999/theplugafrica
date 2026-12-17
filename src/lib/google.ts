import "server-only";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";

// Sign in with Google (issue #136): OAuth 2.0 authorization code flow with PKCE, done by hand so nothing heavy is added to
// the Workers bundle. Google's ID token is verified against Google's published keys (issuer, audience, expiry), and
// only a Google-verified email is accepted.
//
// Off until GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are runtime secrets (docs/DEPLOY.md, "Google sign-in"). The
// endpoints can be pointed elsewhere only for the end-to-end tests' stand-in Google.
//
// The apps (issue #229) sign in with Google's own sign-in on the phone and send us its ID token. That token is made for
// the website's client ID (the apps pass it as their "web client ID"), or for an app's own client ID listed in
// GOOGLE_APP_CLIENT_IDS. It is checked the same way as the website's: Google's keys, issuer, audience, expiry and a
// verified email.

const env = (k: string) => process.env[k] || undefined;

function config() {
  const clientId = env("GOOGLE_CLIENT_ID");
  const clientSecret = env("GOOGLE_CLIENT_SECRET");
  if (!clientId || !clientSecret) return null;
  return {
    clientId,
    clientSecret,
    authUrl: env("GOOGLE_AUTH_URL") ?? "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: env("GOOGLE_TOKEN_URL") ?? "https://oauth2.googleapis.com/token",
  };
}

export const googleEnabled = () => config() !== null;

const issuers = () => (env("GOOGLE_ISSUER") ? [env("GOOGLE_ISSUER")!] : ["https://accounts.google.com", "accounts.google.com"]);
let keySet: { url: string; get: ReturnType<typeof createRemoteJWKSet> } | null = null;
/** Google's published keys, fetched once and kept (jose refreshes them when Google rotates its keys). */
function googleKeys() {
  const url = env("GOOGLE_JWKS_URL") ?? "https://www.googleapis.com/oauth2/v3/certs";
  if (keySet?.url !== url) keySet = { url, get: createRemoteJWKSet(new URL(url)) };
  return keySet.get;
}

export type GoogleProfile = { sub: string; email: string; name: string | null };
type Checked = { ok: true; profile: GoogleProfile; tokenId: string } | { ok: false; reason: string };

/** Checks a Google ID token: Google's signature, issuer, one of `audience`, expiry, and an email Google has verified. */
async function checkIdToken(idToken: string, audience: string[]): Promise<Checked> {
  let claims: Record<string, unknown>;
  try {
    claims = (await jwtVerify(idToken, googleKeys(), { issuer: issuers(), audience })).payload;
  } catch {
    return { ok: false, reason: "id_token not valid" };
  }
  if (typeof claims.sub !== "string" || typeof claims.email !== "string") return { ok: false, reason: "id_token without sub or email" };
  // Only an address Google has verified: otherwise anyone could claim someone else's email and take over their account.
  if (claims.email_verified !== true && claims.email_verified !== "true") return { ok: false, reason: "email not verified by Google" };
  return {
    ok: true,
    profile: { sub: claims.sub, email: claims.email.trim().toLowerCase(), name: typeof claims.name === "string" ? claims.name.slice(0, 80) : null },
    // What makes this token itself unique, so it can be used once only.
    tokenId: typeof claims.jti === "string" ? claims.jti : `${claims.sub}:${String(claims.iat)}`,
  };
}

/** The audiences an app's ID token may carry; null when Google sign-in is off. */
function appAudiences() {
  const web = env("GOOGLE_CLIENT_ID");
  if (!web) return null;
  const apps = (env("GOOGLE_APP_CLIENT_IDS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return [web, ...apps];
}

export const appGoogleEnabled = () => appAudiences() !== null;

/** For the apps (issue #229): checks the ID token the phone got from Google's own sign-in. */
export async function checkAppIdToken(idToken: string): Promise<Checked> {
  const audience = appAudiences();
  if (!audience) return { ok: false, reason: "off" };
  return checkIdToken(idToken, audience);
}

/** The short-lived cookie that carries the state, PKCE verifier and where to go next, across the trip to Google. */
export const OAUTH_COOKIE = "plug_oauth";
export const OAUTH_MINUTES = 10;

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

function cookieKey() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET is missing or too short.");
  return new TextEncoder().encode(`${s}:google-oauth`);
}

/** Starts sign-in: the address to send the visitor to, and the signed cookie to set first. */
export async function startGoogle(redirectUri: string, next: string) {
  const c = config();
  if (!c) return null;
  const state = random();
  const verifier = random(48);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  const cookie = await new SignJWT({ state, verifier, next })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${OAUTH_MINUTES}m`)
    .sign(cookieKey());
  const url = new URL(c.authUrl);
  url.search = new URLSearchParams({
    client_id: c.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return { url: url.toString(), cookie };
}

/**
 * Finishes sign-in: checks the state against the cookie, swaps the code for an ID token and verifies it. Returns the
 * Google account, or a short reason for the log (never shown to the visitor).
 */
export async function finishGoogle(
  p: { code: string | null; state: string | null; cookie: string | undefined; redirectUri: string },
): Promise<{ ok: true; profile: GoogleProfile; next: string } | { ok: false; reason: string }> {
  const c = config();
  if (!c) return { ok: false, reason: "off" };
  if (!p.code || !p.state || !p.cookie) return { ok: false, reason: "missing code, state or cookie" };

  let saved: Record<string, unknown>;
  try {
    saved = (await jwtVerify(p.cookie, cookieKey(), { algorithms: ["HS256"] })).payload;
  } catch {
    return { ok: false, reason: "cookie invalid or expired" };
  }
  if (typeof saved.state !== "string" || saved.state !== p.state || typeof saved.verifier !== "string") return { ok: false, reason: "state mismatch" };

  const res = await fetch(c.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code: p.code, client_id: c.clientId, client_secret: c.clientSecret, redirect_uri: p.redirectUri, grant_type: "authorization_code", code_verifier: saved.verifier }),
  }).catch(() => null);
  if (!res?.ok) return { ok: false, reason: `token exchange failed (${res?.status ?? "network"})` };
  const idToken = ((await res.json().catch(() => ({}))) as { id_token?: unknown }).id_token;
  if (typeof idToken !== "string") return { ok: false, reason: "no id_token" };

  const checked = await checkIdToken(idToken, [c.clientId]);
  if (!checked.ok) return checked;
  return { ok: true, profile: checked.profile, next: typeof saved.next === "string" ? saved.next : "/account" };
}
