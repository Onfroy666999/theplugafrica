"use server";

import { limitForm, screenForm } from "@/lib/protect";
import { acceptQuote, declineQuote, type QuoteAnswer } from "@/lib/quotes";

// The customer's answer on /quote/<token> (issue #162): the token in their email is the proof, so no account is
// needed. Screened for bots and counted against the visitor's limits like other forms.

const TOKEN = /^[a-f0-9]{32}$/;

async function guard(fd: FormData): Promise<QuoteAnswer | null> {
  const s = await screenForm(fd, { turnstile: false });
  if (s === "bot") return { ok: false, error: "Please try again." };
  if (s) return { ok: false, error: s };
  const over = await limitForm("quote");
  return over ? { ok: false, error: over } : null;
}

export async function answerQuote(token: string, answer: string, fd: FormData): Promise<QuoteAnswer> {
  if (!TOKEN.test(String(token))) return { ok: false, error: "We couldn't find this quote. Use the link in your email." };
  const blocked = await guard(fd);
  if (blocked) return blocked;
  if (answer === "accept") return acceptQuote(String(token));
  if (answer === "decline") return declineQuote(String(token), String(fd.get("reason") ?? ""));
  return { ok: false, error: "Choose accept or decline." };
}
