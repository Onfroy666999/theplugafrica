import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import Image from "next/image";
import { CatIcon } from "@/components/market/Icons";
import { Footer, Header } from "@/components/market/Sections";
import { db } from "@/lib/db";
import { getSiteImages } from "@/lib/site-images-server";
import { publicWhere } from "@/lib/data";
import { EmergencyClient, type Provider, type PublicContact } from "./EmergencyClient";

export const dynamic = "force-dynamic";

const day = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Accra" }).format(d);

export const metadata: Metadata = pageMeta({
  title: "Emergency contacts — The Plug Africa",
  description: "Emergency help in Ghana by category and city: ambulances, hospitals, police, fire, roadside, disasters, utilities and embassies, with verified numbers and private providers.",
  path: "/emergency",
});

export default async function EmergencyPage() {
  // Only numbers the team has verified (issue #11).
  const img = (await getSiteImages())["page.emergency"];
  const [rows, firms] = await Promise.all([
    db.emergencyContact.findMany({ where: { verifiedAt: { not: null } }, orderBy: [{ city: "asc" }, { name: "asc" }] }),
    // Private providers (#150): public businesses in the Emergency category. Their phone is shown straight away,
    // because in an emergency there's no time for a reference code (decided 29 Nov 2026: no commission on these).
    db.business.findMany({
      where: { ...publicWhere(), category: "emergency" },
      orderBy: [{ status: "desc" }, { name: "asc" }],
      select: { slug: true, name: true, kind: true, city: true, area: true, phone: true, status: true, availability: true, mediated: true, services: { where: { visible: true }, select: { slug: true, name: true } } },
    }),
  ]);
  const providers: Provider[] = firms.map((b) => ({
    slug: b.slug, name: b.name, kind: b.kind, city: b.city, area: b.area, services: b.services,
    // A business set to "contact through the concierge only" never shows its number, here too.
    phone: b.mediated ? null : b.phone, verified: b.status === "verified", availability: b.availability,
  }));
  const contacts: PublicContact[] = rows.map((c) => ({
    id: c.id, city: c.city ?? "", service: c.service, name: c.name, phone: c.phone, altPhone: c.altPhone, address: c.address,
    notes: c.notes, source: c.source, sourceUrl: c.sourceUrl, verifiedOn: day(c.verifiedAt!),
  }));
  return (
    <main className="min-h-screen bg-white text-navy">
      <Header />
      <section className="mx-auto max-w-[1280px] px-3 pt-2 md:px-8 md:pt-4">
        <div className="relative isolate overflow-hidden rounded-hero md:rounded-hero">
          <Image src={img.url} alt={img.alt} fill priority sizes="100vw" className="-z-10 object-cover" style={{ objectPosition: img.position }} />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/85 via-black/55 to-black/10" />
          <div className="max-w-2xl px-6 py-14 md:px-14 md:py-20">
            <span className="flex h-12 w-12 items-center justify-center rounded-card bg-ember text-white"><CatIcon k="emergency" /></span>
            <h1 className="mt-5 font-heading text-[34px] leading-[1.08] font-extrabold tracking-[-0.03em] text-white md:text-[50px]">Emergency contacts</h1>
            <p className="mt-4 max-w-lg text-[17px] leading-relaxed text-white/80">Health, security, fire, roadside, disasters, utilities and embassies: government numbers we&apos;ve verified, and private providers you can call or send a request to.</p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1280px] px-5 pt-10 md:px-8">
        <div role="note" className="rounded-card border border-ember/30 bg-ember-soft p-5 text-[15px] leading-relaxed text-navy md:p-6">
          {contacts.length || providers.length ? (
            <>
              <strong>In a life-threatening emergency, call straight away.</strong> Every number here was checked by our team; each shows where we confirmed it and when. Where a number is still being verified, use official government sources or ask your hotel, landlord or embassy.
            </>
          ) : (
            <>
              <strong>We&apos;re verifying every number before we publish it.</strong> Until then, use official government sources or ask your hotel, landlord or embassy. In a life-threatening emergency, call your local emergency number straight away.
            </>
          )}
        </div>
        <div className="mt-10">
          <EmergencyClient contacts={contacts} providers={providers} />
        </div>
      </section>
      <Footer />
    </main>
  );
}
