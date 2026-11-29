// Pieces shared by the account's sections (issue #136).
import Link from "next/link";
import { LinkButton } from "@/components/ui/Button";
import type { RequestRow } from "@/lib/account-data";
import { accountDate } from "@/lib/account-data";
import { payUrl } from "@/lib/fee-server";
import { feeStatusLabel } from "@/lib/fees";
import { formatGhs } from "@/lib/membership-plan";

export function StatusPill({ tone, children }: { tone: RequestRow["tone"] | "due"; children: React.ReactNode }) {
  const c = tone === "progress" ? "bg-gold/15 text-gold-ink" : tone === "ok" ? "bg-ok-soft text-ok" : tone === "due" ? "bg-ember-soft text-ember" : "bg-navy/[0.06] text-navy/70";
  return <span className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-[12.5px] font-semibold ${c}`}>{children}</span>;
}

export function RequestList({ rows }: { rows: RequestRow[] }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.ref} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <p className="font-semibold">{r.href ? <Link href={r.href} className="hover:underline">{r.title}</Link> : r.title}</p>
            {r.detail && <p className="mt-0.5 text-[14px] text-navy/65">{r.detail}</p>}
            <p className="mt-1 text-[13px] text-navy/65">
              <span className="font-mono font-semibold tracking-wide text-navy">{r.ref}</span> · {accountDate.format(r.date)}
            </p>
          </div>
          <StatusPill tone={r.tone}>{r.status}</StatusPill>
        </li>
      ))}
    </ul>
  );
}

export function NoRequests({ email }: { email: string }) {
  return (
    <div>
      <p className="text-[15px] leading-relaxed text-navy/65">
        Nothing yet. Requests you send while signed in, or with {email}, show up here with their reference and progress.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <LinkButton href="/explore" size="sm">Explore businesses</LinkButton>
        <LinkButton href="/concierge" size="sm" variant="secondary">Ask a concierge</LinkButton>
      </div>
    </div>
  );
}

type Fee = { ref: string; token: string; status: string; amountPesewas: number; paidAt: Date | null; deal: { description: string; businessName: string } };

export function FeeList({ fees }: { fees: Fee[] }) {
  return (
    <ul className="divide-y divide-line">
      {fees.map((f) => (
        <li key={f.ref} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <p className="font-semibold">{f.deal.description}</p>
            <p className="mt-0.5 text-[14px] text-navy/65">
              Concierge fee · with {f.deal.businessName} · <span className="font-mono">{f.ref}</span>
              {f.paidAt && <> · paid {accountDate.format(f.paidAt)}</>}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-semibold">{formatGhs(f.amountPesewas)}</span>
            {f.status === "due" ? <LinkButton href={payUrl(f.token)} size="sm">Pay {formatGhs(f.amountPesewas)}</LinkButton> : <StatusPill tone="ok">{feeStatusLabel(f.status)}</StatusPill>}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function SectionTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-5">
      <h1 className="font-heading text-[28px] leading-tight font-extrabold tracking-[-0.02em] md:text-[32px]">{title}</h1>
      {sub && <p className="mt-1.5 text-[15px] text-navy/65">{sub}</p>}
    </div>
  );
}
