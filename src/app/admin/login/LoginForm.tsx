"use client";

import { useActionState, useRef } from "react";
import { Field, Input, Spinner } from "@/components/market/Form";
import { Button } from "@/components/ui/Button";
import { NETWORK_ERROR } from "@/lib/call";
import { login } from "../actions";

type State = { ok?: boolean; error?: string; email?: string; step?: "code" } | undefined;

export function LoginForm() {
  // Two-step sign-in (issue #201): the second form sends the email and password again with the code. They're kept
  // here in memory only, never in the page or a cookie.
  const typed = useRef({ email: "", password: "" });
  // A failed request shows a message instead of breaking the page (issue #65); success opens the admin.
  const [state, action, pending] = useActionState<State, FormData>(async (prev, fd) => {
    if (prev?.step === "code") {
      fd.set("email", typed.current.email);
      fd.set("password", typed.current.password);
    } else typed.current = { email: String(fd.get("email") ?? ""), password: String(fd.get("password") ?? "") };
    try {
      const r = await login(prev, fd);
      if (r.ok) window.location.assign("/admin");
      return r;
    } catch {
      return { error: NETWORK_ERROR, email: String(fd.get("email") ?? ""), step: prev?.step };
    }
  }, undefined);
  const busy = pending || state?.ok;
  const error = state?.error && (
    <p role="alert" className="rounded-field bg-ember-soft px-4 py-3 text-[14px] font-medium text-ember">
      {state.error}
    </p>
  );

  if (state?.step === "code")
    return (
      <form action={action} className="space-y-5">
        <p className="text-[14.5px] text-navy/70">
          Enter the 6-digit code from your authenticator app for <span className="font-semibold text-navy">{state.email}</span>.
        </p>
        <Field label="Code" hint="or a recovery code">
          <Input key={`code-${state.error ?? ""}`} label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} maxLength={20} required autoFocus className="font-mono tracking-[0.12em]" />
        </Field>
        {error}
        <Button type="submit" size="lg" full disabled={busy}>
          {busy && <Spinner />}
          {busy ? "Signing in" : "Sign in"}
        </Button>
        <p className="text-center text-[13.5px] text-navy/65">
          Lost your phone and your recovery codes? Ask an owner to turn two-step sign-in off for you.{" "}
          <a href="/admin/login" className="font-semibold text-navy underline underline-offset-2">Start again</a>
        </p>
      </form>
    );

  return (
    <form action={action} className="space-y-5">
      <Field label="Email">
        {/* key remounts the field so it keeps the typed email after a failed attempt (React resets forms on submit) */}
        <Input key={state?.email ?? ""} label="Email" name="email" type="email" autoComplete="username" required autoFocus={!state?.email} defaultValue={state?.email} />
      </Field>
      <Field label="Password">
        <Input key={state ? `pw-${state.error}` : "pw"} label="Password" name="password" type="password" autoComplete="current-password" required autoFocus={!!state?.email} />
      </Field>
      {error}
      <Button type="submit" size="lg" full disabled={busy}>
        {busy && <Spinner />}
        {busy ? "Signing in" : "Sign in"}
      </Button>
    </form>
  );
}
