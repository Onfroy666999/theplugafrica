import "server-only";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";

// Sign in with Google (issue #136): OAuth 2.0 authorization code flow with PKCE, done by hand so nothing heavy is added to
// the Workers bundle. Google's ID token is verified against Google's published keys (issuer, audience, expiry), and
// only a Google-verified email is accepted.
//
// Off until GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are runtime secrets (docs/DEPLOY.md, "Google sign-in"). The
// endpoints can be pointed elsewhere only for the end-to-end tests' stand-in Google.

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
    jwksUrl: env("GOOGLE_JWKS_URL") ?? "https://www.googleapis.com/oauth2/v3/certs",
    issuers: env("GOOGLE_ISSUER") ? [env("GOOGLE_ISSUER")!] : ["https://accounts.google.com", "accounts.google.com"],
  };
}

export const googleEnabled = () => config() !== null;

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

export type GoogleProfile = { sub: string; email: string; name: string | null };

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

  let claims: Record<string, unknown>;
  try {
    claims = (await jwtVerify(idToken, createRemoteJWKSet(new URL(c.jwksUrl)), { issuer: c.issuers, audience: c.clientId })).payload;
  } catch {
    return { ok: false, reason: "id_token not valid" };
  }
  if (typeof claims.sub !== "string" || typeof claims.email !== "string") return { ok: false, reason: "id_token without sub or email" };
  // Only an address Google has verified: otherwise anyone could claim someone else's email and take over their account.
  if (claims.email_verified !== true && claims.email_verified !== "true") return { ok: false, reason: "email not verified by Google" };
  return {
    ok: true,
    profile: { sub: claims.sub, email: claims.email.trim().toLowerCase(), name: typeof claims.name === "string" ? claims.name.slice(0, 80) : null },
    next: typeof saved.next === "string" ? saved.next : "/account",
  };
}
