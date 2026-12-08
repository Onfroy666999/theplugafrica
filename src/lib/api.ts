import "server-only";
import { factsFor, parseDetails, type DetailField } from "./category-details";
import { parseHours, hasHours, openNow, paymentLabels, summariseHours } from "./hours";
import type { CardListing, Listing } from "./listings";
import { fromLabel, ghs, priceText } from "./prices";
import { hit, sha256 } from "./protect";
import { arrivalLabel, itemBadges, itemFacts, itemSpecs, type ItemHit, type SaleItemView } from "./sale-items";
import type { Facets } from "./search";
import { abs } from "./site";

// The JSON API for the mobile apps (issue #209), version 1, under /api/v1. It reads through the same functions as the
// pages, so the same rules hold: only public businesses, no example businesses on the live site, and never a
// business's or a customer's contact details. Shapes here are a contract with installed apps: add fields freely, but
// never rename or remove one within v1.

export const API_VERSION = "1";

// Answers are JSON only, never read as anything else, and kept out of search engines. No Access-Control-Allow-Origin
// is ever sent: the apps don't need one, and without it a page on another website can't read these answers.
const HEADERS = { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };

/** Requests one caller may make per minute. An app screen makes two or three; this stops bulk copying and floods. */
export const API_LIMIT = 120;
const API_WINDOW_S = 60;
/** Longest query string accepted. The longest real one (every filter set) is a few hundred characters. */
const MAX_QUERY = 2000;

/**
 * Wraps every API route (issue #209): the caller's limit, a cap on the query's length, and an error answer that never
 * carries details of what went wrong inside (those go to the log only).
 */
export function route<C>(handler: (req: Request, ctx: C) => Response | Promise<Response>) {
  return async (req: Request, ctx: C) => {
    try {
      if (new URL(req.url).search.length > MAX_QUERY) return fail(400, "bad_request", "That request is too long.");
      // Cloudflare sets cf-connecting-ip itself, so a caller can't choose it. Only a salted hash is kept, as elsewhere.
      const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
      const count = await hit(`api:${await sha256(`${process.env.AUTH_SECRET ?? ""}:${ip}`)}`, API_WINDOW_S);
      if (count > API_LIMIT) {
        const res = fail(429, "rate_limited", "Too many requests. Wait a minute, then try again.");
        res.headers.set("Retry-After", String(API_WINDOW_S));
        return res;
      }
      return await handler(req, ctx);
    } catch (e) {
      console.error("api", new URL(req.url).pathname, e);
      return fail(500, "server_error", "Something went wrong on our side. Please try again.");
    }
  };
}

/** A category, service or listing address as the site writes them: anything else can't exist. */
export const isSlug = (v: string) => /^[a-z0-9-]{1,120}$/.test(v);

/** A successful answer. Public data may be kept by the app for a minute. */
export function ok(data: unknown, o: { cache?: boolean } = {}) {
  return new Response(JSON.stringify(data), { status: 200, headers: { ...HEADERS, "Cache-Control": o.cache === false ? "no-store" : "public, max-age=60" } });
}

/** An error the app can act on: a stable `code` and a sentence a person can read. */
export function fail(status: number, code: string, message: string) {
  return new Response(JSON.stringify({ error: { code, message } }), { status, headers: { ...HEADERS, "Cache-Control": "no-store" } });
}

export const notFound = (what: string) => fail(404, "not_found", `${what} wasn't found.`);

/** A whole number from the query, kept within bounds; the default when absent or not a number. */
export function intParam(v: string | null, def: number, min: number, max: number) {
  const n = v === null || v.trim() === "" ? NaN : Number(v);
  return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : def;
}

/** A price in pesewas from the query (given in cedis, as people type it); null when absent or not a number. */
export function cedisParam(v: string | null) {
  const n = v === null || v.trim() === "" ? NaN : Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

/**
 * Filters on a category's or item kind's own questions, from `f.<key>` in the query: `f.bedrooms=2` (at least),
 * `f.furnished=true`, `f.fuel=Petrol,Hybrid` (any of). Unknown keys and values that aren't options are ignored.
 */
export function facetParams(q: URLSearchParams, fields: DetailField[]): Facets {
  const out: Facets = {};
  for (const f of fields) {
    if (!f.filter) continue;
    const v = q.get(`f.${f.key}`);
    if (v === null || v === "") continue;
    if (f.kind === "yesno") {
      if (v === "true" || v === "1") out[f.key] = true;
    } else if (f.kind === "number") {
      const n = Number(v);
      if (Number.isFinite(n)) out[f.key] = n;
    } else if (f.kind === "choice" || f.kind === "multi") {
      const picked = v.split(",").map((x) => x.trim()).filter((x) => f.options.includes(x));
      if (picked.length) out[f.key] = picked;
    }
  }
  return out;
}

/** A question as the app needs it to draw a filter. */
export function fieldOut(f: DetailField) {
  return {
    key: f.key,
    label: f.label,
    kind: f.kind,
    ...("options" in f && { options: f.options }),
    ...(f.kind === "number" && { unit: f.unit ?? null, steps: f.steps ?? [1, 2, 3, 4] }),
  };
}

export function page<T>(all: T[], pageNo: number, limit: number) {
  const pages = Math.max(1, Math.ceil(all.length / limit));
  return { items: all.slice((pageNo - 1) * limit, pageNo * limit), paging: { page: pageNo, limit, total: all.length, pages } };
}

const price = (p: { pesewas: number; unit: string } | null | undefined) => (p ? { pesewas: p.pesewas, currency: "GHS", unit: p.unit, text: fromLabel(p.pesewas, p.unit) } : null);

const priceLine = (p: { unit: string; pricePesewas: number | null }) => {
  const t = priceText(p);
  return `${t.lead}${t.amount}${t.suffix}`;
};

const forSaleOut = (f: Listing["forSale"]) => (f ? { kind: f.kind, count: f.count, from: { pesewas: f.fromPesewas, currency: "GHS", text: ghs(f.fromPesewas) } } : null);

/** A listing as a card: enough for lists and search results. */
export function cardOut(l: CardListing) {
  return {
    slug: l.slug,
    name: l.name,
    category: l.cat,
    kind: l.kind,
    city: l.city,
    area: l.area,
    blurb: l.blurb,
    status: l.status,
    rating: l.reviewCount ? l.rating : null,
    reviewCount: l.reviewCount,
    isExample: !!l.isExample,
    image: l.images[0] ? abs(l.images[0]) : null,
    from: price(l.from),
    forSale: forSaleOut(l.forSale),
    url: abs(`/listing/${l.slug}`),
  };
}

/** An item for sale. `full` adds the description and every photo; lists carry the cover photo only. */
export function itemOut(i: SaleItemView, o: { full?: boolean; listingSlug?: string } = {}) {
  return {
    id: i.id,
    kind: i.kind,
    title: i.title,
    price: { pesewas: i.pricePesewas, currency: "GHS", text: ghs(i.pricePesewas) },
    was: i.wasPesewas ? { pesewas: i.wasPesewas, currency: "GHS", text: ghs(i.wasPesewas) } : null,
    status: i.status,
    arrival: arrivalLabel(i) ?? null,
    specs: itemSpecs(i),
    badges: itemBadges(i).map((b) => b.label),
    image: i.images[0] ? abs(i.images[0]) : null,
    createdAt: i.createdAt,
    ...(o.full && { images: i.images.map(abs), about: i.about, facts: itemFacts(i).map(([label, value]) => ({ label, value })) }),
    ...(o.listingSlug && { url: abs(`/listing/${o.listingSlug}/item/${i.id}`) }),
  };
}

export function itemHitOut(i: ItemHit) {
  return {
    ...itemOut(i, { listingSlug: i.seller.slug }),
    seller: { slug: i.seller.slug, name: i.seller.name, area: i.seller.area, city: i.seller.city, status: i.seller.status, isExample: !!i.seller.isExample },
  };
}

/** Everything on a listing's page, without contact details: contacting a business goes through an enquiry. */
export function listingOut(l: Listing) {
  const hours = parseHours(l.hours);
  const open = hasHours(hours) ? openNow(hours) : null;
  return {
    ...cardOut({ ...l, images: l.images }),
    images: l.images.map(abs),
    about: l.about,
    responds: l.responds,
    languages: l.languages,
    availability: l.availability ?? "available",
    // "concierge": this business is contacted through The Plug's concierge only (never directly).
    contact: l.mediated ? "concierge" : "direct",
    services: l.services ?? [],
    credentials: l.credentials,
    facts: factsFor(l.cat, parseDetails(l.details)).map(([label, value]) => ({ label, value })),
    hours: hasHours(hours) ? { days: hours, summary: summariseHours(hours).map(([days, times]) => ({ days, times })), openNow: open?.open ?? null, openText: open?.text ?? null } : null,
    payments: paymentLabels(l.payments ?? ""),
    areasServed: l.areasServed || null,
    sinceYear: l.sinceYear ?? null,
    prices: (l.prices ?? []).map((p) => ({ id: p.id, group: p.group, name: p.name, note: p.note, duration: p.duration, unit: p.unit, pesewas: p.pricePesewas, currency: "GHS", text: priceLine(p), popular: p.popular })),
  };
}
