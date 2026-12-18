// Starts what the end-to-end tests need: a stand-in for the email provider, and (unless E2E_BASE_URL is set)
// the production build on port 3100 with email switched on and pointed at the stand-in.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { SignJWT, exportJWK, generateKeyPair } from "jose";

export const MAIL_PORT = 4599;
export const PAYSTACK_PORT = 4598;
/** Test-only values for the stand-in Paystack (issue #83). Real keys never appear in the repo. */
export const PAYSTACK_TEST_KEY = "sk_test_e2e_only";
export const PAYSTACK_TEST_PLAN = "PLN_e2e";
/** The business listing fee's plan (#156): GHS 100 a month. */
export const PAYSTACK_LISTING_PLAN = "PLN_listing_e2e";
/** Lets the tests run the daily job (#163) the way the cron trigger does. */
export const CRON_TEST_SECRET = "e2e-cron-secret-0123456789abcdef0123456789abcdef";
export const GOOGLE_PORT = 4597;
/** Test-only values for the stand-in Google (issue #136). */
export const GOOGLE_TEST_CLIENT = "e2e-google-client";
const GOOGLE_TEST_SECRET = "e2e-google-secret";
const APP_PORT = 3100;

export default async function setup() {
  if (existsSync(".env")) process.loadEnvFile(".env"); // doesn't override variables already set (CI sets its own)

  // The tests create and delete rows. Never let them near the hosted database.
  const host = (() => {
    try {
      return new URL(process.env.DATABASE_URL ?? "").hostname;
    } catch {
      return "";
    }
  })();
  if (!["localhost", "127.0.0.1", "::1"].includes(host) && !process.env.E2E_ALLOW_REMOTE_DB)
    throw new Error(`End-to-end tests only run against a local database (DATABASE_URL points to "${host || "nothing"}").`);
  if (!existsSync(".next/server/server-reference-manifest.json")) throw new Error("Run `npm run build` before the end-to-end tests.");

  // Stand-in email provider: POST /emails records a message, GET /__emails lists them, DELETE /__emails clears them.
  // The same server stands in for Expo's push service (issue #227): POST /push records the messages (a token with
  // "Gone" in it answers DeviceNotRegistered), GET /__push lists them, DELETE /__push clears them.
  // POST /__refuse { emails?: number[], push?: number[] } makes the next calls answer those statuses (and record
  // nothing), for the outbox queue's retries (issue #235).
  const emails: unknown[] = [];
  const pushes: { to: string; title: string; body: string; data: Record<string, unknown> }[] = [];
  const refuse: { emails: number[]; push: number[] } = { emails: [], push: [] };
  const mail = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.url === "/__refuse" && req.method === "POST") {
        const r = JSON.parse(body || "{}") as { emails?: number[]; push?: number[] };
        refuse.emails = r.emails ?? [];
        refuse.push = r.push ?? [];
        return res.writeHead(204).end();
      }
      if (req.method === "POST" && req.url !== "/__refuse") {
        const next = (req.url?.startsWith("/push") ? refuse.push : refuse.emails).shift();
        if (next) return res.writeHead(next, { "Content-Type": "application/json" }).end('{"message":"refused by the e2e stand-in"}');
      }
      if (req.url?.startsWith("/push") || req.url === "/__push") {
        if (req.method === "POST") {
          let batch: typeof pushes = [];
          try {
            batch = JSON.parse(body);
          } catch {}
          pushes.push(...batch);
          const data = batch.map((m) => (m.to.includes("Gone") ? { status: "error", details: { error: "DeviceNotRegistered" } } : { status: "ok", id: "e2e" }));
          return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ data }));
        }
        if (req.method === "DELETE") {
          pushes.length = 0;
          return res.writeHead(204).end();
        }
        return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(pushes));
      }
      if (req.method === "POST") {
        try {
          emails.push(JSON.parse(body));
        } catch {}
        res.writeHead(200, { "Content-Type": "application/json" }).end('{"id":"e2e"}');
      } else if (req.method === "DELETE") {
        emails.length = 0;
        res.writeHead(204).end();
      } else res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(emails));
    });
  });
  await new Promise<void>((r) => mail.listen(MAIL_PORT, r));

  // Stand-in Paystack (issue #83): checkout, verification, the plan, cancelling and the card page. Every call is
  // recorded; GET /__paystack lists them. A checkout's email is remembered so verifying its reference returns it.
  const calls: { method: string; path: string; body: unknown; auth: string | undefined }[] = [];
  const checkouts = new Map<string, Record<string, unknown>>();
  const paystack = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const url = req.url ?? "";
      const json = (status: number, data: unknown) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(data));
      if (url === "/__paystack") return json(200, calls);
      let parsed: Record<string, unknown> = {};
      try {
        parsed = body ? JSON.parse(body) : {};
      } catch {}
      calls.push({ method: req.method ?? "", path: url, body: parsed, auth: req.headers.authorization });
      if (req.headers.authorization !== `Bearer ${PAYSTACK_TEST_KEY}`) return json(401, { status: false, message: "Invalid key" });
      if (url === "/transaction/initialize") {
        // A reference the site chose (concierge fees) or one made here (the membership).
        const reference = String(parsed.reference ?? `e2e_${checkouts.size + 1}_${Date.now()}`);
        checkouts.set(reference, parsed);
        return json(200, { status: true, data: { authorization_url: `https://checkout.paystack.test/${reference}`, reference, access_code: "x" } });
      }
      const verify = url.match(/^\/transaction\/verify\/(.+)$/);
      if (verify) {
        const init = checkouts.get(decodeURIComponent(verify[1]));
        if (!init) return json(404, { status: false, message: "Transaction reference not found" });
        return json(200, {
          status: true,
          data: {
            status: "success",
            reference: decodeURIComponent(verify[1]),
            amount: init.plan ? 800 : init.amount,
            currency: "GHS",
            customer: { email: init.email, customer_code: "CUS_e2e" },
            plan: init.plan ?? null,
            metadata: init.metadata ?? null,
          },
        });
      }
      if (url === `/plan/${PAYSTACK_TEST_PLAN}`) return json(200, { status: true, data: { plan_code: PAYSTACK_TEST_PLAN, amount: 12345, currency: "GHS", interval: "monthly" } });
      if (url === `/plan/${PAYSTACK_LISTING_PLAN}`) return json(200, { status: true, data: { plan_code: PAYSTACK_LISTING_PLAN, amount: 10000, currency: "GHS", interval: "monthly" } });
      // Pay through The Plug (#167): the bank list and subaccounts. "0000000000" stands for an account Paystack refuses.
      if (url.startsWith("/bank?"))
        return json(200, { status: true, data: [{ name: "MTN Mobile Money", code: "MTN", type: "mobile_money", active: true }, { name: "GCB Bank", code: "040100", type: "ghipss", active: true }] });
      if (url === "/subaccount" && req.method === "POST") {
        if (parsed.account_number === "0000000000") return json(400, { status: false, message: "Account details are invalid" });
        return json(200, { status: true, data: { subaccount_code: `ACCT_e2e_${calls.length}`, settlement_bank: parsed.settlement_bank } });
      }
      if (url === "/subscription/disable") return json(200, { status: true, message: "Subscription disabled successfully" });
      if (/^\/subscription\/[^/]+\/manage\/link$/.test(url)) return json(200, { status: true, data: { link: "https://paystack.test/manage/e2e" } });
      return json(404, { status: false, message: "Not found" });
    });
  });
  await new Promise<void>((r) => paystack.listen(PAYSTACK_PORT, r));

  // Stand-in Google (issue #136). POST /__identity sets who the next sign-in is; POST /token checks the client and the
  // PKCE verifier and returns an ID token signed with a key made for this run; GET /jwks publishes that key.
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "e2e", alg: "RS256", use: "sig" };
  let identity: Record<string, unknown> = {};
  const google = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", async () => {
      const url = req.url ?? "";
      const json = (status: number, data: unknown) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(data));
      if (url === "/jwks") return json(200, { keys: [jwk] });
      if (url === "/__identity" && req.method === "POST") {
        identity = JSON.parse(body || "{}");
        return json(200, { ok: true });
      }
      // What the phone's own Google sign-in hands the app (issue #229): an ID token, minted here from the claims sent.
      if (url === "/__idtoken" && req.method === "POST") {
        const { audience, issuer, expiresIn, ...claims } = JSON.parse(body || "{}") as { audience?: string; issuer?: string; expiresIn?: string };
        const idToken = await new SignJWT(claims)
          .setProtectedHeader({ alg: "RS256", kid: "e2e" })
          .setIssuer(issuer ?? `http://localhost:${GOOGLE_PORT}`)
          .setAudience(audience ?? GOOGLE_TEST_CLIENT)
          .setIssuedAt()
          .setExpirationTime(expiresIn ?? "5m")
          .sign(privateKey);
        return json(200, { idToken });
      }
      if (url === "/token" && req.method === "POST") {
        const f = new URLSearchParams(body);
        if (f.get("client_id") !== GOOGLE_TEST_CLIENT || f.get("client_secret") !== GOOGLE_TEST_SECRET) return json(401, { error: "invalid_client" });
        if (!f.get("code") || !f.get("code_verifier")) return json(400, { error: "invalid_grant" });
        const { audience, issuer, ...claims } = identity as { audience?: string; issuer?: string };
        const idToken = await new SignJWT(claims)
          .setProtectedHeader({ alg: "RS256", kid: "e2e" })
          .setIssuer(issuer ?? `http://localhost:${GOOGLE_PORT}`)
          .setAudience(audience ?? GOOGLE_TEST_CLIENT)
          .setIssuedAt()
          .setExpirationTime("5m")
          .sign(privateKey);
        return json(200, { access_token: "x", id_token: idToken, token_type: "Bearer" });
      }
      return json(404, { error: "not_found" });
    });
  });
  await new Promise<void>((r) => google.listen(GOOGLE_PORT, r));

  let app: ChildProcess | undefined;
  if (!process.env.E2E_BASE_URL) {
    app = spawn(process.execPath, [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-p", String(APP_PORT)], {
      env: {
        ...process.env,
        NODE_ENV: "production",
        RESEND_API_KEY: "e2e-test-key",
        EMAIL_API_URL: `http://localhost:${MAIL_PORT}/emails`,
        EXPO_PUSH_URL: `http://localhost:${MAIL_PORT}/push`,
        NOTIFY_EMAIL: "team@example.test",
        TURNSTILE_SECRET_KEY: "",
        PAYSTACK_SECRET_KEY: PAYSTACK_TEST_KEY,
        PAYSTACK_PLAN_CODE: PAYSTACK_TEST_PLAN,
        PAYSTACK_LISTING_PLAN_CODE: PAYSTACK_LISTING_PLAN,
        CRON_SECRET: CRON_TEST_SECRET,
        SPLIT_PAYMENTS: "on",
        PAYSTACK_API_URL: `http://localhost:${PAYSTACK_PORT}`,
        GOOGLE_CLIENT_ID: GOOGLE_TEST_CLIENT,
        GOOGLE_CLIENT_SECRET: GOOGLE_TEST_SECRET,
        GOOGLE_APP_CLIENT_IDS: "e2e-google-ios",
        GOOGLE_AUTH_URL: `http://localhost:${GOOGLE_PORT}/auth`,
        GOOGLE_TOKEN_URL: `http://localhost:${GOOGLE_PORT}/token`,
        GOOGLE_JWKS_URL: `http://localhost:${GOOGLE_PORT}/jwks`,
        GOOGLE_ISSUER: `http://localhost:${GOOGLE_PORT}`,
      },
      stdio: ["ignore", "ignore", "inherit"],
    });
    const base = `http://localhost:${APP_PORT}`;
    const until = Date.now() + 90_000;
    for (;;) {
      try {
        if ((await fetch(base + "/robots.txt")).ok) break;
      } catch {}
      if (Date.now() > until || app.exitCode !== null) throw new Error("The app didn't start for the end-to-end tests.");
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  return async () => {
    app?.kill();
    await new Promise((r) => mail.close(r));
    await new Promise((r) => paystack.close(r));
    await new Promise((r) => google.close(r));
  };
}
