import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getCategoryServices, getService, getServiceListings } from "@/lib/data";
import { getCat, listedOn, listingFor, listsBusinesses } from "@/lib/directory";
import { toCardListing } from "@/lib/listings";
import { ConciergeServiceView } from "./ConciergeServiceView";
import { CITIES } from "@/lib/listings";
import { pageMeta } from "@/lib/site";
import { ServiceView } from "./ServiceView";
import { itemKindForService } from "@/lib/sale-items";
import { getServiceItems } from "@/lib/sale-items-server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ category: string; service: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category, service } = await params;
  const cat = getCat(category);
  if (!cat) return {};
  const [svc, listings] = await Promise.all([getService(category, service), getServiceListings(category, service)]);
  if (!svc) return {};
  if (!listsBusinesses(cat.key, service)) return pageMeta({ title: `${svc.name} in Ghana — The Plug Africa`, description: svc.description || cat.line, path: `/explore/${cat.key}/${svc.slug}`, image: svc.image });
  return pageMeta({
    title: `${svc.name} in Ghana — ${cat.name} — The Plug Africa`,
    description: svc.description || cat.line,
    path: `/explore/${cat.key}/${svc.slug}`,
    image: svc.image,
    // Kept out of search results until a real (non-example) business is listed.
    noindex: !listings.some((l) => !l.isExample),
  });
}

/** Service page: businesses offering one service inside a category (issue #26). */
export default async function ServicePage({ params }: Props) {
  const { category, service } = await params;
  const cat = getCat(category);
  if (!cat) notFound();
  // Listed on another page (the lawyers on Legal services, #148): send old links there.
  const home = listedOn(cat.key, service);
  if (home) redirect(`/explore/${cat.key}/${home}#listed`);
  const [svc, listings, siblings] = await Promise.all([getService(category, service), getServiceListings(category, service), getCategoryServices(category)]);
  if (!svc) notFound();
  if (!listsBusinesses(cat.key, service)) {
    const listed = listingFor(cat.key, service);
    const shown = listed ? (await getServiceListings(cat.key, listed)).map(toCardListing) : undefined;
    return <ConciergeServiceView cat={cat} svc={svc} siblings={siblings.filter((s) => !listedOn(cat.key, s.slug))} listed={shown} />;
  }
  const cities = CITIES.filter((c) => listings.some((l) => l.city === c));
  // Where the service sells items one by one (cars, phones, furniture), the page searches the items themselves (#187).
  const kind = itemKindForService(svc.slug);
  const items = kind ? await getServiceItems(cat.key, svc.slug) : [];
  return <ServiceView cat={cat} svc={svc} listings={listings} siblings={siblings} cities={cities} items={items} itemKind={kind?.key ?? null} />;
}
