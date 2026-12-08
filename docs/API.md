# The Plug Africa API (v1)

A JSON API for the mobile apps (issue #209). It lives in the website, under `/api/v1`, and reads through the same code as the pages.

- Production: `https://theplugafrica.org/api/v1`
- Staging: `https://staging.theplugafrica.org/api/v1` (behind Cloudflare Access; an app or script needs an Access service token there)

## Rules

- **Read-only and public for now.** No sign-in is needed. Signing in, enquiries, concierge requests, saved businesses and reviews come in later issues.
- **Same visibility as the site.** Only businesses that are In review or Verified; no example businesses on production.
- **No contact details.** A business's phone, WhatsApp and email are never in a response, and neither is anything about a customer. Contacting a business goes through an enquiry, as on the site. The one exception is `/emergency`, as on the site's Emergency page.
- **v1 is a contract with installed apps.** Fields can be added. Never rename or remove a field, or change what it means, within v1; that needs `/api/v2`.
- **Money** is in pesewas (`pesewas`, whole numbers) with `currency: "GHS"` and a ready-to-show `text`. Price filters in the query are in cedis.
- **Images and links** are absolute URLs.
- **Responses** may be cached by the app for 60 seconds (`Cache-Control: public, max-age=60`).

## Errors

```json
{ "error": { "code": "unknown_city", "message": "That city isn't covered yet. Cities: Accra, Kumasi, Takoradi, Tamale." } }
```

`code` is stable and meant for the app; `message` is a sentence a person can read. Status 400 for a bad query, 404 for something that isn't there or isn't public, 405 for anything but GET, 429 when asking too fast, 500 when something broke on our side (the details stay in our log, never in the answer).

Codes: `unknown_category`, `unknown_service`, `service_needs_category`, `unknown_city`, `unknown_sort`, `unknown_kind`, `bad_request`, `not_found`, `rate_limited`, `server_error`.

## Protection

Every route goes through `route()` in `src/lib/api.ts`. New routes must too.

- **Limit per caller:** 120 requests a minute per IP address (`API_LIMIT`). Over it: status 429, code `rate_limited`, and `Retry-After: 60`. The app should wait and retry, not loop. Only a salted hash of the address is kept, in the same `RateLimit` table as the forms.
- **Input:** every value is checked against a known list (categories, cities, sorts, kinds, filter options) or a strict pattern (slugs, ids), search text is cut at 100 characters, `limit` is at most 60, and a query string over 2,000 characters is refused. Nothing from the query is ever put into SQL as text: the database is reached only through Prisma's parameters.
- **Read-only:** only GET exists. Nothing here changes data, so there is nothing to forge a request for.
- **Other websites can't read it:** no `Access-Control-Allow-Origin` header is sent. The mobile apps don't need one. Don't add `*` later; if a web client on another domain ever needs the API, name that one origin.
- **Not indexed:** `X-Robots-Tag: noindex` on every answer and `/api/` is disallowed in robots.txt.
- **No secrets in the app:** these routes need no key. Never ship a secret inside an app: anything in an installed app can be read out of it.
- **What a response may hold** is decided by the `...Out` functions, which list fields one by one (never a whole database row), so a new column can't leak by accident.

When sign-in and writing arrive (later issues): tokens are random, stored only as hashes, short-lived with a refresh, revocable, sent in the `Authorization` header (never in the address); every route checks that the record belongs to the signed-in person; answers about a person are `no-store`; sign-in and writing routes get their own, much lower limits.

## Endpoints

### `GET /api/v1`
The version and the addresses below.

### `GET /api/v1/categories`
Everything needed to draw browse screens and filters:
- `cities`
- `sorts` for listings
- `categories[]`: `key`, `name`, `line`, `image`, `concierge`, `filters[]` (the category's filterable questions) and `services[]` (`slug`, `name`, `description`, `image`, `count`, `listsBusinesses`, `itemKind`)
- `itemKinds[]`: `key` (car, phone, furniture), `service`, `one`, `many`, `title`, `filters[]`, `sorts[]`

A filter question: `{ key, label, kind }` where `kind` is `choice` or `multi` (with `options`), `yesno`, or `number` (with `unit` and `steps`, offered as "at least").

### `GET /api/v1/listings`
Search, with the same matching as the Explore page.

| Query | Meaning |
|---|---|
| `q` | Words to look for in the name, kind, area and blurb |
| `category` | A category key |
| `service` | A service slug (needs `category`) |
| `city` | One of `cities` |
| `verified=true` | Verified businesses only |
| `priceMin`, `priceMax` | In cedis, against the listing's lowest price |
| `sort` | `relevant` (default), `rating`, `reviews`, `price-asc`, `price-desc` |
| `f.<key>` | A category question (needs `category`): `f.bedrooms=2` (at least), `f.furnished=true`, `f.type=Apartment,House` (any of) |
| `page`, `limit` | From 1; 24 a page by default, 60 at most |

Returns `results[]` (cards), `paging` (`page`, `limit`, `total`, `pages`) and `filters`: `counts` (how many each choice would give with the other filters applied), `priceRanges[]` and `verified`.

A card: `slug`, `name`, `category`, `kind`, `city`, `area`, `blurb`, `status` (`verified` or `in-review`), `rating` (null until reviewed), `reviewCount`, `isExample`, `image`, `from` (lowest price), `forSale` (kind, count, lowest price), `url`.

### `GET /api/v1/listings/{slug}`
- `listing`: the card's fields plus `images[]`, `about`, `responds`, `languages[]`, `availability`, `contact` (`direct`, or `concierge` when the business is reached through The Plug only), `services[]`, `credentials[]`, `facts[]` (`label`, `value`), `hours` (`days`, `summary[]`, `openNow`, `openText`) or null, `payments[]`, `areasServed`, `sinceYear`, `prices[]`
- `reviews[]`: approved reviews, newest first
- `items[]`: items for sale, cover photo only

An old address of a renamed business still answers.

### `GET /api/v1/listings/{slug}/items/{id}`
`item` in full (`images[]`, `about`, `facts[]`), `tips[]` ("before you pay") and its `seller` as a card.

### `GET /api/v1/items?kind={kind}`
Items of one kind from every seller. `kind` is required. Also `q`, `city`, `verified=true`, `priceMin`, `priceMax`, `sort` (the kind's `sorts`; default `newest`), `f.<key>` (the kind's questions), `page`, `limit`.

Returns `kind`, `results[]` (each with its `seller`), `paging` and `filters`.

### `GET /api/v1/emergency`
`contacts[]`: only numbers the team has verified, each with `source`, `sourceUrl` and `verifiedAt`. `providers[]`: private providers in the Emergency category. `city` narrows both; nationwide numbers are always included.

## For developers

- Code: routes in `src/app/api/v1/`, shapes in `src/lib/api.ts`. New fields go in the `...Out` functions there.
- Tests: `tests/e2e/api.test.ts`.
- The middleware skips `/api/`, so these routes carry the fixed security headers from `next.config.ts`.
- The limit in the code costs one small database write per request. A Cloudflare rate limiting rule, `API v1 limit` (URI path starts with `/api/v1/`, per IP, Block; added 2026-12-08), stops a flood at the edge, before it reaches the Worker or the database. It is the one rule the Free plan allows, and it covers staging too (same domain).
