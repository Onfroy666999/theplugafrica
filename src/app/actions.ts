"use server";

import { db } from "@/lib/db";
import { notifyWaitlist } from "@/lib/notify";
import { limitForm, screenForm, visitorId } from "@/lib/protect";
import { createBusinessRequest, createConciergeRequest, createContactMessage, createReview, revealContact, type Refused, type Sender } from "@/lib/requests-server";
import { getUser } from "@/lib/users";
import { WaitlistSchema, makeRef, reviewFields } from "@/lib/validation";

// Public form handlers. Each one saves to the admin inboxes and returns a reference code.
// The rules themselves are in src/lib/requests-server.ts, shared with the API for the mobile apps (issue #215); here
// each form is first checked to come from a person (honeypot, timing, Turnstile).

export type FormResult = { ok: true; ref: string } | { ok: false; error: string };

/** Honeypot, timing and Turnstile (issue #7). "bot" gets a fake success so bots learn nothing. */
async function screen(fd: FormData, prefix: string): Promise<FormResult | null> {
  const r = await screenForm(fd);
  if (r === "bot") return { ok: true, ref: makeRef(prefix) };
  return r ? { ok: false, error: r } : null;
}

/** Counts a valid submission against the visitor's limit (issue #7). */
async function limit(kind: string): Promise<FormResult | null> {
  const r = await limitForm(kind);
  return r ? { ok: false, error: r } : null;
}

/** The visitor behind this request: their limit is counted per visitor, and their account is linked when signed in. */
async function sender(): Promise<Sender> {
  const visitorHash = await visitorId();
  return { limitId: visitorHash, visitorHash, userId: (await getUser())?.id };
}

/** The website shows only the message: the `code` in a refusal is for the API. */
function plain<T extends { ok: true }>(r: T | Refused): T | { ok: false; error: string } {
  return r.ok ? r : { ok: false, error: r.error };
}

export async function createEnquiry(slug: string): Promise<
  { ok: true; ref: string; contact: { phone?: string; whatsapp?: string; email?: string } } | { ok: false; error: string }
> {
  return plain(await revealContact(slug, await sender()));
}

export async function submitConcierge(fd: FormData): Promise<FormResult> {
  return (await screen(fd, "CNC")) ?? plain(await createConciergeRequest(Object.fromEntries(fd), await sender()));
}

/** "Send a request through The Plug" on a listing (issue #50): stored as an enquiry with the visitor's details. */
export async function sendBusinessRequest(slug: string, fd: FormData): Promise<FormResult> {
  return (await screen(fd, "PLG")) ?? plain(await createBusinessRequest(slug, Object.fromEntries(fd), await sender()));
}

export async function joinWaitlist(fd: FormData): Promise<FormResult> {
  const blocked = await screen(fd, "BIZ");
  if (blocked) return blocked;
  const parsed = WaitlistSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false, error: "Please fill in your business name, your name, a phone number and your email." };
  const d = parsed.data;
  const over = await limit("waitlist");
  if (over) return over;
  const ref = makeRef("BIZ");
  // The owner's link to get listed (#154): unguessable, used with the same email to sign in.
  const onboardToken = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  await db.waitlistEntry.create({ data: { ref, businessName: d.business, category: d.category, city: d.city, name: d.name, phone: d.phone, email: d.email, onboardToken } });
  notifyWaitlist({ ref, businessName: d.business, category: d.category, city: d.city, name: d.name, phone: d.phone, email: d.email, onboardToken });
  return { ok: true, ref };
}

/** Contact page (issue #29): a general message for The Plug team. */
export async function sendContactMessage(fd: FormData): Promise<FormResult> {
  return (await screen(fd, "MSG")) ?? plain(await createContactMessage(Object.fromEntries(fd), await sender()));
}

/** A review of a business (issue #14): needs a reference code for that business, and waits for approval. */
export async function submitReview(slug: string, fd: FormData): Promise<FormResult> {
  return (await screen(fd, "REV")) ?? plain(await createReview(slug, reviewFields(fd), await sender()));
}
