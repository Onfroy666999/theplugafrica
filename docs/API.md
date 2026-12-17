# The Plug Africa API (v1)

A JSON API for the mobile apps (issues #209, #213, #215). It lives in the website, under `/api/v1`, and reads through the same code as the pages.

- Production: `https://theplugafrica.org/api/v1`
- Staging: `https://staging.theplugafrica.org/api/v1` (behind Cloudflare Access; an app or script needs an Access service token there)

## Rules

- **Browsing is public.** Categories, search, listings, items and emergency numbers need no sign-in.
- **A person's own things, and everything they send, need sign-in:** their account, saved businesses, contacting a business, requests, concierge requests, reviews and messages. Same accounts as the website: one per email address.
- **Same visibility as the site.** Only businesses that are In review or Verified; no example businesses on production.
- **Contact details are given in one place only.** A business's phone, WhatsApp and email are never in a browsing response. A signed-in person gets them from `POST /listings/{slug}/contact`, with a reference, recorded as an enquiry, as on the site; never for a business reached through the concierge only. `/emergency` shows numbers directly, as on the site's Emergency page. Nothing about one customer is ever given to another caller.
- **v1 is a contract with installed apps.** Fields can be added. Never rename or remove a field, or change what it means, within v1; that needs `/api/v2`.
- **Money** is in pesewas (`pesewas`, whole numbers) with `currency: "GHS"` and a ready-to-show `text`. Price filters in the query are in cedis.
- **Images and links** are absolute URLs.
- **Responses** to public routes may be cached by the app for 60 seconds (`Cache-Control: public, max-age=60`). Anything about a person, and every sign-in answer, is `no-store`.
- **Bodies** are JSON objects with `Content-Type: application/json`, at most 20,000 characters.

## Errors

```json
{ "error": { "code": "unknown_city", "message": "That city isn't covered yet. Cities: Accra, Kumasi, Takoradi, Tamale." } }
```

`code` is stable and meant for the app; `message` is a sentence a person can read. Status 400 for a bad query, 401 when sign-in is needed or has ended, 404 for something that isn't there or isn't public, 405 for a method the route doesn't have, 409 when it can't be done right now, 429 when asking too fast, 500 when something broke on our side (the details stay in our log, never in the answer).

Codes: `unknown_category`, `unknown_service`, `service_needs_category`, `unknown_city`, `unknown_sort`, `unknown_kind`, `bad_request`, `bad_json`, `invalid`, `not_found`, `rate_limited`, `server_error`, `unavailable`; signing in: `sign_in_required`, `code_wrong`, `code_expired`, `code_locked`; account: `confirm_needed`, `not_deleted`; sending: `concierge_only`, `ref_unknown`, `ref_used`.

A 429 can also come from Cloudflare itself, before the request reaches the site: plain text, not this JSON. The app should treat any 429 as "wait, then retry" and follow `Retry-After`, without reading the body.

## Protection

Every route goes through `route()` in `src/lib/api.ts`. New routes must too.

- **Limit per caller:** 120 requests a minute per IP address (`API_LIMIT`). Over it: status 429, code `rate_limited`, and `Retry-After: 60`. The app should wait and retry, not loop. Only a salted hash of the address is kept, in the same `RateLimit` table as the forms.
- **Input:** every value is checked against a known list (categories, cities, sorts, kinds, filter options) or a strict pattern (slugs, ids), search text is cut at 100 characters, `limit` is at most 60, and a query string over 2,000 characters is refused. Nothing from the query is ever put into SQL as text: the database is reached only through Prisma's parameters.
- **Public routes are read-only:** only GET exists on them.
- **No cookies:** a signed-in request is recognised only by its `Authorization` header, which a browser never adds by itself, so another website can't make a signed-in request on someone's behalf (no CSRF).
- **Other websites can't read it:** no `Access-Control-Allow-Origin` header is sent. The mobile apps don't need one. Don't add `*` later; if a web client on another domain ever needs the API, name that one origin.
- **Not indexed:** `X-Robots-Tag: noindex` on every answer and `/api/` is disallowed in robots.txt.
- **No secrets in the app:** these routes need no key. Never ship a secret inside an app: anything in an installed app can be read out of it.
- **What a response may hold** is decided by the `...Out` functions, which list fields one by one (never a whole database row), so a new column can't leak by accident.

### Signing in (`src/lib/app-auth.ts`)

- **Two tokens.** The access token lasts 30 minutes and goes in `Authorization: Bearer …` on every signed-in request. The refresh token lasts 60 days from its last use and is sent only to `/auth/refresh` and `/auth/sign-out`.
- **Only a hash of the refresh token is stored** (`AppSession.tokenHash`), so a copy of the database can't be used to sign in as anyone. The access token is signed with its own key (derived from `AUTH_SECRET`), so a website cookie isn't an app token, or the reverse.
- **Checked against the database on every request** (`appUser`): signing out, deleting the account or an ended session stops a token at once, not when it expires.
- **Tokens are never accepted in the address or a cookie**, only the header (addresses end up in logs).
- **Limits on signing in:** 10 code requests an hour per caller, 5 an hour per email address (shared with the website's sign-in page), 30 code checks per 15 minutes per caller, and each code works once, for 10 minutes, with 5 tries.
- **Nothing to learn by probing:** asking for a code answers the same whether or not an account exists; sign-out always answers the same.
- **`userRoute()`** wraps every signed-in route: 401 without a good token, `no-store` on the answer, and the handler is handed the person, so a route can only ever act on the caller's own records. **Never take a user id from the request.**
- **Sending (`src/lib/requests-server.ts`):** the API and the website's forms run the same functions, so a rule can't hold on one and be missing on the other. Sign-in takes the place of the website's "are you human" check, and the hourly limits are counted per account (20 contact reveals; 6 of each kind of request, review or message), so changing address doesn't reset them. The account a record belongs to comes from the token; a `userId` in the body is ignored.
- **In the app:** keep the refresh token in the device's secure storage (Keychain, Keystore; with Expo, SecureStore), never in plain storage, logs or analytics.
- Changing `AUTH_SECRET` signs every app out (they sign in again); nothing is lost.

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
- `reviews[]`: approved reviews, newest first: `name`, `rating`, `body` (may be empty when tags were chosen), `tags[]` (labels, #219), `date`, `response`
- `items[]`: items for sale, cover photo only

An old address of a renamed business still answers.

### `GET /api/v1/listings/{slug}/items/{id}`
`item` in full (`images[]`, `about`, `facts[]`), `tips[]` ("before you pay") and its `seller` as a card.

### `GET /api/v1/items?kind={kind}`
Items of one kind from every seller. `kind` is required. Also `q`, `city`, `verified=true`, `priceMin`, `priceMax`, `sort` (the kind's `sorts`; default `newest`), `f.<key>` (the kind's questions), `page`, `limit`.

Returns `kind`, `results[]` (each with its `seller`), `paging` and `filters`.

### `GET /api/v1/review-tags`
`tags[]`: `key` and `label` of the quick tags a review can carry ("On time", "Fair price"…). Send keys, show labels. New tags are only ever added at the end.

### `GET /api/v1/emergency`
`contacts[]`: only numbers the team has verified, each with `source`, `sourceUrl` and `verifiedAt`. `providers[]`: private providers in the Emergency category. `city` narrows both; nationwide numbers are always included.

Grouping (#231), the same as the website's Emergency page: `categories[]` lists the categories in page order, each `{ key, label, line, services[] }` with services `{ value, label, hint }` (every service, including those with no numbers yet). Each contact has `category` (a category `key`, or `other` for a number not filed under one) and its `service` is one of the `value`s; each provider has `services[]` (`{ slug, label }`), and a provider belongs under every service whose `value` matches one of its `slug`s.

### Signing in

**`POST /api/v1/auth/code`**, body `{ "email" }`: emails a 6-digit code. Answers `{ sent: true, email }`.

**`POST /api/v1/auth/verify`**, body `{ "email", "code", "device"? }`: checks the code and makes the account if it's new. Answers `{ accessToken, expiresIn, refreshToken, tokenType: "Bearer", user }`. Errors: `code_wrong` (the message says how many tries are left), `code_expired`, `code_locked` (ask for a new code).

**`POST /api/v1/auth/refresh`**, body `{ "refreshToken" }`: answers `{ accessToken, expiresIn, tokenType }`. 401 means the session has ended: show the sign-in screen. The refresh token itself stays the same.

**`POST /api/v1/auth/sign-out`**, with the access token in the header or `{ "refreshToken" }` in the body: signs this device out. Other devices and the website stay signed in.

How the app uses them: on a 401 `sign_in_required` from any route, refresh once and repeat the request; if the refresh is refused, show the sign-in screen.

**`POST /api/v1/auth/google`** (#229), body `{ "idToken", "device"? }`: the ID token the phone got from Google's own sign-in (on Android and iOS, with the website's client ID as the "web client ID"). Checked against Google's keys: issuer, audience (the website's `GOOGLE_CLIENT_ID` or one of `GOOGLE_APP_CLIENT_IDS`), expiry and a verified email; each token works once. Makes the account if it's new, or uses the one with that email (the same account as the email code and the website's Google sign-in). Answers like `/auth/verify`. Errors: `google_refused` (401: try again or use email), `unavailable` (503: Google sign-in is off on this server), `invalid` (no token).

### The account (signed in)

**`GET /api/v1/me`**: `{ user }` with `email`, `name`, `phone`, `createdAt`, `conciergeMember`.

**`PATCH /api/v1/me`**, body `{ "name"?, "phone"? }`: a field left out stays as it is; `""` clears it. The email address can't be changed.

**`DELETE /api/v1/me`**, body `{ "confirm": "DELETE" }`: deletes the account for good, as on the website (saved businesses go; requests already sent stay with the team, unlinked). 409 `not_deleted` when a running membership couldn't be cancelled first: nothing was deleted.

### Saved businesses (signed in)

**`GET /api/v1/me/saved`**: `{ results[] }`, cards, newest first; only businesses still listed.

**`PUT /api/v1/me/saved/{slug}`** saves, **`DELETE /api/v1/me/saved/{slug}`** unsaves. Both answer `{ slug, saved }` and are safe to repeat. 404 when the business isn't listed.

### Contacting a business and sending requests (signed in)

Each answers 201 with a reference code. In the bodies, `name`, `phone` and `email` default to the account's.

**`POST /api/v1/listings/{slug}/contact`** (no body): `{ ref, contact: { phone, whatsapp, email }, disclaimer }`. Show the disclaimer, and tell the person to quote the `PLG-…` reference. Asking again within a day gives the same reference. 409 `concierge_only` when `listing.contact` is `concierge`: offer a concierge request instead.

**`POST /api/v1/listings/{slug}/requests`**, body `{ "message" (10+ characters), "city", "name"?, "phone"?, "email"? }` plus where and when: `serviceMode` (`my_place`, `their_place`, `elsewhere`, `remote`), `area`, `areaOther`, `landmark`, `meetingPlace` (needed for `elsewhere`), `preferredDate` (`YYYY-MM-DD`), `timeOfDay`. Answers `{ ref }`.

**`POST /api/v1/concierge-requests`**, body `{ "category", "city", "details", "when", "service"?, "listing"? (a business's slug), "name"?, "phone"?, "email"? }` plus the same where and when. Answers `{ ref }` (`CNC-…`).

**`POST /api/v1/listings/{slug}/reviews`**, body `{ "ref", "rating" (1 to 5), "body"?, "tags"? (keys from `GET /review-tags`), "name"? }`. Without tags, `body` needs 20+ characters; with at least one tag it is optional (#219). `ref` is the reference from contacting that business; one review per reference. Answers `{ ref, status: "awaiting_approval" }`. Errors: `ref_unknown`, `ref_used` (409).

**`POST /api/v1/contact-messages`**, body `{ "topic", "message", … }`: a message to the team. Answers `{ ref }` (`MSG-…`).

The fixed choices (`serviceModes`, `timesOfDay`, `contactTopics`) are in `forms` of `GET /api/v1/categories`.

### Settings, notifications and your data (signed in, #227)

**`GET /api/v1/me/settings`**: `{ settings }` with `city` (one of the cities in `GET /categories`, or `null` for every city), `interests` (category keys) and `notifications`: `{ kinds: { replies, deals, followUps, newInCity, news, leads, reviews, stock }, quiet: { on, from, until } }`. Kinds are true or false; quiet hours are Ghana time (`"22:00"` to `"07:00"` by default) and may cross midnight. `leads`, `reviews` and `stock` only ever reach business owners.

**`PATCH /api/v1/me/settings`**, body with any of `city`, `interests`, `notifications` (only the kinds or quiet-hour fields to change). Answers `{ settings }`. 400 `invalid` for an unknown city, category or kind, or a time not written `HH:MM`.

**`POST /api/v1/me/devices`**, body `{ "token": "ExponentPushToken[…]", "platform": "ios" | "android" }`: this phone gets the person's push notifications. Send it after every sign-in and when the token changes; a token signed in to another account moves to this one. **`DELETE /api/v1/me/devices`**, body `{ "token" }`: call it when signing out.

Pushes come through Expo's push service with `data.url`: an app path (`/requests`, `/leads`, `/listing/{slug}`…) to open, or a full `https://` address (a quote or deal page) to open in the browser. They go alongside emails, never instead of them, and only for kinds switched on. During quiet hours they wait and are sent within the hour after quiet hours end.

**`POST /api/v1/me/export`**: emails the account's own address a copy of what The Plug holds about them, as a JSON file. Answers `{ sent: true, email }`; 429 `limited` when asked for in the last 24 hours, 503 `not_sent` when the email couldn't go (try later).

### My requests and payments (signed in)

**`GET /api/v1/me/requests`**: `{ results[] }`, newest first: `ref`, `kind` (`concierge`, `request`, `contact`), `title`, `detail`, `status`, `tone` (`progress`, `ok`, `neutral`), `date`, `listingSlug`, `url`.

**`GET /api/v1/me/prompts`** (#219): what to ask the person about, newest contact first: `{ results[] }` with `ref`, `ask` (`went_ahead`: "Did you go ahead with them?", for contacts 3 to 30 days old with no answer, or "not yet" a week ago; `review`: "How was it?", for contacts they went ahead with and haven't reviewed), `contactedAt` and `listing` (a card). Example businesses never appear. Show one at a time.

**`POST /api/v1/me/prompts/{ref}`**, body `{ "answer": "yes" | "talking" | "no" | "hide", "description"?, "value"? }`. `yes` needs what the deal was for and the price agreed in cedis, and records the deal exactly as the follow-up email's page does (the business confirms it before any fee is due); it also stops the follow-up emails. `talking` asks again in a week, `no` and `hide` stop asking. Errors: `invalid` (422), `already_answered` (409), `not_found`.

**`GET /api/v1/me/payments`**: The Plug's own fees on the person's concierge requests: `ref`, `status` (`due`, `paid`), `amount`, `description`, `businessName`, `date`, `payUrl` (open in the browser to pay; null once paid).

Not in the API, on purpose: paying, the concierge membership, deal and quote pages. They run through Paystack on the website; the app opens the link. Before selling the membership inside the apps, check Apple's and Google's rules on in-app purchases.

### Business mode (signed in, owners only, #221)

For people who own a business on The Plug. The business always comes from the signed-in person, never from the request. Someone without a business gets **404 `not_an_owner`** on every route here, which the app reads as "no business mode". A customer's phone number or email is never in these answers: leads and deals carry a name only. Owner actions that are refused answer **422 `invalid`** with `message` and, when it's about one input, `field`.

**`GET /api/v1/business`**: the business and its Today screen.
- `business`: `name`, `slug`, `image`, `status`, `statusLabel`, `verified`, `live`, `availability { value, label, short }`, `completeness { percent, next { key, label, hint } | null }`, `listingFee` (a sentence), `onboarding { done, total, steps }`, `prices`, `items`, `sells[]` (the kinds of item it sells: `key`, `one`, `many`; empty for a business that sells none), `url`, and `links` (`dashboard`, `page`, `prices`, `fees`, `settings`: website pages the app opens).
- `month`: `label`, `deals` (money), `change` (% on last month, or null), `previousLabel`, `bars[]` (six months, `label` and `pesewas`).
- `last30`: `views`, `viewsChange`, `leads`, `deals`.
- `badges`: `newLeads`, `feesDue`, `toConfirm`.
- `needs`: `toConfirm[]` (deals, as below), `newLeads { count, names, oldestAt }`, `stillForSale { count, items[] }` (up to three items, as below), `feesDue { count, total, first }`.

**`POST /api/v1/business/availability`**, body `{ "availability": "available" | "limited" | "unavailable" }`: shown on the listing at once.

**`GET /api/v1/business/leads`**: `{ results[] }`, newest first: `id`, `ref`, `via` (`contact`, `request`, `concierge`), `name`, `summary`, `when`, `createdAt`, `state` (`new`, `replied`, `quoted`, `closed`, `deal`), `stateLabel`, `canQuote` (the customer left an email), `canRecord`, `canSetState`, `quote` (`id`, `status`, `price`, `validUntil`, …) and `deal` (`value`, `customerStatus`, `businessStatus`).

**`POST /api/v1/business/leads/{id}/state`**, body `{ "state": "new" | "replied" | "closed" }`.

**`POST /api/v1/business/leads/{id}/quote`**, body `{ "description", "value" (cedis), "days": 7 | 14 | 30, "details"? }`: emails the customer a link to accept or decline; replaces an open quote on the lead. **`POST /api/v1/business/quotes/{id}/withdraw`** withdraws an open one.

**`POST /api/v1/business/leads/{id}/deal`**, body `{ "description", "value" (cedis) }`: records a deal already agreed. Answers `{ ok, fee, thanked }` (`thanked`: the customer was emailed to confirm).

**`GET /api/v1/business/deals`**: `{ results[] }`, deals waiting for the business first: `id`, `kind`, `source`, `ref`, `description`, `value`, `customerName` (first name), `customerStatus`, `businessStatus`, `contactedAt`, `createdAt`, `rate { basisPoints, label }`, `feeWouldBe`, and `fee` (`amount`, `status`, `overdue`, `dueBy`, `paidAt`, `payUrl` while due).

**`POST /api/v1/business/deals/{id}/answer`**, body `{ "response": "confirmed" | "disputed", "note"? }`: for a deal the customer reported. Confirming makes the fee due and emails its pay link; disputing needs a note and goes to the team.

**`GET /api/v1/business/reviews`**: `{ summary { count, average, spread[] (stars, count), tags[] (key, label, count, most chosen first) }, results[] }`; approved reviews only.

#### Stock (#224)

For every business that sells items: cars, phones, furniture and any kind added later. The app builds its forms from `kinds`, exactly as the website does, so a new kind of item needs no app update.

**`GET /api/v1/business/items`**: `{ kinds[], counts, max, items[], importUrl }`.
- `kinds[]`: `key`, `one`, `many`, `title`, `fields[]` (`key`, `label`, `kind`: `choice` | `multi` | `yesno` | `number` | `text`, `required`, `quick` (asked when adding quickly), `options` for choices, `unit`/`min`/`max` for numbers, `max` for text, `yes` for yes/no, `hint`), `shots[]` (the guided photos in order; the first is the cover), `photoHint`, `maxPhotos` (12), `goodPhotos` (5).
- `counts`: `all`, `shown`, `arriving`, `sold`, `hidden`, `stillForSale`. `max`: items a business may have (300).
- `items[]`, newest first, sold and hidden ones too: `id`, `kind`, `title`, `specs[]`, `status` (`shown`, `arriving`, `sold`, `hidden`), `statusLabel`, `arrivesOn` (`YYYY-MM-DD` or null), `price`, `was` (money or null), `details` (answers by field key), `about`, `photos[] { path, url }`, `image`, `stillForSale` (waiting for an answer), `createdAt`, `url` (its public page while shown or arriving, else null).
- `importUrl`: the website page where a seller uploads a spreadsheet (the app links to it).

**`POST /api/v1/business/items`**: adds an item. Body: `{ "kind"` (when the business sells more than one), `"price"` (cedis), `"was"?`, `"about"?`, `"images": [path…]`, `"status"`, `"arrivesOn"?`, `"details": { … } }`. The required fields must be answered; the rest can wait. Answers `{ ok, id, item }`.

**`GET`, `PATCH`, `DELETE /api/v1/business/items/{id}`**: one item; save the whole item (same body; this also answers "Still for sale?"); delete it.

**`POST /api/v1/business/items/{id}/status`**, body `{ "status": "shown" | "arriving" | "sold" | "hidden", "arrivesOn"?: "YYYY-MM-DD" }`.

**`POST /api/v1/business/items/{id}/copy`**: a new item with the same details, price and words, **without photos** and hidden until it has them. Answers `{ ok, id, item }`.

**`POST /api/v1/business/items/{id}/still`**, body `{ "answer": "yes" | "sold" }`: the answer to "Still for sale?". Items on show and unchanged for 30 days are asked about once (by email and in `needs.stillForSale`); still unanswered 14 days later, they're hidden, never deleted.

**`POST /api/v1/business/photos`**: `multipart/form-data` with up to 12 `files` (JPG, PNG or WebP, 6 MB each; shrink them on the phone first, to about 1600 px). Answers `{ ok, photos[] { path, url } }`: show `url`, send `path` back in an item's `images`. Limited to 30 uploads an hour per business, shared with the website.

Editing the page and prices, the spreadsheet import, paying fees and the listing fee, and settings other than availability stay on the website for now (`business.links`).

## For developers

- Code: routes in `src/app/api/v1/`, shapes in `src/lib/api.ts`. New fields go in the `...Out` functions there.
- Tests: `tests/e2e/api.test.ts` (public routes) and `tests/e2e/api-account.test.ts` (signing in, account, saved) and `tests/e2e/api-requests.test.ts` (contact, requests, reviews, my requests) and `tests/e2e/api-business.test.ts` (business mode).
- Rules shared with the website's own actions live in `src/lib/account-server.ts` (deleting an account, saving a business) and `src/lib/owner-server.ts` (a business's leads, quotes, deals and availability), so they're written once. Business-mode shapes are in `src/lib/api-business.ts`.
- The middleware skips `/api/`, so these routes carry the fixed security headers from `next.config.ts`.
- The limit in the code costs one small database write per request. A Cloudflare rate limiting rule, `API v1 limit` (URI path starts with `/api/v1/`, per IP, Block; added 2026-12-08), stops a flood at the edge, before it reaches the Worker or the database. It is the one rule the Free plan allows, and it covers staging too (same domain).
