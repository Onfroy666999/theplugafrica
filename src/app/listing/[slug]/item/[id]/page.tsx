import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Breadcrumbs } from "@/components/market/Breadcrumbs";
import { Shield, Star } from "@/components/market/Icons";
import { ItemCard } from "@/components/market/ItemCard";
import { StatusBadge } from "@/components/market/ListingCard";
import { Footer, Header } from "@/components/market/Sections";
import { CATS } from "@/lib/directory";
import { currentSlugFor, getPublicListing } from "@/lib/data";
import { ghs } from "@/lib/prices";
import { arrivalLabel, itemBadges, itemFacts, itemKind } from "@/lib/sale-items";
import { getPublicItem, getPublicItems } from "@/lib/sale-items-server";
import { abs, jsonLd, pageMeta } from "@/lib/site";
import { ContactPanel } from "../../ContactPanel";
import { ItemGallery } from "./ItemGallery";

// One item for sale (issue #183, canvas board N): photos, price, key facts, the seller's words, the seller, more from
// them, and how to buy safely. Requests and contact start from this item.

type Props = { params: Promise<{ slug: string; id: string }> };

export const dynamic = "force-dynamic";

async function load(slug: string, id: string) {
  const [l, found] = await Promise.all([getPublicListing(slug), getPublicItem(slug, id)]);
  return l && found ? { l, i: found.item } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, id } = await params;
  const x = await load(slug, id);
  if (!x) return {};
  return pageMeta({
    title: `${x.i.title} for sale, ${ghs(x.i.pricePesewas)} · ${x.l.name} · The Plug Africa`,
    description: [x.i.details.condition, ...itemFacts(x.i).slice(1, 4).map(([, v]) => v), `${x.l.area}, ${x.l.city}`].filter(Boolean).join(" · "),
    path: `/listing/${x.l.slug}/item/${x.i.id}`,
    image: x.i.images[0],
    noindex: x.l.isExample,
  });
}

const ago = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? "listed today" : days === 1 ? "listed yesterday" : days < 31 ? `listed ${days} days ago` : `listed ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Africa/Accra" }).format(new Date(iso))}`;
};

export default async function ItemPage({ params }: Props) {
  const { slug, id } = await params;
  const x = await load(slug, id);
  if (!x) {
    const current = await currentSlugFor(slug);
    if (current) permanentRedirect(`/listing/${current}/item/${id}`);
    notFound();
  }
  const { l, i } = x;
  const k = itemKind(i.kind)!;
  const cat = CATS.find((c) => c.key === l.cat)!;
  // More from this seller: the same kind first.
  const more = (await getPublicItems(l.id!)).filter((o) => o.id !== i.id).sort((a, b) => Number(b.kind === i.kind) - Number(a.kind === i.kind));
  const badges = itemBadges(i);
  const arriving = arrivalLabel(i);
  const facts = itemFacts(i);
  const price = ghs(i.pricePesewas);
  const href = `/listing/${l.slug}`;

  const ld = {
    "@context": "https://schema.org",
    "@type": k.schema,
    name: i.title,
    url: abs(`${href}/item/${i.id}`),
    image: i.images.map(abs),
    ...(i.about && { description: i.about }),
    ...(i.details.brand && i.details.brand !== "Other" && { brand: { "@type": "Brand", name: i.details.brand } }),
    ...(i.kind === "car" && {
      ...(i.details.make && i.details.make !== "Other" && { brand: { "@type": "Brand", name: i.details.make } }),
      ...(typeof i.details.year === "number" && { vehicleModelDate: String(i.details.year) }),
      ...(typeof i.details.mileage === "number" && { mileageFromOdometer: { "@type": "QuantitativeValue", value: i.details.mileage, unitCode: "KMT" } }),
      ...(i.details.transmission && { vehicleTransmission: i.details.transmission }),
      ...(i.details.fuel && { fuelType: i.details.fuel }),
    }),
    offers: {
      "@type": "Offer",
      price: i.pricePesewas / 100,
      priceCurrency: "GHS",
      itemCondition: ["Brand new", "Made to order"].includes(String(i.details.condition)) ? "https://schema.org/NewCondition" : i.details.condition === "Refurbished" ? "https://schema.org/RefurbishedCondition" : "https://schema.org/UsedCondition",
      availability: i.status === "arriving" ? "https://schema.org/PreOrder" : "https://schema.org/InStock",
      seller: { "@type": "Organization", name: l.name, url: abs(href) },
    },
  };

  return (
    <main className="min-h-screen bg-white pb-24 text-navy lg:pb-0">
      {!l.isExample && <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(ld)} />}
      <Header />
      <div className="mx-auto max-w-[1280px] px-5 pt-6 md:px-8">
        <Breadcrumbs items={[{ label: "Explore", href: "/explore" }, { label: cat.name, href: `/explore/${l.cat}` }, { label: l.name, href }, { label: i.title }]} />

        <div className="mt-5 grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0">
            <ItemGallery images={i.images} title={i.title} />
          </div>

          <aside className="lg:row-span-2">
            <div className="space-y-5 lg:sticky lg:top-24">
              <div>
                <p className="flex flex-wrap gap-1.5 text-[12.5px]">
                  {i.details.condition && <span className="rounded-md bg-navy/[0.06] px-2 py-0.5 font-semibold text-navy">{String(i.details.condition)}</span>}
                  {arriving && <span className="rounded-md bg-warn-soft px-2 py-0.5 font-semibold text-warn">{arriving}</span>}
                  {badges.map((b) => (
                    <span key={b.label} className={`rounded-md px-2 py-0.5 font-semibold ${b.tone === "ok" ? "bg-ok-soft text-ok" : "bg-navy/[0.06] text-navy/70"}`}>
                      {b.label}
                    </span>
                  ))}
                  {l.isExample && <span className="rounded-md bg-cream px-2 py-0.5 font-semibold text-navy/70">Example</span>}
                </p>
                <p className="mt-3 flex flex-wrap items-baseline gap-x-2.5">
                  <span className="font-heading text-[30px] leading-tight font-extrabold tracking-[-0.02em] md:text-[34px]">{price}</span>
                  {i.wasPesewas && <span className="text-[15px] text-navy/50 line-through">{ghs(i.wasPesewas)}</span>}
                </p>
                <h1 className="mt-1 font-heading text-[21px] leading-snug font-bold md:text-[23px]">{i.title}</h1>
                <p className="mt-1.5 text-[14px] text-navy/60">
                  {l.area}, {l.city} · {ago(i.createdAt)}
                </p>
              </div>

              <div className="hidden lg:block">
                <ContactPanel l={l} item={{ id: i.id, name: i.title, price, duration: null }} />
              </div>

              <Link href={href} className="press flex items-center gap-3 rounded-card border border-navy/10 p-4 hover:border-navy/25">
                <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-navy font-heading text-[15px] font-bold text-white">
                  {l.name.split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("")}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{l.name}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-navy/65">
                    <StatusBadge status={l.status} />
                    {l.reviewCount > 0 && (
                      <span className="flex items-center gap-1">
                        <Star className="h-3.5 w-3.5 text-gold" /> {l.rating.toFixed(1)} · {l.reviewCount} reviews
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-navy/60">{l.responds}</span>
                </span>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="shrink-0 text-navy/45" aria-hidden="true">
                  <path d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            </div>
          </aside>

          <div className="min-w-0 space-y-10">
            {facts.length > 0 && (
              <section aria-labelledby="facts">
                <h2 id="facts" className="sr-only">Key facts</h2>
                <dl className="grid grid-cols-2 gap-x-6 border-b border-navy/10 sm:grid-cols-3">
                  {facts.map(([label, value]) => (
                    <div key={label} className="border-t border-navy/10 py-3.5">
                      <dt className="text-[12.5px] text-navy/55">{label}</dt>
                      <dd className="mt-0.5 font-semibold">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {i.about && (
              <section aria-labelledby="about">
                <h2 id="about" className="font-heading text-[20px] font-bold">From the seller</h2>
                <p className="mt-3 text-[15.5px] leading-relaxed whitespace-pre-line text-navy/75">{i.about}</p>
              </section>
            )}

            <section aria-labelledby="safe" className="rounded-card bg-cream p-5 md:p-6">
              <h2 id="safe" className="flex items-center gap-2 text-[16px] font-semibold">
                <Shield className="h-5 w-5 text-gold" /> Before you pay
              </h2>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[14.5px] leading-relaxed text-navy/75">
                {k.tips.map((t) => (
                  <li key={t}>{t}</li>
                ))}
                <li>The Plug doesn&apos;t take payment for items and can&apos;t guarantee them. Ask for your reference code when you contact the seller.</li>
              </ul>
              <p className="mt-3 text-[13.5px]">
                <Link href="/contact" className="font-semibold text-navy/70 underline underline-offset-4 hover:text-navy">
                  Report this {k.one}
                </Link>
              </p>
            </section>

            {more.length > 0 && (
              <section aria-labelledby="more">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 id="more" className="font-heading text-[20px] font-bold">More from {l.name}</h2>
                  <Link href={`${href}#for-sale`} className="text-[14px] font-semibold underline-offset-4 hover:underline">
                    All {more.length + 1}
                  </Link>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
                  {more.slice(0, 3).map((o) => (
                    <ItemCard key={o.id} i={o} href={`${href}/item/${o.id}`} compact />
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
      <div className="lg:hidden">
        <ContactPanel l={l} item={{ id: i.id, name: i.title, price, duration: null }} />
      </div>
      <Footer />
    </main>
  );
}
