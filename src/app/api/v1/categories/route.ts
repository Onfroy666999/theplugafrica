import { fieldOut, ok, route } from "@/lib/api";
import { fieldsFor } from "@/lib/category-details";
import { getServicesByCategory } from "@/lib/data";
import { CONTACT_TOPICS } from "@/lib/contact";
import { CATS, listsBusinesses } from "@/lib/directory";
import { CITIES } from "@/lib/listings";
import { OTHER_AREA, TIMES_OF_DAY } from "@/lib/requests";
import { ITEM_KINDS, sortsFor } from "@/lib/sale-items";
import { abs } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * Everything an app needs to draw its browse screens and filters (issue #209): the categories with their services and
 * filter questions, the cities, the kinds of item for sale with theirs, and the sort choices.
 */
export const GET = route(async () => {
  const services = await getServicesByCategory();
  return ok({
    cities: CITIES,
    sorts: [
      { value: "relevant", label: "Most relevant" },
      { value: "rating", label: "Highest rated" },
      { value: "reviews", label: "Most reviewed" },
      { value: "price-asc", label: "Lowest price" },
      { value: "price-desc", label: "Highest price" },
    ],
    categories: CATS.map((c) => ({
      key: c.key,
      name: c.name,
      line: c.line,
      image: c.tiles[0] ? abs(c.tiles[0].img) : null,
      // A concierge category is requested through The Plug; some of its services still list businesses.
      concierge: !!c.concierge,
      filters: fieldsFor(c.key).filter((f) => f.filter).map(fieldOut),
      services: (services[c.key] ?? []).map((s) => ({
        slug: s.slug,
        name: s.name,
        description: s.description,
        image: abs(s.image),
        count: s.count,
        listsBusinesses: listsBusinesses(c.key, s.slug),
        itemKind: ITEM_KINDS.find((k) => k.service === s.slug)?.key ?? null,
      })),
    })),
    // The fixed choices in the request forms (issue #215).
    forms: { serviceModes: ["my_place", "their_place", "elsewhere", "remote"], timesOfDay: TIMES_OF_DAY, otherArea: OTHER_AREA, contactTopics: CONTACT_TOPICS },
    itemKinds: ITEM_KINDS.map((k) => ({
      key: k.key,
      service: k.service,
      one: k.one,
      many: k.many,
      title: k.title,
      filters: k.fields.filter((f) => f.filter).map(fieldOut),
      sorts: sortsFor(k.key),
    })),
  });
});
