import Link from "next/link";
import { onboarding, requireOwner } from "@/lib/business-owner";
import { db } from "@/lib/db";
import { getCat, listsBusinesses } from "@/lib/directory";
import { parseImages } from "@/lib/data";
import { ListingEditor } from "./ListingEditor";

/** The owner's own listing: details, services and photos (issue #154). */
export default async function OwnerListing() {
  const { business: b, viewer } = await requireOwner("/business/listing");
  const services = (
    await db.service.findMany({
      where: { category: b.category, visible: true },
      orderBy: { position: "asc" },
      select: { id: true, slug: true, name: true },
    })
  ).filter((s) => listsBusinesses(b.category, s.slug));
  const s = onboarding(b);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-heading text-[30px] font-extrabold tracking-[-0.02em]">
          Your listing &amp; photos
        </h1>
        <p className="mt-1.5 text-[15px] text-navy/65">
          {getCat(b.category)?.name ?? b.category} · what customers see on your
          page.{" "}
          {b.status === "verified"
            ? "Changes go live when you save."
            : b.status === "in_review"
              ? "It shows as In review until our checks are done."
              : "Fill it in and save; submit it when you're ready."}
        </p>
      </div>
      {viewer ? (
        <p className="rounded-field bg-navy/[0.05] px-4 py-3 text-[14.5px] text-navy/75">
          The owner edits their listing here.{" "}
          <Link
            href={`/listing/${b.slug}`}
            className="font-semibold text-navy underline-offset-4 hover:underline"
          >
            See the public listing
          </Link>
          , or edit it in the admin.
        </p>
      ) : (
        <ListingEditor
          initial={{
            name: b.name,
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
            images: parseImages(b.images),
            services: b.services.map((x) => x.id),
          }}
          services={services.map((x) => ({ id: x.id, name: x.name }))}
          canSubmit={b.status === "draft" && s.canBuildListing}
          draft={b.status === "draft"}
        />
      )}
    </div>
  );
}
