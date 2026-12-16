# The Plug Africa — Project Brief for Claude Code

Owner: Bilson (Group BD, Accra, Ghana). Goal: a durable, passive-income business that serves international clients and expats. Working name and domain: **The Plug Africa**, **theplugafrica.org** (registered at Namecheap, 2026-11-09; the .com was not used).

Status legend used below: **[Decided]** the owner chose it. **[Proposed]** my suggestion, not yet approved. **[Open]** unresolved or unverified.

---

## 1. What we are building

A one-stop platform and directory that connects people to verified businesses and services across Africa. It targets people who have a need and do not know where to turn: expats, returnees, investors, researchers, businesses, young and old.

**[Decided] Operating model**
- Self-service and **non-custodial**. The Plug never handles anyone's money.
- Every business is uploaded with its credentials and accreditations, a rating, and a comments section.
- Contact between customer and business is direct. A disclaimer shows when someone contacts a business.
- **Special Service** is the only tab where The Plug involves itself: concierge, mediation and follow-up. It is paid.
- The Plug must be able to tell a business that an enquiry came from The Plug, so commercial collections (commission) can be clarified.
- At the start, the team enters the data. Later, businesses pay to be listed.
- **[Decided]** Masked-contact routing and similar tools will be added where needed. The owner called this very important.
- Being a startup, we cannot dictate terms at first. We connect, watch how business goes, then follow up.

## 2. Categories (tabs)

**[Decided] Owner's priorities:** Entertainment, Special Services (including car services), Investments (NGOs fall here), Emergency contacts, Rentals, Education, and Human Resources (added later as "very important").

| Category | Notes |
|---|---|
| Jobs & HR | Recruiters, employers, talent, payroll, relocation support |
| Rentals | Homes and stays from verified owners |
| Education | Schools, tutors, training |
| Entertainment | Events, nightlife, dining, culture |
| Special Services | Car services, trades, personal concierge, mediation (paid, hands-on) |
| Invest & NGOs | Opportunities and impact organisations |
| Emergency | Police, fire, ambulance, embassies, hospitals per city |
| Classifieds | Affordable items: electronics, clothes, cars |

Food and professional services were in the original pitch and fold into the above (Entertainment, Special Services).

**[Proposed] Phasing**
1. Phase 1: Classifieds, Rentals, Entertainment, Education.
2. Phase 2: HR, Special Services.
3. Phase 3: Emergency, NGOs, Investment.
This sequencing is from the partner deck. The owner's stated priority list is broader, so confirm before locking.

## 3. Revenue model

**[Proposed in deck, not finalised]** listing fees and featured placement, business subscriptions, pay-per-lead, affiliate commissions, concierge fees (Special Service), and commission on introductions through The Plug. No pricing is set. Do not invent numbers in the product; use placeholders.

## 4. Trust, legal and risk

- Verified, rated listings with credentials. Comments and ratings on every listing.
- Disclaimer shown before direct contact: The Plug is a directory, does not handle payments or guarantee outcomes, and users should verify credentials.
- Key risks to design for: **disintermediation/leakage** (parties move off-platform after the intro), fake listings, review abuse, liability for outcomes. Masked contact routing (Twilio-style) and recorded introductions address leakage.
- **[Open]** Emergency numbers: only 112 appears in the prototype and it is not verified per country. Verified numbers per city must be sourced before launch. **Built (#11):** Admin › Emergency holds the numbers; only verified ones (with a source) are public. The numbers themselves still have to be sourced and entered.
- **[Open]** Data protection and consumer-law review for Ghana and each launch country.

## 5. Brand

**Name:** The Plug Africa (chosen after "Bills Plug" / "The Plug" had naming conflicts).
**Near-collisions to be aware of:** plugzafrica.com (Ghana entertainment/events brand) and plugafrica.co.za (pan-African deals). Test saying both names aloud to check for confusion.

**[Decided] Logo: "Linked Mark" (concept #4), the ORIGINAL flat version. Do NOT use the "enhanced" version.**
Two interlocked rounded rings, navy and gold. Core geometry (viewBox about 0 0 210 160):
```
<rect x="20" y="40" width="80" height="68" rx="34" fill="none" stroke="#14173A" stroke-width="9"/>
<rect x="96" y="40" width="80" height="68" rx="34" fill="none" stroke="#B4913F" stroke-width="9"/>
```
Original source: `/home/claude/logo/v2/c4_link.svg` and lockup `c4_lockup.svg` (wordmark "THE PLUG" in a bold serif, "AFRICA" spaced sans in gold, a thin vertical divider). On dark backgrounds the prototype uses cream `#F3EEDF` and light gold `#D9BE7A` for the two rings.

**Palette (brand core):** Navy `#14173A`, Gold `#B4913F`, Cream `#FAF7F0`, line `#E4DDCB`, muted `#6E7180`.
**Dark-site palette used in the prototype:** bg `#0A0C21`, bg2 `#10133A`, card `#15184A`, line `#2A2E5E`, fg `#F3EEDF`, light gold `#D9BE7A`, ember `#C8501F`, ok-green `#7FD1A0`.
**Type in the prototype:** Fraunces (display, light weight, italic for emphasis words) and Inter (body). The earlier website used Lora and Work Sans. The owner disliked that first UI.

Voice: calm, plain, trustworthy, a little hospitality. Avoid hype and invented statistics.

## 6. Website — current state

The owner disliked the first website UI and asked for premium, animated, human-feeling design. We produced five homepage directions on a design canvas (A Editorial Luxury, B Search-First Marketplace, **C Dark Concierge**, D Clean Trust Platform, E Afro-Modern Bold). **[Decided] The owner chose C** to try first, then asked for animation, then for real human and business photos.

**Deliverables (published as private Claude artifacts; owner-only until shared):**
- Design canvas with the five directions.
- Working site, direction C, calmer: `/home/claude/site/c_site.html`.
- Animated version of C: `/home/claude/site/c_anim.html` (the current best). The earlier plain v1 is `/home/claude/site/index.html` (disliked, superseded).

**Features of the animated prototype (front-end only, single HTML file):**
- Hero with aurora background, word-by-word headline reveal, rotating "Find ..." phrase, hero search (what + city), quick chips, count-up stats.
- Marquee of the eight categories; bento category grid with cursor spotlight and tilt; clicking a category filters the directory.
- Directory: category chips, search, city filter, sort, 17 clearly-labelled **example** listings with verified badge, rating, price, credentials, sample reviews.
- Listing detail sheet with disclaimer; "Contact via The Plug" generates a reference code (demo of recorded introduction); "Ask a concierge to mediate" pre-fills the concierge form.
- Concierge request form (success state with reference code), trust section, emergency block (112 only), business waitlist form.
- Mobile nav, scroll progress bar, magnetic buttons, spring modal, `prefers-reduced-motion` support.
- Animation library: Motion (`motion@11.11.13` from jsDelivr, the engine behind Framer Motion). 21st.dev components were **not** used: they are React/Tailwind and the build environment could not fetch them. Effects were recreated by hand.

**Nothing is wired to a backend.** Forms, waitlist, reference codes, listings and reviews are all demo data in JavaScript.

**Next UI work the owner wants:** real photography (human portraits, business and city images). Photos must be supplied by the owner or licensed; the build environment cannot download images. Plan: hero imagery, category card images, directory card photos, listing sheet images, and a "Stories" strip of real people with quotes (example text until real testimonials exist), with the same animation treatment.

### 6a. Rebuild (Next.js, this repo) — 2026-11-04

- **[Decided] Direction D "Marketplace" is the chosen design.** The owner rejected the dark/editorial directions A–C (Cinematic, Editorial, Stories). D and E were built after studying Airbnb, Thumbtack, Fresha, TaskRabbit, Checkatrade, GetYourGuide, InterNations, Quintessentially, Jiji and Meqasa. The owner "loved both D and E" and chose D.
- D pattern: white, airy page; a rounded photo hero that cross-fades between categories, with a white search card on top; trust chips beside the search; icon category tabs that swap photo tiles; example listing rows; a quiet navy concierge band; a floating "Ask a concierge" button.
- Type: headings in **Plus Jakarta Sans** (bold). Fraunces is kept only for the logo wordmark. Body text is Inter. The brand palette is unchanged.
- Motion: quick and subtle (fade-ups, sliding tab underline, hover lift), following Emil Kowalski's rules (skills in `C:\Projects\grc-deal-flow\.agents\skills\`).
- Photos: Unsplash (free licence), each one matching its subject, credited in `public/images/CREDITS.md`. **Never use Pinterest** (re-shared, unlicensed).
- **UI consistency rules (the owner asked for this explicitly; don't break them):**
  - Design values live in one place: CSS tokens in `src/app/globals.css` (`@theme`) and scripted-motion values in `src/lib/motion.ts`. Don't hard-code durations, curves, shadows, radii or hex colours in components.
  - Use the kit in `src/components/ui/`: `Button`/`LinkButton` (cva variants: primary, secondary, gold, light, outlineLight, ghost; sizes sm 40px, md 48px, lg 56px), `Select` (Base UI; variants field, pill, bare; no native `<select>`), `Switch`, `ChipGroup` (single-select filters with a sliding highlight), `Sheet` (the only dialog: bottom sheet on phones, centred card on desktop). Form fields are in `src/components/market/Form.tsx`.
  - Motion: enter with EASE.out, move on screen with EASE.inOut, exits faster than entries, one SPRING for indicators, a STAGGER of 0.05. Every card image uses the `.media-zoom` hover. Pressables use `.press`. Respect reduced motion.
  - Radii: pills for controls; `rounded-card`/`rounded-field` 16px; `rounded-panel` 24px; `rounded-hero` 28px. Shadows: `shadow-card`, `shadow-pop`, `shadow-float`, `shadow-header`.
### 6c. Collaboration rules (decided 2026-11-04; full text in CONTRIBUTING.md)

- **[Decided]** Every change starts from a GitHub Issue → `feature/<issue#>-<slug>` branch off `develop` → PR into `develop` with the template and `Closes #N` → CI green → **the owner reviews and merges**. Releases are a PR `develop` → `main` that the owner merges, then a tag and a CHANGELOG entry.
- Claude never merges or pushes directly to `develop` or `main`, and adds no co-author or attribution trailers.
- The backlog lives in GitHub Issues with labels (`type:*`, `area:*`, `priority:*`, `needs-decision`), phase milestones and a project board.
- The repo is private on GitHub Free, so branch protection isn't available; the rules are conventions, checked by CI (`.github/workflows/ci.yml`).

### 6d. Hosting stack (decided by the owner on 2026-11-05)

- **[Decided]** **Supabase** for the database and photo storage (Ireland, eu-west-1). **Cloudflare** hosts the Next.js app on Workers via `@opennextjs/cloudflare`, and serves DNS. **theplugafrica.org** is registered at **Namecheap** (decided 2026-11-09, replacing the planned ThePlugAfrica.com), with its nameservers pointed to Cloudflare; production on the apex, `www` redirecting, staging on `staging.theplugafrica.org`. Steps: `docs/DEPLOY.md` Part G. This replaces the earlier Vercel + Neon + Vercel Blob proposal.
- Costs: Cloudflare Workers Paid (about $5/month; active since 2026-11-09). Supabase Free is fine for staging, but **production must be on Supabase Pro (about $25/month)** because free projects pause after a week of inactivity.
- What the Workers runtime means for the code (issues #3 and #4): photo uploads and the photo library move to Supabase Storage (no local disk); the Prisma connection must work on Workers; `next/image` needs a Cloudflare- or Supabase-compatible loader.
- Accounts are created by the owner (Claude can't create accounts). Secrets go into Cloudflare/Supabase settings, never into chat or the repo.
- **[Decided 2026-11-05] Whose accounts:** the site is hosted on **Kenneth's** Cloudflare and Supabase accounts. The developer is **Reginald** (GitHub `Onfroy666999`, which owns the repo); he works through membership of Kenneth's accounts. This computer's Wrangler is signed in to Reginald's own Cloudflare account for other projects: never deploy from it and never log it out.
- **[Decided 2026-11-05] How it deploys:** Cloudflare **Workers Builds** (Git integration) in Kenneth's account builds from the GitHub repo. Two Workers: `theplugafrica-staging` from `develop` and `theplugafrica` from `main`, using the environments in `wrangler.jsonc`. No Cloudflare token is stored in GitHub. Step-by-step setup: `docs/DEPLOY.md`.
- **[Decided 2026-11-09] Domain and email:** the site is live on **theplugafrica.org** (Namecheap, DNS on Cloudflare; www redirects; staging on `staging.theplugafrica.org`). Email is all free: **Resend** sends the website's own emails (`EMAIL_FROM` = hello@); **Cloudflare Email Routing** forwards `hello@theplugafrica.org` to Kenneth's Gmail, and Gmail "Send mail as" replies as hello@ through Resend's SMTP. (Zoho's free plan wasn't offered.) Owner's step-by-step: the Claude doc "Connecting theplugafrica.org: step-by-step guide"; technical summary: `docs/DEPLOY.md` Part G.
- Bundle size measured 2026-11-05: **about 2.4 MiB gzipped**, under the free plan's 3 MiB limit (it was 3.1 MiB until the share card became a fixed image, which removed `next/og`). Most of it is the Next.js runtime, our pages, Prisma's query engine, Motion and Base UI. Keep an eye on it: avoid `next/og` and other heavy server-side libraries. Workers Paid has been active since 2026-11-09 (the free plan allowed only 10 ms CPU per request, which caused error 1102).

### 6b. Admin and backend (feature/admin, 2026-11-04)

- **Admin user:** the owner, Kenneth Ato Bilson-Ogoe. Sign in at `/admin/login`. The account is seeded from `.env` (`ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD`; the file is gitignored). Change the password with `npm run admin:password`.
- **Team accounts (#18):** roles are Owner (everything, including deleting, the team and the activity log), Editor (adds and edits, uploads photos, works the inboxes; can't delete or manage the team) and Viewer (read only); defined in `src/lib/roles.ts`. Every admin action checks the role on the server with `requireAdmin(permission)`; screens hide what a role can't use (`useCan`). Owners invite people at `/admin/team`: the single-use link (7 days, only its hash stored) is emailed when email is on and can always be copied to send by WhatsApp. There's no self-service "forgot password": an owner sends a password link, and setting a new password signs out every other session. The team always keeps at least one owner. `/admin/activity` lists who changed what (`src/lib/audit.ts`; call `audit()` in any new admin action).
- **Stack:** Prisma 6 + **PostgreSQL** (issue #2). Locally the database runs in Docker (`docker-compose.yml`, host port **5433**, because 5432 belongs to another local project). Staging and production use **Supabase** Postgres in **Ireland (eu-west-1)** (confirmed in the dashboard 2026-12-07; earlier notes said London) (pooled URL on port 6543 with `?pgbouncer=true` as `DATABASE_URL`, direct URL on 5432 as `DIRECT_URL`). Schema changes go through migrations in `prisma/migrations` (`npm run db:migrate -- --name <change>`); deploys run `npm run db:deploy`. `DATABASE_URL` is the pooled URL and `DIRECT_URL` the direct one (they are the same locally). Sessions are signed JWT cookies (jose, `AUTH_SECRET`), checked in `src/middleware.ts` and again by `requireAdmin()` in every admin page and action. Passwords use bcrypt; sign-in is throttled to 5 attempts per 15 minutes.
- **Reviews (#14) and emergency numbers (#11):** reviews need a PLG-/CNC- reference for that business, one per code, and appear only after approval in Admin › Reviews; ratings are recalculated from approved reviews. Emergency numbers live in Admin › Emergency and are public only once verified with a source.
- **Admin tools (#67):** inboxes have status/month filters, search, pages of 50 and owner-only delete; concierge requests can be assigned ("Handled by"); owners download any inbox as CSV (`/admin/export/<kind>`, filters shared with the page through `src/lib/inbox.ts`); "My account" changes your own name and password; waitlist entries can become a business ("Create business from this").
- **Visitor accounts (#82):** visitors sign in at `/account/sign-in` with a 6-digit emailed code (no passwords; `src/lib/users.ts`, `src/app/account/`). Cookie `plug_user`, signed with a key derived from `AUTH_SECRET` that differs from the admin's; `plug_signed_in=1` is a harmless hint for the header and hearts. `/account` lists their requests (linked by account or by the verified email), saved businesses (the heart), details, sign out and delete. Admin › Users is read-only. **[Decided 2026-11-09] Next:** Concierge membership at **$8/month**, shown with its cedi equivalent and charged in cedis through **Paystack** (#83); concierge fees of **10% from the customer and 10% from the business**, collected by Paystack pay links that the site emails (#84). The member's side of the fee is a setting (default 10%).
- **Sign-in and account (#136, decided 2026-11-29):** sign-in layout C, account layout E (mockups: Claude canvas "The Plug Africa: sign-in and account options"). **Google sign-in** (`src/lib/google.ts`, `/account/google` and `/account/google/callback`): OAuth 2.0 + PKCE by hand, ID token verified with jose against Google's keys, only `email_verified` addresses; one account per email (`User.googleSub`, `User.lastSignInWith`). Off until `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` are runtime secrets. Account pages live in `src/app/account/(member)/` inside `AccountShell` (`src/components/account/`): the same frame is meant for the business dashboard, with its own sections.
- **Concierge membership (#83):** `/membership`, $8/month, charged in cedis by Paystack (plan price read from Paystack). `src/lib/paystack.ts`, `src/lib/membership.ts`, `src/lib/membership-plan.ts` (`BENEFITS` is the one list to edit; it's the proposed set until Kenneth confirms). Webhook `/api/paystack/webhook` (HMAC-SHA512 signature). Off until `PAYSTACK_SECRET_KEY` and `PAYSTACK_PLAN_CODE` are runtime secrets. With Cloudflare Access on, the webhook path needs a Bypass application (DEPLOY.md). Members' concierge requests carry `fromMember`.
- **Concierge fees (#84):** 10% from the customer and 10% from the business (`src/lib/fees.ts`: `CONCIERGE_FEE_PERCENT`, `MEMBER_FEE_PERCENT`). The admin records a deal on a concierge request (`/admin/fees/new?request=`); each side gets a `/pay/<token>` link (no account needed), paid through Paystack in cedis and confirmed on return and by webhook (`metadata.purpose = concierge_fee`). Admin › Fees tracks due, overdue and paid; owners waive, cancel and export. A request with a deal can't be deleted.
- **Lawyers, contact through the concierge only (#132, decided 2026-11-27):** Business stays concierge-led, with one listings service, **Lawyers & law firms** (`listingServices` in `src/lib/directory.ts`; `listsBusinesses()` decides listing vs concierge per service). Any business can be set to **Contact through the concierge only** (`Business.mediated`, on by default in Business): the site never shows its phone/WhatsApp/email, `createEnquiry` and `sendBusinessRequest` refuse it, and its page offers only "Request through The Plug" (a concierge request linked to the business; the alert names it and its availability). This is the exception to direct contact in section 1. `Business.availability`: available | limited | unavailable (`src/lib/availability.ts`).
- **Business onboarding (#154, decided 2026-11-29 to 2026-12-02):** waitlist (email required) → email with steps + `/business/start/<onboardToken>` → owner signs in with that email (Google or code) → `startOnboarding` creates a draft Business with `ownerId` and five team checks (credentials) → **documents are emailed to hello@ and never stored** (`documentsSentAt` only) → business agreement signed on the site (`src/lib/agreement.ts`: one text for the page, the signature and its SHA-256; typed name, time, IP, user agent, version) → summary email → owner writes the listing and uploads photos (`/business/listing`, `storePhotos` shared with the admin) → submit = `in_review` (public) → team marks checks + Verified → owner emailed once (`tellOwnerIfVerified`). Owner pages: `src/app/business/(owner)/` in `AccountShell`. One owner per business.
- **Business dashboard (#156, mockup G, decided 2026-12-01):** `/business` becomes the dashboard once the listing is In review or Verified: Overview, Leads & requests, Deals & sales, Fees & payments, Reviews (`src/lib/business-dashboard.ts`; `src/app/business/(owner)/`). **Never select or show a customer's phone or email to a business.** Leads are enquiries (plus concierge requests linked to the business); `Enquiry.businessState` new | replied | closed, a deal shows as "Deal done". The business records direct deals itself (`recordOwnDeal`: `ConciergeDeal.recordedByBusiness`, only the business pays, the customer confirms via `sendDealThanks`). **Listing fee:** `ListingSubscription` per business, Paystack plan `PAYSTACK_LISTING_PLAN_CODE` (price read from Paystack, never hard-coded), from Verified; `src/lib/listing-fee.ts`, webhook routes listing-plan events there. **View as:** `viewAsBusiness` sets cookie `plug_view_as`; `requireOwner` returns `viewer` (an admin) and pages hide every form.
- **Pay through The Plug (#167, C):** `src/lib/split-payments.ts`. **Off** unless `SPLIT_PAYMENTS=on` (runtime var, set only after the lawyer's sign-off) **and** `Business.splitEnabled` (admin switch). Business payout account → Paystack subaccount (`payoutSubaccount`, `payoutLabel` = provider + last 4 digits; **never store the account number**), payout terms in `src/lib/payout-terms.ts` (draft for legal review, version recorded). Customer pays a confirmed direct deal on `/deal/<token>` (`initializeCharge` with `subaccount`, `transaction_charge` = The Plug's due fee, `bearer: "subaccount"`); `confirmDealPayment` (return page + webhook `metadata.purpose = deal_payment`) sets `paidViaPlugAt` and marks the business fee paid `paidVia: "split"`. The Plug never holds the business's share.
- **Views, settings, sidebar (#171):** `ListingViewDay` (one per visitor per business per day via a `hit()` key with the date; bots, owner and admins skipped) counted by `ViewBeacon` → `POST /api/listing-view` (`src/lib/listing-views.ts`). Business Settings at `/business/settings`: `availability`, `requestEmail`, `alertEmail`; **send business emails through `requestEmailOf` / `alertEmailOf`** (`src/lib/business-emails.ts`), never `owner.email` directly. `AccountShell` is a full-height sticky sidebar on desktop (`AccountNavItem.group` adds a heading). **Masked contact routing is on hold** until Reginald has spoken with Kenneth (provider and scope).
- **Prices, details, practical info (#175):** `PriceItem` (group, unit fixed|from|hour|day|month|quote, pesewas) + `Business.fromPesewas/fromUnit` (kept by `savePriceList`), `details` (JSON answers to `CATEGORY_DETAILS` in `src/lib/category-details.ts`: edit questions there; `filter: true` ones become search filters in step 2), `hours` (JSON, `src/lib/hours.ts`), `payments`, `areasServed`, `sinceYear`. Saving in `src/lib/listing-extras.ts`, editors in `src/components/business/` (`ListingExtras` used by `/business/prices` and the admin business page with bound actions). Price display `src/lib/prices.ts` (GH₵). **Controls:** 2 to 4 choices = `Segmented`, more = `Select`, several = `MultiChips`, yes/no rows = `Toggle`; never a native select. **Search filters (#178):** `src/lib/search.ts` (`searchListings` with `priceMin/priceMax/facets`, `facetCounts` counts each option with every other filter applied, `priceBuckets` round ranges); `CardListing.facts` carries only the `filter: true` answers; UI `src/app/explore/Filters.tsx` (`FilterPanel` for the desktop sidebar and the phone `PageSheet`). **Items for sale (#183):** `SaleItem` (kind, title, pesewas, `wasPesewas`, `details` JSON, images, status shown|arriving|sold|hidden, `arrivesOn`, `soldAt`); kinds and their questions in `ITEM_KINDS` (`src/lib/sale-items.ts`, client-safe: titles, badges, facts, quick filters, sorting); a business sells a kind when it offers that kind's service (cars: `vehicles`). Saving and loading in `src/lib/sale-items-server.ts`; editor `src/components/business/ItemsEditor.tsx` (a tab in `ListingExtras`); listing section `src/app/listing/[slug]/ForSale.tsx`; item page `/listing/<slug>/item/<id>`. `data.ts` `withForSale` adds `Listing.forSale` (count + lowest price) and uses the cheapest item as `from` when there's no price list. **Other kinds and item search (#187):** `ITEM_KINDS` is data-driven (car, phone → `phones-electronics`, furniture → `furniture-home`): a new kind is one entry with its fields (`quick`, `badges`, `required`, `filter: true`), title/spec keys, sorts, tips and schema type; the editor form, cards, facts and filters all build from it. A business sells every kind whose service it offers (`kindsForBusiness`, one editor tab each; `saveItem` needs `kind` when there are several, and an item keeps its kind). Service pages for those services open on the items of every seller (`getServiceItems` → `ServiceBrowse` switch → `src/app/explore/ItemsExplore.tsx`, which reuses `searchListings`/`facetCounts` with `SearchFilters.fields` = the kind's fields, and `FilterPanel`/`RefineSheet`).
- **Quotes (#162) and follow-ups (#163):** `src/lib/quotes.ts` (`Quote`, `/quote/<token>`, accept = `createDeal` with `source: "quote"`, customer confirmed) and `src/lib/follow-ups.ts` (`runDailyJobs`: "Did you go ahead?" at 3 and 10 days via `Enquiry.followUp*`, `/follow-up/<token>`; a customer "yes" = deal `source: "customer"`, `businessStatus: "awaiting"`, **no fee until the business confirms**; deal reminders via `reminderSentAt`; quote expiry). **Every scheduled email is claimed with an `updateMany` before it's sent.** **The daily job** is a Cloudflare cron trigger on the **production Worker only** (`wrangler.jsonc` `triggers`, staging has none: one shared database) → `worker/index.mjs` `scheduled()` → in-process POST to `/api/cron/daily` with a one-time key on `globalThis` (or `CRON_SECRET`, used by the tests). `main` is `worker/index.mjs`, which wraps OpenNext's `.open-next/worker.js`.
- **Deals (#144, decided 2026-11-30):** every deal is a `ConciergeDeal`, `kind` concierge (on a request; 10% customer + 10% business) or **direct** (on an enquiry/PLG code; only the business pays 10%, on top of its monthly listing fee). Recording a deal emails the customer a thank-you with the summary (`sendDealThanks` in `src/lib/fee-server.ts`) and a `/deal/<customerToken>` link: confirm + review (`submitDealReview`, no code to type), or report an issue (`DealIssue`, private to the team, Admin › Inbox › Issues). For now the admin records direct deals from Admin › Enquiries; with business onboarding the business records them and the customer confirms. Still to do: a reminder email a few days later (needs a scheduled job).
- **Site photos (#112):** every photo outside businesses and services (home hero slides and captions, category headers, page headers, home bands, home Emergency tiles) is a slot in `src/lib/site-images.ts` with its built-in photo; Admin › Site photos stores changes in the `SiteImage` table, and pages read them with `getSiteImages()` (`src/lib/site-images-server.ts`). A new photo spot on the site should be added as a slot there, not hard-coded. Pages that show them are `force-dynamic`.
- **Security hardening (#191, review of 2026-12-07):** security headers live in `next.config.ts` (`securityHeaders`) and, for static files Cloudflare serves directly, `public/_headers`: keep the two in step. Pages get the full CSP from the middleware (`src/lib/content-policy.ts`, #201): `script-src 'self' 'nonce-…' https://challenges.cloudflare.com` plus `frame-ancestors`, `base-uri`, `object-src`; the nonce travels in the `x-nonce` request header, the root layout reads it (so **every page is rendered per request; don't add static pages**), and any new inline `<script>` needs `nonce`. A new third-party script host must be added to the policy. `next.config.ts` sets a CSP **only for `/api/*`**: on Cloudflare (OpenNext) a config header replaces the middleware's, unlike `next start` (#205), so never set `Content-Security-Policy` for pages there. To check on the Workers runtime locally: `npx opennextjs-cloudflare build`, then `preview` with `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` set to the local database URL. Admin `logout` bumps `sessionsSince` (signs out every device). `makeRef` uses `crypto.getRandomValues`. `storePhotos` runs `stripPhotoMetadata` (`src/lib/photo-metadata.ts`, pure bytes, keeps orientation). **Dashboard follow-up (2026-12-07):** staging is back behind Cloudflare Access (application `The Plug - staging`, team emails, 24 h), with a Bypass application for `staging.theplugafrica.org/api/paystack/webhook`; so staging can't be checked with curl any more (only production). Supabase: every table shows "RLS Enabled No Policy" (Supabase's `rls_auto_enable()` turns RLS on for new tables), which is the safe state: don't add policies. Turnstile keys are set on both Workers since 0.31.0 (`NEXT_PUBLIC_TURNSTILE_SITE_KEY` is a build variable, `TURNSTILE_SECRET_KEY` a runtime secret; change both together). **Still open:** nightly database backups (waiting for the move to Supabase Pro).
- **Admin two-step sign-in (#201):** opt-in per account in My account (`TwoStep.tsx`, actions in `account-actions.ts`). Authenticator codes are in `src/lib/totp.ts` (RFC 6238, pure), storage and checks in `src/lib/two-step.ts`: `Admin.totpSecret` is sealed with a key derived from `AUTH_SECRET` (**changing `AUTH_SECRET` turns everyone's two-step into a lockout: turn it off first**), `totpLastStep` makes a code single-use, `recoveryCodes` holds hashes. `login` returns `step: "code"` after a right password and the form resends email, password and code together (no half-signed-in state). Owners turn it off for others in Team (`resetTwoStep`); `npm run admin:password` offers it for a locked-out owner. It is not yet required for everyone.
- **Mobile apps and the API (#209, decided 2026-12-08):** Android and iOS apps are planned, **customers first**, from one shared codebase (React Native with Expo proposed); no store accounts yet. **The API is built in this repo first**: `/api/v1` (routes in `src/app/api/v1/`, response shapes in `src/lib/api.ts`, contract in `docs/API.md`, tests `tests/e2e/api.test.ts`). **Every route is wrapped in `route()`** (120 requests a minute per IP → 429, query length cap, errors answered without internals); no CORS header is sent, on purpose (`docs/API.md` › Protection). Part 1 is read-only and public (categories, listings search, listing, items, emergency), reusing `data.ts`, `search.ts` and `sale-items-server.ts`. **Never add a business's phone/WhatsApp/email or anything about a customer to a response** (emergency providers excepted, as on the site), and never rename or remove a v1 field: installed apps depend on it. **Signed-in routes (#213)** use `userRoute()`, which hands the handler the person from `Authorization: Bearer` (`src/lib/app-auth.ts`: 30-minute access token signed with its own key, 60-day refresh token stored only as a hash in `AppSession`, checked against the database on every request); **never take a user id from the request, never accept a token in the address or a cookie**, and keep rules shared with the site's actions in one lib function (`src/lib/account-server.ts`). Built: sign-in by emailed code, `/me`, saved businesses, and (#215) contact reveal, requests, concierge requests, reviews, messages, my requests and payments. **What a customer sends is one function per kind in `src/lib/requests-server.ts`**, called by the website's actions (after `screenForm`) and by the API (signed in, limits per account via `Sender`): change a rule there, never in an action or a route. A business's contact details leave the server only through `revealContact`. Paying and membership stay on the website (Paystack links). Google sign-in for the apps waits for the apps' own client IDs.
- **Review tags and in-app prompts (#219, chosen 2026-12-10, design 3a):** a review can carry quick tags (`REVIEW_TAGS` in `src/lib/review-tags.ts`; keys are stored, so never rename one, add new ones at the end); with at least one tag the words are optional, otherwise 20+ characters (`wordsOrTags` in `validation.ts`, used by the listing form, the deal page and the API). The apps' Home card comes from `src/lib/review-prompts.ts` (`GET /me/prompts`: "Did you go ahead?" 3–30 days after a contact, then "How was it?" until reviewed; closing sets `Enquiry.promptHiddenAt`; examples never). Answers go through `answerOwnContact` in `follow-ups.ts`, the same path as the follow-up email, so a "yes" needs what it was for and the price and records a customer deal with no fee until the business confirms.
- **Business mode in the apps (#221, chosen 2026-12-10, entry A "the Switch"):** owners get `/api/v1/business/*` (`ownerRoute()` in `src/lib/api-business.ts`: the business comes from the token; 404 `not_an_owner` otherwise). What an owner does (lead state, quote, record deal, answer a reported deal, availability) is one function each in `src/lib/owner-server.ts`, called by the dashboard's actions in `src/app/business/actions.ts` and by the API: change a rule there. Never add a customer's phone or email to these answers. Page completeness for the app's menu: `src/lib/listing-completeness.ts`. Editing, prices, paying and settings stay on the website (`business.links`).
- **Admin sections:** Dashboard; Businesses (add, edit, photos, credentials checklist, status Draft → In review → Verified → Hidden; Verified is blocked until every credential is Checked); Enquiries (reference codes from "Contact this business"); Concierge requests; Business waitlist; Messages (from the Contact page, #29). Each inbox has a status and private notes.
- **Public site** reads businesses from the database (`src/lib/data.ts`); only In review and Verified are public. The forms and the contact sheet save to the database (`src/app/actions.ts`). The 16 design examples are seeded with `isExample` and labelled "Example".
- **Setup:** `npm install` → `npm run db:up` (Docker) → `npm run db:deploy` → `npm run db:seed`. To **use** the site/admin: `npm run serve` (production build; pages respond in about 0.2–1 s). To **develop**: `npm run dev` (Turbopack; the first visit to each page compiles slowly on this machine, 10–30 s). Development mode made the admin feel unresponsive (5–36 s per page with webpack), so the owner should use `npm run serve`.
- **Windows gotcha:** stopping a background `npx next ...` task can leave the real `node ... next` process alive, still holding the port. Before restarting, check `netstat -ano | findstr :3000` and stop the leftover node process (confirm its command line is this project's Next.js first).
- **[Open] Before hosting:** photo uploads go to `public/uploads` (local only), so cloud storage is needed for hosting; move the database to Postgres; set real `AUTH_SECRET` and admin credentials in the host's environment.
- Performance note: the Claude-in-Chrome test tab renders every rich page at about 1 fps (Airbnb included), probably because of Grammarly desktop. Judge motion in an Incognito window.

## 7. Suggested path to a production build (for Claude Code)

**[Proposed]**
1. Convert the prototype to a real stack, e.g. Next.js (App Router) + TypeScript + Tailwind, with Framer Motion (`framer-motion`) and 21st.dev / shadcn-style components now that npm is available.
2. Data model: `Business` (name, category, city, description, credentials[], verification status, contact channels, owner), `Listing`, `Review`, `Enquiry` (reference code, source=ThePlug, timestamps, status), `ConciergeRequest`, `EmergencyContact` (country, city, service, number, verifiedAt, source).
3. Backend: Postgres + auth. Admin panel for the team to enter and verify businesses (the owner said the team enters data first).
4. Masked contact: relay email first, then masked phone/WhatsApp via a telephony provider. Every enquiry gets a reference code that is stored.
5. Verification workflow: document upload, manual review, badge states (In review, Verified).
6. Reviews with moderation. Search with filters by city and category. SEO pages per city and category.
7. Payments only for The Plug's own fees (subscriptions, featured listings, concierge), never for the underlying transactions between users and businesses.
8. Analytics and leakage tracking on introductions.

## 8. Other deliverables already produced

- Partner presentation (PowerPoint, 12 slides) and business overview (Word, 8 pages), both rebranded to The Plug Africa. They contain the phrase "domain secured at ThePlugAfrica.com", which is wrong: the domain bought is theplugafrica.org. Correct both documents.
- Logo exploration: v1 plug-prong "A" mark, v2 five concepts, enhanced #4 (rejected for use).
- Comparable platforms were reviewed; the owner found "quite some lapses" in them, which is the opening for The Plug.

## 9. Open items and next steps

1. **Domain:** theplugafrica.org bought at Namecheap (2026-11-09). Connect it to Cloudflare (`docs/DEPLOY.md` Part G, issue #5). Decide whether to also register .com / .com.gh for brand protection.
2. **Trademark:** search and file for "The Plug Africa" in Ghana (Registrar General) and priority export markets.
3. **Photos:** owner to supply or license images; then integrate (see section 6).
4. **Backend:** real forms, waitlist, database, admin panel.
5. **Emergency data:** collect and verify numbers per country and city.
6. **Pricing and commission terms:** decide listing tiers, lead fees and concierge fees.
7. **Legal:** terms, privacy policy, directory disclaimer review per market.
8. **Pilot data:** seed real businesses in one city (likely Accra) to test the loop.
9. Optionally replace the logo in the deck and doc with the chosen Linked Mark.

## 10. Working preferences observed

- The owner wants to see work and react, not to read plans. Show options and let them choose.
- The owner decides on look and brand; do not substitute a different logo or palette.
- Premium, world-class quality is the bar ("worth 10,000 USD to build"). Avoid generic, templated design.
- Never present made-up statistics, ratings or testimonials as real. Mark examples clearly.
