"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { requestSignInCode, verifySignInCode } from "@/app/account/actions";
import { Field, Input, Spinner } from "@/components/market/Form";
import { FormGuard } from "@/components/market/FormGuard";
import { Button } from "@/components/ui/Button";
import { CODE_LENGTH, CODE_MINUTES } from "@/lib/signin-code";
import { DUR, EASE } from "@/lib/motion";
import { resetSaved } from "@/components/market/saved";

const FAILED = "Something went wrong. Please check your connection and try again.";
/** Seconds before "Send a new code" works, so a slow email isn't answered with a second one. */
const RESEND_AFTER = 30;

/**
 * Two steps: the email, then the code that was sent to it (issue #82). `google`: the "Continue with Google" link, shown
 * above the email when Google sign-in is set up (issue #136).
 */
export function SignInForm({ next, google, failed }: { next: string; google?: string | null; failed?: string | null }) {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(failed ?? null);
  const [notice, setNotice] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  // The first step's form data (with its start time), reused when asking for a new code.
  const first = useRef<FormData | null>(null);
  const [code, setCode] = useState("");
  const [canPaste, setCanPaste] = useState(false);
  useEffect(() => setCanPaste(typeof navigator !== "undefined" && typeof navigator.clipboard?.readText === "function"), []);

  /**
   * Fills in the code from typed or pasted text, and signs in straight away once it has all 6 digits. A pasted line such
   * as "Your verification code is 073926" gives just the code. Returns whether a full code was found.
   */
  function takeCode(input: string, form: HTMLFormElement | null) {
    const whole = input.match(new RegExp(`\\b\\d{${CODE_LENGTH}}\\b`))?.[0];
    const digits = whole ?? input.replace(/\D/g, "").slice(0, CODE_LENGTH);
    setCode(digits);
    setError(null);
    if (digits.length === CODE_LENGTH && !busy) {
      // After React has put the digits in the field.
      setTimeout(() => form?.requestSubmit(), 0);
      return true;
    }
    return false;
  }

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function sendCode(fd: FormData) {
    setBusy(true);
    setError(null);
    const r = await requestSignInCode(fd).catch(() => ({ ok: false as const, error: FAILED }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    first.current = fd;
    setEmail(r.email || String(fd.get("email")));
    setWait(RESEND_AFTER);
    return true;
  }

  return (
    <div>
      <AnimatePresence mode="wait" initial={false}>
        {!email ? (
          <motion.form
            key="email"
            exit={{ opacity: 0, transition: { duration: DUR.fast } }}
            onSubmit={async (e) => {
              e.preventDefault();
              await sendCode(new FormData(e.currentTarget));
            }}
            className="space-y-5"
          >
            <div>
              <h1 className="font-heading text-[30px] leading-[1.1] font-extrabold tracking-[-0.02em] text-navy md:text-[34px]">Sign in to The Plug</h1>
              <p className="mt-2 text-[15px] leading-relaxed text-navy/65">New here? The same steps create your account. There&apos;s no password.</p>
            </div>
            {google && (
              <>
                <a
                  href={google}
                  className="press flex h-12 w-full items-center justify-center gap-3 rounded-full border border-navy/20 bg-white text-[15px] font-semibold text-navy hover:border-navy/40"
                >
                  <GoogleMark /> Continue with Google
                </a>
                <p className="flex items-center gap-3 text-[13px] text-navy/65" aria-hidden="true">
                  <span className="h-px flex-1 bg-line" />
                  or with a code by email
                  <span className="h-px flex-1 bg-line" />
                </p>
              </>
            )}
            <Field label="Email">
              <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                <Input label="Email" name="email" type="email" autoComplete="email" required autoFocus={!google} maxLength={160} className="min-w-0 flex-1" />
                <Button type="submit" disabled={busy} className="w-full shrink-0 sm:w-auto">
                  {busy && <Spinner />}
                  {busy ? "Sending" : "Send code"}
                </Button>
              </div>
            </Field>
            <FormGuard />
            {error && <p role="alert" className="rounded-field bg-ember-soft px-4 py-3 text-[14px] font-medium text-ember">{error}</p>}
            <p className="text-[13px] leading-relaxed text-navy/65">
              We email you a {CODE_LENGTH}-digit code. We use your email to sign you in and to reply to your requests, nothing else.
            </p>
          </motion.form>
        ) : (
          <motion.form
            key="code"
            initial={{ opacity: 0, transform: "translateY(8px)" }}
            animate={{ opacity: 1, transform: "translateY(0px)" }}
            transition={{ duration: DUR.base, ease: EASE.out }}
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              setNotice(null);
              const fd = new FormData(e.currentTarget);
              fd.set("email", email);
              fd.set("next", next);
              const r = await verifySignInCode(fd).catch(() => ({ ok: false as const, error: FAILED }));
              if (!r.ok) {
                setBusy(false);
                return setError(r.error);
              }
              resetSaved();
              router.replace(r.next);
              router.refresh();
            }}
            className="space-y-5"
          >
            <div>
              <h1 className="font-heading text-[26px] leading-tight font-extrabold tracking-[-0.02em] text-navy md:text-[30px]">Check your email</h1>
              <p className="mt-2 text-[15px] leading-relaxed text-navy/65">
                We sent a code to <strong className="font-semibold text-navy">{email}</strong>. It works for {CODE_MINUTES} minutes. Check Spam if it isn&apos;t there.
              </p>
            </div>
            <Field label="Code">
              <div className="flex gap-2">
                <Input
                  label="Code"
                  name="code"
                  required
                  autoFocus
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  // No maxLength: the browser would cut a pasted sentence before the code could be picked out of it.
                  value={code}
                  onChange={(e) => takeCode(e.target.value, e.currentTarget.form)}
                  onPaste={(e) => {
                    // Paste the whole email line if you like: the 6-digit code is picked out of it.
                    e.preventDefault();
                    takeCode(e.clipboardData.getData("text"), e.currentTarget.form);
                  }}
                  className="flex-1 text-center font-mono text-[22px] tracking-[0.35em]"
                />
                {canPaste && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={async (e) => {
                      const form = e.currentTarget.form;
                      const text = await navigator.clipboard.readText().catch(() => "");
                      if (!takeCode(text, form)) setNotice("No 6-digit code found on the clipboard. Copy the code from the email, then try again.");
                    }}
                  >
                    Paste
                  </Button>
                )}
              </div>
            </Field>
            {error && <p role="alert" className="rounded-field bg-ember-soft px-4 py-3 text-[14px] font-medium text-ember">{error}</p>}
            {notice && <p role="status" className="rounded-field bg-cream px-4 py-3 text-[14px] font-medium text-navy">{notice}</p>}
            <Button type="submit" size="lg" full disabled={busy}>
              {busy && <Spinner />}
              {busy ? "Signing in" : "Sign in"}
            </Button>
            <div className="flex flex-wrap items-center justify-between gap-3 text-[14px]">
              <button
                type="button"
                onClick={() => {
                  setCode("");
                  setEmail(null);
                  setError(null);
                  setNotice(null);
                }}
                className="press font-medium text-navy underline-offset-4 hover:underline"
              >
                Use a different email
              </button>
              <button
                type="button"
                disabled={wait > 0 || busy}
                onClick={async () => {
                  if (!first.current) return;
                  setNotice(null);
                  const again = new FormData();
                  first.current.forEach((v, k) => again.set(k, v));
                  again.set("resend", "1"); // the first step's Turnstile token is spent
                  if (await sendCode(again)) setNotice("We've sent a new code. Only the newest one works.");
                }}
                className="press font-medium text-navy underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-navy/65 disabled:no-underline"
              >
                {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Google's "G" mark, as Google's sign-in branding guidelines ask for on a "Continue with Google" button. */
function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
      <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}
