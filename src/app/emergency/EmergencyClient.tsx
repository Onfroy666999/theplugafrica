"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { Shield } from "@/components/market/Icons";
import { Button } from "@/components/ui/Button";
import { ChipGroup } from "@/components/ui/ChipGroup";
import { Sheet } from "@/components/ui/Sheet";
import { availabilityOf } from "@/lib/availability";
import { EMERGENCY_CATEGORIES, EMERGENCY_CITIES, telHref } from "@/lib/emergency";
import type { CatKey } from "@/lib/directory";
import { DUR, EASE, swap } from "@/lib/motion";
import { RequestForm } from "../listing/[slug]/ContactPanel";

export type PublicContact = {
  id: string;
  city: string; // "" = the whole country
  service: string;
  name: string;
  phone: string;
  altPhone: string | null;
  address: string | null;
  notes: string | null;
  source: string | null;
  sourceUrl: string | null;
  verifiedOn: string;
};

/** A private provider (a business in the Emergency category, #150): called or sent a request directly. */
export type Provider = {
  slug: string;
  name: string;
  kind: string;
  city: string;
  area: string;
  services: { slug: string; name: string }[];
  phone: string | null;
  verified: boolean;
  availability: string;
};

/**
 * Emergency help by category (issues #11, #150). Pick a category and a city; each service shows the government numbers
 * we verified (nationwide ones in every city) and private providers you can call or send a request to directly.
 */
export function EmergencyClient({ contacts, providers }: { contacts: PublicContact[]; providers: Provider[] }) {
  const [category, setCategory] = useState<string>(EMERGENCY_CATEGORIES[0].key);
  const [city, setCity] = useState<string>("Accra");
  const [asking, setAsking] = useState<Provider | null>(null);
  const [session, setSession] = useState(0);
  const cat = EMERGENCY_CATEGORIES.find((c) => c.key === category) ?? EMERGENCY_CATEGORIES[0];
  const here = contacts.filter((c) => c.city === "" || c.city === city);
  const local = providers.filter((p) => p.city.toLowerCase() === city.toLowerCase());
  const others = contacts.filter((c) => c.service === "other" && (c.city === "" || c.city === city));

  return (
    <div>
      <ChipGroup label="Kind of emergency" chips={EMERGENCY_CATEGORIES.map((c) => ({ value: c.key, label: c.label }))} value={category} onChange={setCategory} />
      <div className="mt-3">
        <ChipGroup label="City" chips={EMERGENCY_CITIES.map((c) => ({ value: c, label: c }))} value={city} onChange={setCity} />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={`${category}-${city}`} {...swap} transition={{ duration: DUR.base, ease: EASE.out }} className="mt-8">
          <h2 className="font-heading text-[24px] font-bold text-navy md:text-[28px]">{cat.label}</h2>
          <p className="mt-1 text-[15px] text-navy/65">{cat.line}</p>

          <ul className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {cat.services.map((s) => {
              const numbers = here.filter((c) => c.service === s.value);
              const firms = local.filter((p) => p.services.some((x) => x.slug === s.value));
              return (
                <li key={s.value} className="flex flex-col rounded-card border border-navy/10 bg-white p-5">
                  <p className="font-heading text-[17px] font-bold text-navy">{s.label}</p>
                  <p className="mt-1 text-[14px] text-navy/65">{s.hint} · {city}</p>

                  {numbers.length === 0 && firms.length === 0 && (
                    <p className="mt-4 inline-flex items-center gap-2 self-start rounded-full bg-warn-soft px-3 py-1.5 text-[12.5px] font-semibold text-warn">
                      <span className="h-1.5 w-1.5 rounded-full bg-warn-dot" /> Being verified. In a life-threatening emergency, call 112.
                    </p>
                  )}

                  {numbers.length > 0 && (
                    <ul className="mt-4 space-y-4">
                      {numbers.map((c) => (
                        <NumberRow key={c.id} c={c} />
                      ))}
                    </ul>
                  )}

                  {firms.length > 0 && (
                    <div className={numbers.length ? "mt-5 border-t border-line pt-4" : "mt-4"}>
                      <p className="text-[12px] font-semibold tracking-[0.08em] text-navy/60 uppercase">Private providers</p>
                      <ul className="mt-3 space-y-4">
                        {firms.map((p) => (
                          <li key={p.slug}>
                            <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-navy">
                              <Link href={`/listing/${p.slug}`} className="hover:underline">{p.name}</Link>
                              {p.verified && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2 py-0.5 text-[11px] font-semibold text-ok">
                                  <Shield className="h-3 w-3" /> Verified
                                </span>
                              )}
                            </p>
                            <p className="mt-0.5 text-[13px] text-navy/65">
                              {p.kind} · {p.area} · {availabilityOf(p.availability).short}
                            </p>
                            <p className="mt-2 flex flex-wrap gap-2">
                              {p.phone && (
                                <a href={telHref(p.phone)} className="press inline-flex h-11 items-center rounded-full bg-ember px-5 text-[15px] font-bold text-white tabular-nums hover:bg-ember/90">
                                  Call {p.phone}
                                </a>
                              )}
                              <Button
                                variant="secondary"
                                onClick={() => {
                                  setSession((n) => n + 1);
                                  setAsking(p);
                                }}
                              >
                                Request
                              </Button>
                            </p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {others.length > 0 && (
            <div className="mt-6 rounded-card border border-navy/10 bg-white p-5">
              <p className="font-heading text-[17px] font-bold text-navy">Other emergency help</p>
              <ul className="mt-4 grid gap-4 md:grid-cols-2">
                {others.map((c) => (
                  <NumberRow key={c.id} c={c} />
                ))}
              </ul>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      <Sheet open={asking !== null} onOpenChange={(o) => !o && setAsking(null)} title={asking ? `Send a request to ${asking.name}` : "Send a request"}>
        {asking && <RequestForm key={session} l={{ slug: asking.slug, name: asking.name, cat: "emergency" as CatKey, city: asking.city, kind: asking.kind, services: asking.services }} />}
      </Sheet>
    </div>
  );
}

function NumberRow({ c }: { c: PublicContact }) {
  return (
    <li>
      <p className="text-[14px] font-semibold text-navy">
        {c.name}
        {c.city === "" && <span className="ml-2 rounded-full bg-navy/[0.06] px-2 py-0.5 text-[11px] font-semibold text-navy/60">Nationwide</span>}
      </p>
      <p className="mt-1 flex flex-wrap gap-2">
        <a href={telHref(c.phone)} className="press inline-flex h-11 items-center rounded-full bg-ember px-5 text-[16px] font-bold text-white tabular-nums hover:bg-ember/90">
          Call {c.phone}
        </a>
        {c.altPhone && (
          <a href={telHref(c.altPhone)} className="press inline-flex h-11 items-center rounded-full border border-navy/15 px-4 text-[15px] font-semibold text-navy tabular-nums hover:border-navy/35">
            {c.altPhone}
          </a>
        )}
      </p>
      {(c.address || c.notes) && <p className="mt-2 text-[13.5px] text-navy/65">{[c.address, c.notes].filter(Boolean).join(" · ")}</p>}
      <p className="mt-1.5 text-[12px] text-navy/65">
        Verified {c.verifiedOn}
        {c.source && (
          <>
            {" · "}
            {c.sourceUrl ? (
              <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-navy">{c.source}</a>
            ) : (
              c.source
            )}
          </>
        )}
      </p>
    </li>
  );
}
