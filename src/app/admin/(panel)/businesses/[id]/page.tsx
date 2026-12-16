import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { parseImages } from "@/lib/data";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { describeListingFee } from "@/lib/listing-fee";
import { adminAnswerStillForSale, adminCopyItem, adminDeleteItem, adminImportItems, adminSaveDetails, adminSaveItem, adminSavePractical, adminSavePriceList, adminSetItemStatus, uploadImages, viewAsBusiness } from "@/app/admin/actions";
import { loadItems } from "@/lib/sale-items-server";
import { ListingExtras } from "@/components/business/ListingExtras";
import { loadExtras } from "@/lib/listing-extras";
import { splitPaymentsOn } from "@/lib/split-payments";
import { can } from "@/lib/roles";
import { SplitSwitch } from "./SplitSwitch";
import { BUSINESS_STATUS, find } from "@/lib/status";
import { BusinessForm } from "../BusinessForm";
import { allServiceOptions } from "../serviceOptions";
import { photoLibrary } from "../library";
import { PageHeader, fmtDate } from "../../ui";

export default async function EditBusiness({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  // Checked here too: on client-side navigation the layout (and its check) isn't run again.
  const admin = await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const b = await db.business.findUnique({ where: { id }, include: { credentials: { orderBy: { position: "asc" } }, services: { select: { id: true } }, owner: { select: { email: true } }, listingFee: true, waitlist: { select: { ref: true }, take: 1 } } });
  if (!b) notFound();
  const s = find(BUSINESS_STATUS, b.status);

  return (
    <>
      <Link href="/admin/businesses" className="text-[14px] font-medium text-navy/65 hover:text-navy">← Businesses</Link>
      <div className="mt-3">
        <PageHeader
          title={b.name}
          sub={b.isExample ? "Example business from the design. Replace or hide it once real businesses are in." : `/listing/${b.slug}`}
          action={<Badge tone={s.tone}>{s.label}</Badge>}
        />
      </div>
      {/* The business's dashboard exactly as its owner sees it, read-only (#156). */}
      <form action={viewAsBusiness.bind(null, b.id)} className="mb-6">
        <button type="submit" className="press inline-flex h-10 items-center rounded-full border border-navy/20 bg-white px-4 text-[14px] font-semibold text-navy hover:border-navy/40">
          View the dashboard as this business
        </button>
      </form>
      {/* Pay through The Plug (#167): off until a lawyer clears it; the site-wide switch is SPLIT_PAYMENTS=on. */}
      <section className="mb-6 rounded-panel border border-navy/10 bg-white p-5 text-[14.5px] shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-heading text-[17px] font-bold text-navy">Payments through The Plug</p>
            <p className="mt-1 text-navy/65">
              {splitPaymentsOn() ? "Customers pay the agreed price by Paystack; the business's share goes to its account and The Plug's fee is kept back." : "Switched off for the whole site until the lawyer's sign-off (SPLIT_PAYMENTS). This switch takes effect once that's on."}
              {b.payoutLabel ? ` Payout account: ${b.payoutLabel}${b.payoutTermsVersion ? `, terms ${b.payoutTermsVersion} accepted ${fmtDate(b.payoutTermsAt!)}` : ""}.` : b.splitEnabled ? " The business hasn't given a payout account yet." : ""}
            </p>
          </div>
          <SplitSwitch id={b.id} initial={b.splitEnabled} canEdit={can(admin.role, "edit")} />
        </div>
      </section>
      {b.owner && (
        // The owner's onboarding (#154). Documents were emailed to the team: the site never stores them.
        <section className="mb-6 rounded-panel border border-navy/10 bg-white p-5 text-[14.5px] shadow-card">
          <p className="font-heading text-[17px] font-bold text-navy">Owner and onboarding</p>
          <dl className="mt-3 grid gap-x-8 gap-y-2 text-navy/75 sm:grid-cols-2">
            <div><dt className="inline font-semibold text-navy">Owner: </dt><dd className="inline">{b.owner.email}</dd></div>
            <div><dt className="inline font-semibold text-navy">Reference: </dt><dd className="inline font-mono">{b.waitlist[0]?.ref ?? "—"}</dd></div>
            <div><dt className="inline font-semibold text-navy">Documents: </dt><dd className="inline">{b.documentsSentAt ? `emailed ${fmtDate(b.documentsSentAt)} (check hello@)` : "not sent yet"}</dd></div>
            <div><dt className="inline font-semibold text-navy">Agreement: </dt><dd className="inline">{b.agreementSignedAt ? `signed by ${b.agreementSignedName} on ${fmtDate(b.agreementSignedAt)}, version ${b.agreementVersion}` : "not signed yet"}</dd></div>
            <div><dt className="inline font-semibold text-navy">Listing: </dt><dd className="inline">{b.submittedAt ? `submitted ${fmtDate(b.submittedAt)}` : "not submitted yet"}</dd></div>
            <div><dt className="inline font-semibold text-navy">Verified email: </dt><dd className="inline">{b.verifiedEmailedAt ? `sent ${fmtDate(b.verifiedEmailedAt)}` : "not yet"}</dd></div>
            <div><dt className="inline font-semibold text-navy">Listing fee: </dt><dd className="inline">{b.status === "verified" ? describeListingFee(b.listingFee) : "starts when Verified"}</dd></div>
          </dl>
          {b.agreementSignedAt && (
            <p className="mt-3 text-[12.5px] text-navy/55">
              Signature record: IP {b.agreementSignedIp ?? "unknown"} · {b.agreementUserAgent?.slice(0, 90) ?? "browser unknown"} · text fingerprint {b.agreementHash?.slice(0, 16)}…
            </p>
          )}
          <p className="mt-3 text-[13px] text-navy/60">Mark each check below once you&apos;ve seen the emailed document; Verified needs every check done.</p>
        </section>
      )}
      {sp.created && <p role="status" className="mb-6 rounded-field bg-ok-soft px-4 py-3 text-[14px] font-medium text-ok">Business created. It stays off the site until the status is In review or Verified.</p>}
      <BusinessForm
        library={await photoLibrary()}
        allServices={await allServiceOptions()}
        initial={{
          id: b.id,
          name: b.name,
          slug: b.slug,
          category: b.category,
          kind: b.kind,
          city: b.city,
          area: b.area,
          blurb: b.blurb,
          about: b.about,
          price: b.price,
          responds: b.responds,
          languages: b.languages,
          phone: b.phone ?? "",
          whatsapp: b.whatsapp ?? "",
          email: b.email ?? "",
          status: b.status,
          images: parseImages(b.images),
          credentials: b.credentials.map((c) => ({ label: c.label, state: c.state })),
          services: b.services.map((sv) => sv.id),
          isExample: b.isExample,
          mediated: b.mediated,
          availability: b.availability,
        }}
      />
      {/* Prices & details (#175): the same editors the business has on its dashboard. */}
      <section className="mt-10">
        <h2 className="font-heading text-[22px] font-bold text-navy">Prices, items &amp; details</h2>
        <p className="mt-1 mb-5 text-[14px] text-navy/65">The price list, the category&apos;s questions, opening hours and payment. The business can edit these too.</p>
        <ListingExtras
          data={{ ...(await loadExtras(b.id)), sale: await loadItems(b.id) }}
          readOnly={!can(admin.role, "edit")}
          save={{
            prices: adminSavePriceList.bind(null, b.id),
            details: adminSaveDetails.bind(null, b.id),
            practical: adminSavePractical.bind(null, b.id),
            items: {
              save: adminSaveItem.bind(null, b.id),
              setStatus: adminSetItemStatus.bind(null, b.id),
              copy: adminCopyItem.bind(null, b.id),
              still: adminAnswerStillForSale.bind(null, b.id),
              import: adminImportItems.bind(null, b.id),
              ...(can(admin.role, "delete") && { remove: adminDeleteItem.bind(null, b.id) }),
              upload: uploadImages,
            },
          }}
        />
      </section>
    </>
  );
}
