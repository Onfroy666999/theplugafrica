"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { AccountPanel } from "@/components/account/AccountShell";
import { Field, Input, Select, Spinner, Textarea } from "@/components/market/Form";
import { Button } from "@/components/ui/Button";
import { ChipGroup } from "@/components/ui/ChipGroup";
import { call } from "@/lib/call";
import { feeAmount, parseCedis, toBasisPoints } from "@/lib/fees";
import { LEAD_STATES, type LeadState } from "@/lib/lead-states";
import { formatGhs } from "@/lib/membership-plan";
import { recordOwnDeal, sendQuote, setLeadState, withdrawQuote } from "../../actions";
import { LeadDot, LeadPill } from "../parts";

type Lead = {
  id: string;
  ref: string;
  via: "contact" | "request" | "concierge";
  name: string;
  summary: string;
  when: string | null;
  createdAt: string;
  state: LeadState;
  canRecord: boolean;
  canQuote: boolean;
  quote: { id: string; ref: string; status: string; pricePesewas: number; validUntil: string; description: string } | null;
  deal: { valuePesewas: number; customerStatus: string; businessStatus: string } | null;
};
type Mode = "record" | "quote";

const VIA = { contact: "took your number", request: "request", concierge: "through the concierge" } as const;
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Accra" });

function ago(iso: string) {
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
  if (h < 1) return "just now";
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"} ago`;
  return dateFmt.format(new Date(iso));
}

/** The leads list with filters, and the "Record a deal" panel for the chosen lead (issue #156, mockup H). */
export function LeadsBoard({ leads, percent, readOnly, initial, quoteDays }: { leads: Lead[]; percent: number; readOnly: boolean; initial?: string; quoteDays: number[] }) {
  const router = useRouter();
  const [filter, setFilter] = useState("all");
  const firstOpen = leads.find((l) => l.id === initial && l.canRecord && l.state !== "deal") ?? leads.find((l) => l.canRecord && l.state !== "deal" && l.state !== "closed");
  const [chosen, setChosen] = useState<string | null>(firstOpen?.id ?? null);
  const [mode, setMode] = useState<Mode>("record");
  const lead = leads.find((l) => l.id === chosen) ?? null;
  const open = (id: string, m: Mode) => {
    setChosen(id);
    setMode(m);
  };

  const counts = useMemo(() => Object.fromEntries(LEAD_STATES.map((s) => [s.value, leads.filter((l) => l.state === s.value).length])), [leads]);
  const shown = filter === "all" ? leads : leads.filter((l) => l.state === filter);

  if (!leads.length)
    return (
      <AccountPanel>
        <p className="text-[15px] leading-relaxed text-navy/70">
          No leads yet. When someone takes your number or sends you a request on The Plug, they show here with a reference like PLG-7KQ2-M4XD.
        </p>
      </AccountPanel>
    );

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[1.55fr_1fr]">
      <section className="min-w-0 space-y-3.5">
        <ChipGroup
          label="Show"
          value={filter}
          onChange={setFilter}
          chips={[{ value: "all", label: `All ${leads.length}` }, ...LEAD_STATES.filter((s) => counts[s.value]).map((s) => ({ value: s.value, label: `${s.label} ${counts[s.value]}` }))]}
        />
        <ul className="overflow-hidden rounded-panel border border-line bg-white">
          {shown.map((l) => {
            const selectable = l.canRecord && l.state !== "deal" && !readOnly;
            return (
              <li key={l.id} className={`flex items-start gap-3.5 border-b border-line px-5 py-4 last:border-0 ${chosen === l.id ? "bg-cream/70" : ""}`}>
                <LeadDot state={l.state} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {l.name} <span className="font-normal text-navy/65">· {VIA[l.via]}</span>
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[14px] text-navy/70">{l.summary}</p>
                  <p className="mt-1 text-[12.5px] text-navy/65">
                    <span className="font-mono font-semibold text-navy">{l.ref}</span> · {ago(l.createdAt)}
                    {l.when && ` · wants ${l.when}`}
                    {l.deal && ` · ${formatGhs(l.deal.valuePesewas)} agreed${l.deal.businessStatus === "awaiting" ? ", the customer told us: confirm it in Deals & sales" : l.deal.customerStatus === "confirmed" ? ", confirmed by the customer" : ""}`}
                  </p>
                  {l.quote && !l.deal && <QuoteLine quote={l.quote} readOnly={readOnly} onDone={() => router.refresh()} />}
                  {!readOnly && l.canRecord && l.state !== "deal" && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {selectable && !(chosen === l.id && mode === "record") && (
                        <button type="button" onClick={() => open(l.id, "record")} className="press h-9 rounded-full bg-navy px-3.5 text-[13px] font-semibold text-white hover:bg-navy-hover">
                          Record a deal
                        </button>
                      )}
                      {selectable && l.canQuote && !(chosen === l.id && mode === "quote") && (
                        <button type="button" onClick={() => open(l.id, "quote")} className="press h-9 rounded-full border border-navy/20 px-3.5 text-[13px] font-semibold text-navy hover:border-navy/40">
                          {l.quote?.status === "sent" ? "Send a new quote" : "Send a quote"}
                        </button>
                      )}
                      <StateButton id={l.id} state={l.state} onDone={() => router.refresh()} />
                    </div>
                  )}
                  {l.via === "concierge" && l.state !== "deal" && <p className="mt-1.5 text-[12.5px] text-navy/65">Our concierge records this deal with you.</p>}
                </div>
                <LeadPill state={l.state} />
              </li>
            );
          })}
        </ul>
      </section>

      {!readOnly &&
        (lead ? (
          mode === "quote" && lead.canQuote ? (
            <SendQuote key={`q-${lead.id}`} lead={lead} days={quoteDays} percent={percent} onDone={() => { setChosen(null); router.refresh(); }} />
          ) : (
            <RecordDeal key={lead.id} lead={lead} percent={percent} onDone={() => { setChosen(null); router.refresh(); }} />
          )
        ) : (
          <AccountPanel title="Quotes and deals">
            <p className="text-[14.5px] leading-relaxed text-navy/70">
              Send a quote on a lead: when the customer accepts it on The Plug, the deal is recorded for you. Or choose &ldquo;Record a deal&rdquo; when you&apos;ve agreed a price another way.
            </p>
          </AccountPanel>
        ))}
    </div>
  );
}

function StateButton({ id, state, onDone }: { id: string; state: LeadState; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const next = state === "new" ? { to: "replied", label: "Mark replied" } : state === "replied" ? { to: "closed", label: "No deal" } : { to: "new", label: "Reopen" };
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const r = await call(setLeadState(id, next.to));
        setBusy(false);
        if (r.ok) onDone();
      }}
      className="press inline-flex h-9 items-center gap-1.5 rounded-full border border-navy/20 px-3.5 text-[13px] font-semibold text-navy hover:border-navy/40 disabled:opacity-60"
    >
      {busy && <Spinner />}
      {next.label}
    </button>
  );
}

function RecordDeal({ lead, percent, onDone }: { lead: Lead; percent: number; onDone: () => void }) {
  const form = useRef<HTMLFormElement>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const pesewas = parseCedis(value);
  const first = lead.name.split(" ")[0];

  return (
    <AccountPanel title="Record a deal">
      <p className="-mt-1 mb-4 text-[14px] text-navy/65">
        With {lead.name} · <span className="font-mono">{lead.ref}</span>
      </p>
      <form
        ref={form}
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          fd.set("enquiryId", lead.id);
          setBusy(true);
          setMsg(null);
          const r = await call(recordOwnDeal(fd));
          setBusy(false);
          if (!r.ok) {
            setMsg({ ok: false, text: r.error });
            const field = "field" in r ? r.field : undefined;
            if (field) form.current?.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();
            return;
          }
          setMsg({ ok: true, text: `Recorded. ${r.thanked ? `${first} has been sent the summary to confirm.` : ""} We've emailed you the link to pay The Plug's fee of ${r.fee}.` });
          setTimeout(onDone, 2500);
        }}
      >
        <Field label="What the deal is for">
          <Input label="What the deal is for" name="description" required minLength={3} maxLength={200} placeholder="e.g. 2-bed, 12 months from 1 January" />
        </Field>
        <Field label="Agreed price (GHS)">
          <Input label="Agreed price (GHS)" name="value" inputMode="decimal" required maxLength={30} value={value} onChange={(e) => setValue(e.target.value)} placeholder="12,000" />
        </Field>
        <dl className="space-y-1.5 rounded-card bg-cream px-4 py-3.5 text-[14px]">
          <div className="flex justify-between gap-3">
            <dt className="text-navy/65">The Plug&apos;s fee ({percent}%)</dt>
            <dd className="font-semibold tabular-nums">{pesewas ? formatGhs(feeAmount(pesewas, toBasisPoints(percent))) : "—"}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-navy/65">The customer pays The Plug</dt>
            <dd className="font-semibold">Nothing</dd>
          </div>
        </dl>
        <p className="text-[13.5px] leading-relaxed text-navy/65">
          {first} gets a summary to confirm the price. You get a link to pay The Plug&apos;s fee by card or mobile money.
        </p>
        {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-field px-4 py-3 text-[14px] font-medium ${msg.ok ? "bg-ok-soft text-ok" : "bg-ember-soft text-ember"}`}>{msg.text}</p>}
        <Button type="submit" className="w-full" disabled={busy || msg?.ok}>
          {busy && <Spinner />}
          Record deal
        </Button>
      </form>
    </AccountPanel>
  );
}

const QUOTE_STATUS: Record<string, string> = { sent: "waiting for the customer", accepted: "accepted", declined: "declined", expired: "expired", withdrawn: "withdrawn" };

function QuoteLine({ quote, readOnly, onDone }: { quote: NonNullable<Lead["quote"]>; readOnly: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[12.5px] text-navy/70">
      <span>
        Quote <span className="font-mono">{quote.ref}</span>: {formatGhs(quote.pricePesewas)}, {QUOTE_STATUS[quote.status] ?? quote.status}
        {quote.status === "sent" && ` until ${dateFmt.format(new Date(quote.validUntil))}`}
      </span>
      {quote.status === "sent" && !readOnly && (
        <button
          type="button"
          disabled={busy}
          className="font-semibold text-navy underline-offset-4 hover:underline disabled:opacity-60"
          onClick={async () => {
            setBusy(true);
            const r = await call(withdrawQuote(quote.id));
            setBusy(false);
            if (r.ok) onDone();
          }}
        >
          Withdraw
        </button>
      )}
    </p>
  );
}

function SendQuote({ lead, days, percent, onDone }: { lead: Lead; days: number[]; percent: number; onDone: () => void }) {
  const form = useRef<HTMLFormElement>(null);
  const [valid, setValid] = useState(String(days[1] ?? days[0]));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const first = lead.name.split(" ")[0];

  return (
    <AccountPanel title="Send a quote">
      <p className="-mt-1 mb-4 text-[14px] text-navy/65">
        To {lead.name} · <span className="font-mono">{lead.ref}</span>
      </p>
      <form
        ref={form}
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          fd.set("enquiryId", lead.id);
          fd.set("days", valid);
          setBusy(true);
          setMsg(null);
          const r = await call(sendQuote(fd));
          setBusy(false);
          if (!r.ok) {
            setMsg({ ok: false, text: r.error });
            const field = "field" in r ? r.field : undefined;
            if (field) form.current?.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();
            return;
          }
          setMsg({ ok: true, text: `Sent. We've emailed ${first} the quote. When they accept it, the deal is recorded and we'll email you.` });
          setTimeout(onDone, 2500);
        }}
      >
        <Field label="What the quote is for">
          <Input label="What the quote is for" name="description" required minLength={3} maxLength={200} placeholder="e.g. Deep clean of a 3-bed house" />
        </Field>
        <Field label="Details" hint="optional">
          <Textarea label="Details" name="details" rows={3} maxLength={2000} placeholder="What's included, timing, anything the customer should know" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Price (GHS)">
            <Input label="Price (GHS)" name="value" inputMode="decimal" required maxLength={30} placeholder="1,200" />
          </Field>
          <Field label="Valid for">
            <Select label="Valid for" value={valid} onChange={(v) => setValid(String(v))} options={days.map((d) => ({ value: String(d), label: `${d} days` }))} />
          </Field>
        </div>
        <p className="text-[13.5px] leading-relaxed text-navy/65">
          {first} gets an email to accept or decline it, and pays The Plug nothing. If they accept, the deal is recorded and The Plug&apos;s {percent}% fee is due from you, as for any deal.
        </p>
        {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-field px-4 py-3 text-[14px] font-medium ${msg.ok ? "bg-ok-soft text-ok" : "bg-ember-soft text-ember"}`}>{msg.text}</p>}
        <Button type="submit" className="w-full" disabled={busy || msg?.ok}>
          {busy && <Spinner />}
          Send the quote
        </Button>
      </form>
    </AccountPanel>
  );
}
