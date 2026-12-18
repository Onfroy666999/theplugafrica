// The outbox queue's consumer and the hourly sweep (issue #235). The tests' server has no Cloudflare queue, so
// emails are sent at once there; these tests drive /api/queue/outbox the way the Worker's queue() handler does.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE, clearEmails, clearPushes, db, emails, pushes } from "./helpers";
import { CRON_TEST_SECRET, MAIL_PORT } from "./setup";

const tag = Math.random().toString(36).slice(2, 8);
const TO = `e2e-outbox-${tag}@example.test`;
const USER = `e2e-outbox-user-${tag}@example.test`;
const TOKEN = `ExponentPushToken[e2eOutbox${tag}]`;

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const consume = (messages: unknown[], key = CRON_TEST_SECRET) =>
  fetch(`${BASE}/api/queue/outbox`, { method: "POST", headers: { "x-plug-cron": key, "content-type": "application/json" }, body: JSON.stringify({ messages }) });
const results = async (messages: unknown[]) => ((await (await consume(messages)).json()) as { results: string[] }).results;
const refuse = (r: { emails?: number[]; push?: number[] }) => fetch(`http://localhost:${MAIL_PORT}/__refuse`, { method: "POST", body: JSON.stringify(r) });
const outboxed = (subject: string, createdAt?: Date) =>
  db.outboxEmail.create({ data: { email: { to: [TO], subject, text: "Hello", html: "<p>Hello</p>" }, ...(createdAt && { createdAt }) } });
const mine = (subject: string) => (l: { to: string[]; subject: string }[]) => l.filter((e) => e.to.includes(TO) && e.subject === subject);

let userId: string;

beforeAll(async () => {
  const u = await db.user.create({ data: { email: USER, pushDevices: { create: { token: TOKEN, platform: "android" } } } });
  userId = u.id;
});

afterAll(async () => {
  await refuse({});
  await db.outboxEmail.deleteMany({ where: { email: { path: ["to"], array_contains: [TO] } } });
  await db.user.deleteMany({ where: { email: USER } });
});

describe("outbox queue consumer (#235)", () => {
  it("only answers the Worker's own key", async () => {
    expect((await consume([], "")).status).toBe(401);
    expect((await consume([], "x".repeat(64))).status).toBe(401);
  });

  it("sends an outboxed email, deletes it, and does nothing the second time", async () => {
    await clearEmails();
    const row = await outboxed(`Outbox one ${tag}`);
    expect(await results([{ kind: "email", id: row.id }])).toEqual(["sent"]);
    expect(mine(`Outbox one ${tag}`)(await emails((l) => mine(`Outbox one ${tag}`)(l).length > 0))).toHaveLength(1);
    expect(await db.outboxEmail.findUnique({ where: { id: row.id } })).toBeNull();
    expect(await results([{ kind: "email", id: row.id }])).toEqual(["done"]);
  });

  it("asks for a retry when Resend is busy, then sends it", async () => {
    await clearEmails();
    const row = await outboxed(`Outbox busy ${tag}`);
    await refuse({ emails: [429] });
    expect(await results([{ kind: "email", id: row.id }])).toEqual(["retry"]);
    const kept = await db.outboxEmail.findUniqueOrThrow({ where: { id: row.id } });
    expect(kept).toMatchObject({ attempts: 1, lastStatus: 429, claimedAt: null, failedAt: null });
    expect(await results([{ kind: "email", id: row.id }])).toEqual(["sent"]);
    expect(mine(`Outbox busy ${tag}`)(await emails((l) => mine(`Outbox busy ${tag}`)(l).length > 0))).toHaveLength(1);
  });

  it("gives up on an email refused for good, and keeps it marked", async () => {
    const row = await outboxed(`Outbox bad ${tag}`);
    await refuse({ emails: [422] });
    expect(await results([{ kind: "email", id: row.id }])).toEqual(["failed"]);
    expect(await db.outboxEmail.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ lastStatus: 422, failedAt: expect.any(Date) });
    expect(await results([{ kind: "email", id: row.id }])).toEqual(["done"]);
  });

  it("answers each message of a batch, and refuses what isn't a message", async () => {
    const a = await outboxed(`Outbox batch a ${tag}`);
    const b = await outboxed(`Outbox batch b ${tag}`);
    expect(await results([{ kind: "email", id: a.id }, { kind: "sms", id: "x" }, { kind: "email", id: b.id }, null])).toEqual(["sent", "failed", "sent", "failed"]);
  });

  it("sends a push, and retries it when Expo is down", async () => {
    await clearPushes();
    const m = await db.pushMessage.create({ data: { userId, kind: "leads", title: `Outbox push ${tag}`, body: "Hello" } });
    await refuse({ push: [503] });
    expect(await results([{ kind: "push", id: m.id }])).toEqual(["retry"]);
    expect((await db.pushMessage.findUniqueOrThrow({ where: { id: m.id } })).sentAt).toBeNull();
    expect(await results([{ kind: "push", id: m.id }])).toEqual(["sent"]);
    const sent = await pushes((l) => l.some((p) => p.title === `Outbox push ${tag}`));
    expect(sent.filter((p) => p.title === `Outbox push ${tag}` && p.to === TOKEN)).toHaveLength(1);
    expect(await results([{ kind: "push", id: m.id }])).toEqual(["done"]);
  });
});

describe("hourly sweep of the outbox (#235)", () => {
  it("sends emails still waiting after 10 minutes, and leaves newer ones to the queue", async () => {
    await clearEmails();
    const old = await outboxed(`Outbox stuck ${tag}`, new Date(Date.now() - 20 * 60_000));
    const fresh = await outboxed(`Outbox fresh ${tag}`);
    const out = (await (await fetch(`${BASE}/api/cron/hourly`, { method: "POST", headers: { "x-plug-cron": CRON_TEST_SECRET } })).json()) as Json;
    expect(out.emailsSwept).toBeGreaterThanOrEqual(1);
    expect(mine(`Outbox stuck ${tag}`)(await emails((l) => mine(`Outbox stuck ${tag}`)(l).length > 0))).toHaveLength(1);
    expect(await db.outboxEmail.findUnique({ where: { id: old.id } })).toBeNull();
    expect(await db.outboxEmail.findUnique({ where: { id: fresh.id } })).not.toBeNull();
  });
});
