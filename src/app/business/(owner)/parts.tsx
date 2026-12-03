import { formatGhs } from "@/lib/membership-plan";
import { leadStateLabel, type LeadState } from "@/lib/lead-states";

// Pieces shared by the business dashboard pages (issue #156, mockup G).

export const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Accra" });
export const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Accra" });

export function PageTitle({ title, sub, action }: { title: string; sub?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-heading text-[28px] font-extrabold tracking-[-0.02em] md:text-[30px]">{title}</h1>
        {sub && <p className="mt-1.5 text-[15px] text-navy/65">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatTile({ label, value, note, tone }: { label: string; value: React.ReactNode; note?: string; tone?: "ok" }) {
  return (
    <div className="rounded-card border border-line bg-white p-4">
      <p className="text-[12.5px] text-navy/65">{label}</p>
      <p className="mt-1.5 font-heading text-[24px] leading-tight font-extrabold tabular-nums">{value}</p>
      {note && <p className={`mt-1 text-[12.5px] ${tone === "ok" ? "text-ok" : "text-navy/65"}`}>{note}</p>}
    </div>
  );
}

const PILL: Record<LeadState, string> = {
  new: "bg-navy text-white",
  replied: "bg-warn-soft text-warn",
  quoted: "bg-info-soft text-info",
  deal: "bg-ok-soft text-ok",
  closed: "bg-navy/[0.06] text-navy/65",
};
const DOT: Record<LeadState, string> = { new: "bg-navy", replied: "bg-gold", quoted: "bg-info", deal: "bg-ok", closed: "bg-line" };

export const LeadDot = ({ state }: { state: LeadState }) => <span aria-hidden="true" className={`mt-2 h-2 w-2 shrink-0 rounded-full ${DOT[state]}`} />;
export const LeadPill = ({ state }: { state: LeadState }) => (
  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${PILL[state]}`}>{leadStateLabel(state)}</span>
);

const CUSTOMER: Record<string, { label: string; cls: string }> = {
  awaiting: { label: "Waiting for the customer", cls: "bg-navy/[0.06] text-navy/70" },
  confirmed: { label: "Confirmed by the customer", cls: "bg-ok-soft text-ok" },
  disputed: { label: "The customer reported an issue", cls: "bg-ember-soft text-ember" },
};
export const CustomerPill = ({ status }: { status: string }) => {
  const c = CUSTOMER[status] ?? CUSTOMER.awaiting;
  return <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${c.cls}`}>{c.label}</span>;
};

export const Stars = ({ n }: { n: number }) => (
  <span className="text-gold" role="img" aria-label={`${n} out of 5 stars`}>
    {"★".repeat(n)}
    <span className="text-line">{"★".repeat(5 - n)}</span>
  </span>
);

const short = (pesewas: number) => {
  const ghs = pesewas / 100;
  if (ghs >= 1000) return `${(ghs / 1000).toLocaleString("en-GB", { maximumFractionDigits: 1 })}k`;
  return ghs.toLocaleString("en-GB", { maximumFractionDigits: 0 });
};

/**
 * Sales recorded through The Plug, by month: one series, so one colour (navy for this month, a quieter tone for
 * earlier months), a value on this month and on hover or focus, and the same figures as a table for screen readers.
 */
export function SalesChart({ months }: { months: { label: string; long: string; pesewas: number }[] }) {
  const max = Math.max(...months.map((m) => m.pesewas), 1);
  const empty = months.every((m) => m.pesewas === 0);
  return (
    <figure>
      <div aria-hidden="true" className="flex h-[180px] items-end gap-3 border-b border-line px-1 md:gap-4">
        {months.map((m, i) => {
          const last = i === months.length - 1;
          return (
            <div key={m.long} className="group relative flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <span className={`text-[11.5px] tabular-nums ${last ? "font-semibold text-navy" : "text-navy/65 opacity-0 transition-opacity group-hover:opacity-100"}`}>{short(m.pesewas)}</span>
              <span
                className={`w-full max-w-14 rounded-t ${last ? "bg-navy" : "bg-navy/25 group-hover:bg-navy/40"}`}
                style={{ height: m.pesewas ? `${Math.max(4, (m.pesewas / max) * 140)}px` : "2px" }}
                title={`${m.long}: ${formatGhs(m.pesewas)}`}
              />
            </div>
          );
        })}
      </div>
      <div aria-hidden="true" className="flex gap-3 px-1 pt-2 text-[12px] text-navy/65 md:gap-4">
        {months.map((m, i) => (
          <span key={m.long} className={`flex-1 text-center ${i === months.length - 1 ? "font-semibold text-navy" : ""}`}>{m.label}</span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Sales from The Plug by month</caption>
        <thead><tr><th scope="col">Month</th><th scope="col">Sales</th></tr></thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.long}><th scope="row">{m.long}</th><td>{formatGhs(m.pesewas)}</td></tr>
          ))}
        </tbody>
      </table>
      {empty && <figcaption className="mt-3 text-[13.5px] text-navy/65">Deals you record show here, month by month.</figcaption>}
    </figure>
  );
}
