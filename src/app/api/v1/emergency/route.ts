import { fail, ok, route } from "@/lib/api";
import { publicWhere } from "@/lib/data";
import { db } from "@/lib/db";
import { EMERGENCY_CATEGORIES, EMERGENCY_CITIES, emergencyService, emergencyServiceLabel } from "@/lib/emergency";

/**
 * Emergency numbers (issue #209): only those the team has verified, each with where it was confirmed, and the private
 * providers listed in the Emergency category. Query: city (also returns the nationwide numbers). `categories` is the
 * website's list (#231), so the app groups them the same way without a copy of its own.
 */
export const GET = route(async (req: Request) => {
  const city = new URL(req.url).searchParams.get("city") || null;
  if (city && !(EMERGENCY_CITIES as readonly string[]).includes(city)) return fail(400, "unknown_city", `That city isn't covered yet. Cities: ${EMERGENCY_CITIES.join(", ")}.`);
  const [rows, firms] = await Promise.all([
    db.emergencyContact.findMany({ where: { verifiedAt: { not: null }, ...(city && { OR: [{ city }, { city: null }] }) }, orderBy: [{ city: "asc" }, { name: "asc" }] }),
    db.business.findMany({
      where: { ...publicWhere(), category: "emergency", ...(city && { city }) },
      orderBy: [{ status: "desc" }, { name: "asc" }],
      select: { slug: true, name: true, kind: true, city: true, area: true, phone: true, status: true, availability: true, mediated: true, services: { where: { visible: true }, select: { slug: true, name: true } } },
    }),
  ]);
  return ok({
    categories: EMERGENCY_CATEGORIES.map((c) => ({ key: c.key, label: c.label, line: c.line, services: c.services.map((x) => ({ value: x.value, label: x.label, hint: x.hint })) })),
    contacts: rows.map((c) => ({
      id: c.id, country: c.country, city: c.city, service: c.service, serviceLabel: emergencyServiceLabel(c.service), category: emergencyService(c.service)?.category ?? "other", name: c.name, phone: c.phone,
      altPhone: c.altPhone, address: c.address, notes: c.notes, source: c.source, sourceUrl: c.sourceUrl, verifiedAt: c.verifiedAt!.toISOString(),
    })),
    // Private providers show their number straight away, as on the site: in an emergency there's no time for a
    // reference code. One set to "contact through the concierge only" never shows it.
    providers: firms.map((b) => ({ slug: b.slug, name: b.name, kind: b.kind, city: b.city, area: b.area, phone: b.mediated ? null : b.phone, status: b.status === "verified" ? "verified" : "in-review", availability: b.availability, services: b.services.map((x) => ({ slug: x.slug, label: x.name })) })),
  });
});
