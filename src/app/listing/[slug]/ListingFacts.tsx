import { factsFor, parseDetails } from "@/lib/category-details";
import { openNow, parseHours, paymentLabels, summariseHours } from "@/lib/hours";
import type { Listing } from "@/lib/listings";

/** Key facts from the category's questions (issue #175): a quiet strip under the photos, Airbnb-style. */
export function KeyFacts({ l }: { l: Listing }) {
  const facts = factsFor(l.cat, parseDetails(l.details)).slice(0, 8);
  if (!facts.length) return null;
  return (
    <section aria-label="Key facts">
      <dl className="grid grid-cols-2 overflow-hidden rounded-card border border-navy/10 sm:grid-cols-4">
        {facts.map(([k, v]) => (
          <div key={k} className="border-navy/10 px-4 py-3.5 [&:not(:nth-child(2n))]:border-r sm:[&:not(:nth-child(4n))]:border-r [&:nth-child(n+3)]:border-t sm:[&:nth-child(n+3)]:border-t-0 sm:[&:nth-child(n+5)]:border-t">
            <dt className="text-[12.5px] text-navy/55">{k}</dt>
            <dd className="mt-0.5 font-semibold text-navy">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Opening hours with "Open now", payment methods, areas served, year started (issue #175). */
export function PracticalInfo({ l }: { l: Listing }) {
  const hours = parseHours(l.hours);
  const rows = summariseHours(hours);
  const now = openNow(hours);
  const pays = paymentLabels(l.payments ?? "");
  const good: [string, string][] = [
    ...(pays.length ? ([["Payment", pays.join(", ")]] as [string, string][]) : []),
    ...(l.areasServed ? ([["Areas", l.areasServed]] as [string, string][]) : []),
    ...(l.sinceYear ? ([["In business since", String(l.sinceYear)]] as [string, string][]) : []),
    ...(l.languages.length ? ([["Languages", l.languages.join(", ")]] as [string, string][]) : []),
  ];
  if (!rows.length && !good.length) return null;
  return (
    <section className="mt-12 grid gap-10 border-t border-navy/10 pt-10 sm:grid-cols-2">
      {rows.length > 0 && (
        <div>
          <h2 className="font-heading text-[22px] font-bold text-navy">Opening hours</h2>
          {now && <p className={`mt-2 text-[14px] font-semibold ${now.open ? "text-ok" : "text-navy/60"}`}>{now.text}</p>}
          <dl className="mt-4 grid grid-cols-[max-content_max-content] gap-x-8 gap-y-2 text-[15px]">
            {rows.map(([d, t]) => (
              <div key={d} className="contents">
                <dt className="text-navy/65">{d}</dt>
                <dd className="text-navy">{t}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {good.length > 0 && (
        <div className={rows.length > 0 ? "border-t border-navy/10 pt-10 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-10" : ""}>
          <h2 className="font-heading text-[22px] font-bold text-navy">Good to know</h2>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[15px]">
            {good.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-navy/65">{k}</dt>
                <dd className="text-navy">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}
