"use server";

import { answerFollowUp as answer, type FollowUpAnswer } from "@/lib/follow-ups";
import { limitForm, screenForm } from "@/lib/protect";

// The customer's answer on /follow-up/<token> (issue #163). The token in the "Did you go ahead?" email is the proof.

const TOKEN = /^[a-f0-9]{32}$/;

export async function answerFollowUp(token: string, fd: FormData): Promise<FollowUpAnswer> {
  if (!TOKEN.test(String(token))) return { ok: false, code: "invalid", error: "We couldn't find this contact. Use the link in your email." };
  const s = await screenForm(fd, { turnstile: false });
  if (s === "bot") return { ok: false, code: "invalid", error: "Please try again." };
  if (s) return { ok: false, code: "invalid", error: s };
  const over = await limitForm("follow-up");
  if (over) return { ok: false, code: "invalid", error: over };
  return answer(String(token), String(fd.get("answer") ?? ""), { description: String(fd.get("description") ?? ""), value: String(fd.get("value") ?? "") });
}
