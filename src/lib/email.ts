import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { enqueue, queueOn } from "./queue";

// Email sending through Resend's REST API (issue #6). Off until RESEND_API_KEY is set.
// Until the domain is verified in Resend, use EMAIL_FROM "The Plug Africa <onboarding@resend.dev>": Resend then only
// delivers to the Resend account's own address, so set NOTIFY_EMAIL to that address for team notifications.

const API = process.env.EMAIL_API_URL || "https://api.resend.com/emails";

export const emailEnabled = () => Boolean(process.env.RESEND_API_KEY);

/** `attachments`: files as base64 (Resend's format), e.g. the data export (issue #227). */
export type Email = { to: string | string[]; subject: string; text: string; html: string; replyTo?: string; attachments?: { filename: string; content: string }[] };

/** What the provider answered: its HTTP status, or 0 when it couldn't be reached. */
async function post(e: Email): Promise<number> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return 0;
  try {
    const res = await fetch(API, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "The Plug Africa <onboarding@resend.dev>",
        to: Array.isArray(e.to) ? e.to : [e.to],
        subject: e.subject,
        text: e.text,
        html: e.html,
        ...(e.replyTo && { reply_to: e.replyTo }),
        ...(e.attachments?.length && { attachments: e.attachments }),
      }),
    });
    // Log the status only: no addresses or message contents in the logs.
    if (!res.ok) console.error(`Email not sent: provider returned ${res.status}`);
    return res.status;
  } catch {
    console.error("Email not sent: provider unreachable");
    return 0;
  }
}

const ok = (status: number) => status >= 200 && status < 300;
/** Worth trying again: too many at once (429), the provider's own trouble (5xx), or unreachable (0). */
const passing = (status: number) => status === 0 || status === 429 || status >= 500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Sends one email. Never throws: a failed email must not break the form that triggered it.
 *
 * On Workers it goes through the outbox queue (issue #235): saved in OutboxEmail, sent in the background at Resend's
 * pace, and retried when refused, so a burst of sign-ups can't lose emails. `urgent` (sign-in codes: the person is
 * waiting for it) sends at once and tries once more if refused, then falls back to the queue. Without a queue
 * (`next start`, tests) it's sent at once, as before. True means sent or safely queued.
 */
export async function sendEmail(e: Email, o: { urgent?: boolean } = {}): Promise<boolean> {
  if (!emailEnabled()) return false;
  if (!queueOn()) return ok(await post(e));
  if (o.urgent) {
    let status = await post(e);
    if (passing(status)) {
      await sleep(1000);
      status = await post(e);
    }
    if (!passing(status)) return ok(status);
  }
  try {
    const row = await db.outboxEmail.create({ data: { email: e as unknown as Prisma.InputJsonValue }, select: { id: true } });
    if (await enqueue({ kind: "email", id: row.id })) return true;
    return (await deliverEmail(row.id)) === "sent";
  } catch {
    console.error("Email not queued: sending it now instead");
    return ok(await post(e));
  }
}

/** After this many tries an email is given up on (kept with failedAt for the team to see in the logs). */
export const EMAIL_TRIES = 10;
/** A claim older than this belongs to a run that died; the email may be sent again. */
const CLAIM_MS = 2 * 60_000;
const KEEP_FAILED_DAYS = 14;

export type Delivery = "sent" | "retry" | "failed" | "done";

/**
 * Sends one outboxed email (the queue consumer and the hourly sweep). Claimed first, so two runs can't both send it;
 * deleted once sent. "retry": refused for now (429, 5xx, unreachable). "failed": refused for good or too many tries.
 * "done": nothing to do (already sent, being sent, or gone).
 */
export async function deliverEmail(id: string, now = new Date()): Promise<Delivery> {
  const claimed = await db.outboxEmail.updateMany({
    where: { id, failedAt: null, OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(now.getTime() - CLAIM_MS) } }] },
    data: { claimedAt: now, attempts: { increment: 1 } },
  });
  if (!claimed.count) return "done";
  const row = await db.outboxEmail.findUnique({ where: { id }, select: { email: true, attempts: true } });
  if (!row) return "done";
  const status = await post(row.email as unknown as Email);
  if (ok(status)) {
    await db.outboxEmail.deleteMany({ where: { id } });
    return "sent";
  }
  const giveUp = !passing(status) || row.attempts >= EMAIL_TRIES;
  await db.outboxEmail.update({ where: { id }, data: { claimedAt: null, lastStatus: status, ...(giveUp && { failedAt: now }) } });
  if (giveUp) console.error(`Email given up after ${row.attempts} tries: provider returned ${status}`);
  return giveUp ? "failed" : "retry";
}

/** Resend allows 10 calls a second per team; one consumer at a time, at most this often, stays under it. */
export const EMAIL_GAP_MS = 120;

/**
 * The hourly safety net: outboxed emails still waiting after 10 minutes (the queue dropped them, or its retries ran
 * out) are sent here, at Resend's pace. Also clears given-up emails after 14 days.
 */
export async function sweepEmails(now = new Date()) {
  const stuck = await db.outboxEmail.findMany({
    where: { failedAt: null, createdAt: { lt: new Date(now.getTime() - 10 * 60_000) } },
    orderBy: { createdAt: "asc" },
    take: 200,
    select: { id: true },
  });
  let emailsSent = 0;
  for (const [i, s] of stuck.entries()) {
    if (i) await sleep(EMAIL_GAP_MS);
    if ((await deliverEmail(s.id, now)) === "sent") emailsSent++;
  }
  const cleared = await db.outboxEmail.deleteMany({ where: { failedAt: { lt: new Date(now.getTime() - KEEP_FAILED_DAYS * 86_400_000) } } });
  return { emailsSwept: emailsSent, emailsCleared: cleared.count };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * Brand-styled email body: a heading, an intro, an optional large code (one-time codes), labelled rows, and an
 * optional button. Also returns a plain-text version.
 */
export function layout({ heading, intro, code, rows = [], button, secondary, footer }: { heading: string; intro: string; code?: string; rows?: [string, string | null | undefined][]; button?: { label: string; href: string }; secondary?: { label: string; href: string }; footer?: string }) {
  const kept = rows.filter((r): r is [string, string] => Boolean(r[1]));
  const html = `<!doctype html><html><body style="margin:0;background:#FAF7F0;font-family:Inter,Segoe UI,Arial,sans-serif;color:#14173A">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;border:1px solid #E4DDCB">
<tr><td style="padding:28px 32px 8px"><span style="font-weight:700;letter-spacing:.04em">THE PLUG</span> <span style="color:#B4913F;font-size:12px;letter-spacing:.3em">AFRICA</span></td></tr>
<tr><td style="padding:8px 32px 0"><h1 style="margin:0;font-size:22px;line-height:1.3">${esc(heading)}</h1>
<p style="margin:12px 0 0;font-size:15px;line-height:1.6;color:#4a4d63">${esc(intro)}</p></td></tr>
${code ? `<tr><td style="padding:22px 32px 0"><div style="display:inline-block;background:#FAF7F0;border:1px solid #E4DDCB;border-radius:12px;padding:14px 22px;font-family:Consolas,Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:.18em;color:#14173A;user-select:all;-webkit-user-select:all">${esc(code)}</div></td></tr>` : ""}
${kept.length ? `<tr><td style="padding:20px 32px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14.5px;line-height:1.5">${kept
    .map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#6E7180;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0;white-space:pre-line">${esc(v)}</td></tr>`)
    .join("")}</table></td></tr>` : ""}
${button || secondary ? `<tr><td style="padding:24px 32px 0">${button ? `<a href="${esc(button.href)}" style="display:inline-block;background:#14173A;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:999px;margin:0 8px 8px 0">${esc(button.label)}</a>` : ""}${secondary ? `<a href="${esc(secondary.href)}" style="display:inline-block;background:#ffffff;color:#14173A;text-decoration:none;font-weight:600;font-size:15px;padding:11px 21px;border-radius:999px;border:1px solid #CFC7B3;margin:0 8px 8px 0">${esc(secondary.label)}</a>` : ""}</td></tr>` : ""}
<tr><td style="padding:28px 32px 28px;font-size:12.5px;line-height:1.6;color:#6E7180">${esc(footer ?? "The Plug Africa connects you with verified businesses. We don't take payments for businesses or guarantee outcomes.")}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [heading, "", intro, "", ...(code ? [code, ""] : []), ...kept.map(([k, v]) => `${k}: ${v}`), ...(button ? ["", `${button.label}: ${button.href}`] : []), ...(secondary ? [`${secondary.label}: ${secondary.href}`] : []), "", footer ?? "The Plug Africa"].join("\n");
  return { html, text };
}
