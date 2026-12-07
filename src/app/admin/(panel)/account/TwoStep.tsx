"use client";

import qrcode from "qrcode-generator";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Field, Input, Spinner } from "@/components/market/Form";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Sheet, SheetTitle } from "@/components/ui/Sheet";
import { call } from "@/lib/call";
import { confirmTwoStep, renewRecoveryCodes, startTwoStep, turnOffTwoStep } from "../../account-actions";

const alertBox = "rounded-field bg-ember-soft px-4 py-3 text-[14px] font-medium text-ember";

/** The setup link as a QR code, drawn in the browser (the key never goes to another service). */
function Qr({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { size: n, path: d };
  }, [text]);
  return (
    <svg viewBox={`-2 -2 ${size + 4} ${size + 4}`} role="img" aria-label="QR code to scan with your authenticator app" shapeRendering="crispEdges" className="h-[196px] w-[196px] rounded-field border border-navy/10 bg-white">
      <path d={path} className="fill-navy" />
    </svg>
  );
}

function CodeField({ label = "6-digit code", hint }: { label?: string; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      <Input label={label} name="code" inputMode="numeric" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} maxLength={20} required className="font-mono tracking-[0.12em]" />
    </Field>
  );
}

/** Recovery codes, shown once: copy or print them before closing. */
function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-5">
      <SheetTitle className="pr-10 font-heading text-[22px] font-bold text-navy">Save your recovery codes</SheetTitle>
      <p className="-mt-2 text-[14.5px] text-navy/65">
        Each code signs you in once if you don&apos;t have your phone. Keep them somewhere safe, such as a password manager. They won&apos;t be shown again.
      </p>
      <ul className="grid grid-cols-2 gap-2 rounded-field bg-cream p-4 font-mono text-[15px] font-semibold tracking-[0.06em] text-navy">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="secondary"
          onClick={() =>
            navigator.clipboard.writeText(codes.join("\n")).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {copied ? "Copied" : "Copy codes"}
        </Button>
        <Button onClick={onDone}>I&apos;ve saved them</Button>
      </div>
    </div>
  );
}

type Setup = { key: string; uri: string };

export function TwoStep({ on, since, codesLeft }: { on: boolean; since: string | null; codesLeft: number }) {
  const router = useRouter();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [sheet, setSheet] = useState<"renew" | "off" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const close = () => {
    setSheet(null);
    setError(null);
  };
  const submit = (fn: (fd: FormData) => Promise<{ ok: true; codes?: string[] } | { ok: false; error: string }>, after?: () => void) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    start(async () => {
      const r = await call(fn(fd));
      if (!r.ok) return setError(r.error);
      after?.();
      setSheet(null);
      if (r.codes) setCodes(r.codes);
      router.refresh();
    });
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={on ? "ok" : "muted"}>{on ? "On" : "Off"}</Badge>
        <p className="text-[14px] text-navy/65">
          {on ? `On since ${since}. ${codesLeft} recovery ${codesLeft === 1 ? "code" : "codes"} left.` : "Signing in needs only your password."}
        </p>
      </div>

      {on ? (
        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setSheet("renew")}>New recovery codes</Button>
          <Button variant="ghost" onClick={() => setSheet("off")}>Turn off</Button>
        </div>
      ) : setup ? (
        <form onSubmit={submit(confirmTwoStep, () => setSetup(null))} className="mt-6 space-y-5">
          <ol className="space-y-5 text-[14.5px] text-navy/75">
            <li>
              <p className="font-semibold text-navy">1. Scan this with an authenticator app</p>
              <p className="mt-1">Google Authenticator, Microsoft Authenticator, Authy and 1Password all work.</p>
              <div className="mt-3"><Qr text={setup.uri} /></div>
              <p className="mt-3">
                Can&apos;t scan it? Type this key into the app instead:
                <span className="mt-1 block font-mono text-[14px] font-semibold tracking-[0.06em] break-all text-navy">{setup.key}</span>
              </p>
            </li>
            <li>
              <p className="mb-3 font-semibold text-navy">2. Enter the code the app shows</p>
              <div className="max-w-[240px]"><CodeField /></div>
            </li>
          </ol>
          {error && <p role="alert" className={alertBox}>{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>{pending && <Spinner />}Turn on</Button>
            <Button type="button" variant="ghost" onClick={() => { setSetup(null); setError(null); }}>Cancel</Button>
          </div>
        </form>
      ) : (
        <div className="mt-5">
          {error && <p role="alert" className={`mb-4 ${alertBox}`}>{error}</p>}
          <Button
            disabled={pending}
            onClick={() =>
              start(async () => {
                setError(null);
                const r = await call(startTwoStep());
                if (r.ok) setSetup({ key: r.key, uri: r.uri });
                else setError(r.error);
              })
            }
          >
            {pending && <Spinner />}
            Turn on two-step sign-in
          </Button>
        </div>
      )}

      <Sheet open={codes !== null} onOpenChange={(o) => !o && setCodes(null)} title="Save your recovery codes">
        {codes && <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />}
      </Sheet>

      <Sheet open={sheet === "renew"} onOpenChange={(o) => !o && close()} title="New recovery codes">
        <form onSubmit={submit(renewRecoveryCodes)} className="space-y-5">
          <SheetTitle className="pr-10 font-heading text-[22px] font-bold text-navy">New recovery codes</SheetTitle>
          <p className="-mt-2 text-[14.5px] text-navy/65">You get eight new codes and the old ones stop working. Enter a code from your authenticator app to continue.</p>
          <CodeField />
          {error && <p role="alert" className={alertBox}>{error}</p>}
          <Button type="submit" size="lg" full disabled={pending}>{pending && <Spinner />}Make new codes</Button>
        </form>
      </Sheet>

      <Sheet open={sheet === "off"} onOpenChange={(o) => !o && close()} title="Turn off two-step sign-in">
        <form onSubmit={submit(turnOffTwoStep)} className="space-y-5">
          <SheetTitle className="pr-10 font-heading text-[22px] font-bold text-navy">Turn off two-step sign-in?</SheetTitle>
          <p className="-mt-2 text-[14.5px] text-navy/65">Signing in will need only your password again. Your recovery codes stop working.</p>
          <Field label="Password"><Input label="Password" name="current" type="password" required autoComplete="current-password" /></Field>
          <CodeField label="Code" hint="from your app, or a recovery code" />
          {error && <p role="alert" className={alertBox}>{error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="secondary" onClick={close}>Keep it on</Button>
            <Button type="submit" variant="danger" disabled={pending}>{pending && <Spinner />}Turn off</Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
