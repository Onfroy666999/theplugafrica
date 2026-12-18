# Changelog

Notable changes to The Plug Africa. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org).

## [Unreleased]

## [0.36.0] - 2026-12-18

### Changed
- **Emails and push notifications go out through a queue** (#235): instead of being sent while the person waits, they're handed to Cloudflare Queues and sent in the background at the providers' pace, so a burst of sign-ups or requests can't make Resend refuse (and lose) emails. A refused email or push is tried again, with growing waits, and the hourly job sends any email still waiting after 10 minutes. Sign-in codes still go out at once, because the person is waiting, and fall back to the queue only if refused twice. The queue carries only an id: the email waits in the database and is deleted once sent. Needs two queues created in Cloudflare before deploying (`docs/DEPLOY.md`, Part I).

## [0.35.0] - 2026-12-17

### Added
- **Review tags and in-app review prompts** (#219): a review can carry quick tags (On time, Fair price, Good work, Easy to reach, Honest, Would use again). With at least one tag the words are optional; without tags, 20 or more characters are still needed. Tags show on the listing, in Admin › Reviews and in the review alert. For the apps, the API asks "Did you go ahead?" 3 to 30 days after a contact, then "How was it?" until there's a review. A "yes" goes through the same rules as the follow-up email: it records a deal waiting for the business, with no fee until the business confirms.
- **Business owners in the apps** (#221): an API for the apps' business mode: the business's overview, leads (state, quotes, recording a deal), deals to confirm or answer, reviews with "Known for" tag counts, and availability. The dashboard and the API now run the same code, and a customer's phone or email never appears in an answer.
- **Add your stock, for every seller** (#224): guided photos for each kind of item, a quick add with only the needed fields, a Hidden status, copying an item, and a spreadsheet import ("Add many at once"; good rows are added hidden, bad rows are listed by row number). Items unchanged for 30 days get one "Still for sale?" email, and are hidden 14 days later if there's no answer, never deleted. All of it also works through the API for the apps.
- **App settings and push notifications** (#227): the apps can save a person's city, interests and notification choices, register the phone for pushes, and email a copy of the person's data (once a day). Pushes go out for quotes and replies, deals to confirm, "Did you go ahead?", new leads, new reviews, "Still for sale?" and newly verified businesses in the person's city. Quiet hours (22:00 to 07:00, Ghana time, by default) hold pushes until the morning. A push never carries a customer's phone or email.
- **Google sign-in in the apps** (#229): the apps can offer "Continue with Google", with the same rule as the website: one account per email address. Off until the apps' Google client IDs are set.
- **Emergency by category in the API** (#231): the emergency numbers now come with the website's seven categories, so the app groups them the same way.

### Changed
- **Photos are stored on Cloudflare R2 and shrunk before upload** (#223): new photos go to R2 and are served from `photos.theplugafrica.org`. Every upload form shrinks photos in the browser first, so large phone photos are no longer refused. Older photos on Supabase keep working; owners can move them in Admin › Site photos.
- **A new hourly scheduled job** on the live site sends pushes held during quiet hours.

### Fixed
- "Delete unused uploaded photos" didn't count item photos as used, so it would have deleted item photos older than a day (#223).

## [0.34.0] - 2026-12-08

### Added
- **Contacting businesses and sending requests from the mobile apps** (#215): a signed-in person can get a business's contact details with a reference, send a request to a business, send a concierge request, write a review, message the team, and see their own requests and fees due. The website's forms and the API now run the same code for these, so the rules are identical: a business reached through the concierge only never gives out its details, a review needs a reference for that business, and each person has hourly limits. This completes the API for the first, customer version of the apps.
- **Signing in from the mobile apps** (#213): the API now lets an app sign a person in with the same emailed 6-digit code as the website, see and change their details, delete their account, and save businesses. Same accounts as the website. The app holds two tokens: a short one for each request and a long one to renew it; only a scrambled copy of the long one is stored, each device can be signed out on its own, and signing out or deleting the account stops a token at once. Signing in has its own low limits, per caller and per email address.

## [0.33.0] - 2026-12-08

### Added
- **An API for the mobile apps, first part** (#209): the website now answers at `/api/v1` with the directory as data, for the Android and iOS apps to come. Read-only and public: categories with their services and filters, search with the same filters as Explore, a listing's full page with reviews and items, items for sale across sellers, and verified emergency numbers. It follows the site's rules: only public businesses, and never a business's or a customer's contact details. It is protected against misuse: each caller is limited to 120 requests a minute, every input is checked against known values, only reading is possible, other websites can't read it from a browser, search engines don't index it, and an error never reveals how the site works inside. Described in `docs/API.md`.

## [0.32.1] - 2026-12-07

### Fixed
- **The script policy from 0.32.0 is now actually sent on the live site** (#205): on Cloudflare the fixed header in the site's configuration replaced the one carrying the script rules, so browsers received only the older, basic policy. Pages now get their policy from one place. Nothing was broken in the meantime; the extra protection just wasn't active.

## [0.32.0] - 2026-12-07

### Security
- **Two-step sign-in for the admin** (#201): each team member can turn it on in **My account**. After the password, sign-in asks for a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy, 1Password), so a stolen or guessed password is not enough.
  - Setting it up shows a QR code to scan (or a key to type) and asks for a code to confirm; turning it on signs out your other devices.
  - **Eight recovery codes**, shown once, each sign you in one time without your phone. You can make a new set, which cancels the old one.
  - Each code works once, and wrong codes count toward the same sign-in limits as wrong passwords.
  - Turning it off needs your password and a code. **Team** shows who has it on, and an owner can turn it off for someone who lost their phone and codes (they're signed out everywhere). For an owner locked out with no other owner, `npm run admin:password` offers to turn it off.
  - The authenticator key is stored encrypted and recovery codes only as hashes. Turning it on, off, new recovery codes and sign-ins with a recovery code appear in the activity log.
- **Script policy** (#201): every page now tells the browser to run only the site's own scripts (each page view gets a one-time nonce) and Cloudflare Turnstile's. A script injected into a page by an attacker is refused. Contact, Terms, Privacy and the business agreement are now rendered per request, which the nonce needs.

## [0.31.1] - 2026-12-07

### Changed
- **The browser tab icon is now the site's logo** (#197): the Linked Mark in navy and gold on the brand cream, as `icon.svg`, a matching `favicon.ico` and an Apple touch icon for phones' home screens. It replaces the framework's default icon.

## [0.31.0] - 2026-12-07

### Changed
- The footer no longer shows "Photos: Unsplash"; photo credits stay in `public/images/CREDITS.md` (#193).

### Security
- **Hardening from the security review of 7 Dec 2026** (#191):
  - Every response now carries security headers: HTTPS only for two years (HSTS), no content-type guessing, no framing of the site by other sites (which protects the admin from clickjacking), a strict referrer policy, camera, microphone and location switched off, and a first content policy (`frame-ancestors`, `base-uri`, `object-src`). The `x-powered-by` header is gone. Static files get the same from `public/_headers`.
  - **Admin sign-out ends the session on the server**: a copied cookie stops working, and the account is signed out on every device.
  - **Reference codes** (PLG-, CNC- and the rest) come from the system's secure random source.
  - **Uploaded photos lose their embedded details** (GPS location, device, time, comments); the orientation and the picture are kept.
  - Updated `@opennextjs/cloudflare` and `wrangler` for advisories in their build tools.

## [0.30.0] - 2026-12-07

### Added
- **Phones, furniture and searching items across sellers** (#187):
  - **Phones & electronics** and **Furniture & home** sellers now add items one by one, like car dealers: each kind has its own questions (phones: type, condition, brand, model, storage, colour, warranty, boxed, delivery, exchange; furniture: what it is, type, condition, material, size, colour, delivery, assembly), its own tags, facts and "Before you pay" advice. A business that offers several of these services gets a tab for each kind.
  - **Vehicles for sale**, **Phones & electronics** and **Furniture & home** pages now open on the **items from every seller**, with a switch to the sellers: search by name, seller or area, sort, and filter by who's selling, price and the item's own answers (cars: make, year "2018 or newer", fuel, and so on), on the sidebar and the phone Filters page. City pages do the same for one city. Each card names its seller.
  - A listing with several kinds shows a section for each; cards read "5 items from GH₵ 900".

## [0.29.0] - 2026-12-04

### Added
- **Items for sale on listings, cars first** (#183), from the approved mockups (canvas boards J, L, N):
  - Businesses that offer **Vehicles for sale** get a **Cars for sale** tab under Dashboard › Your listing › **Prices & items**. The team gets the same tab on the business's admin page. A car has condition, make, model, year, mileage, gearbox, fuel, colour, customs duty, registration, exchange, price (with an optional earlier price shown crossed out), a description and up to 12 photos. Cars can be marked **Arriving** (with a date), **Sold** (they leave the listing but stay in the list) or shown again. A car with fewer than 5 photos gets a nudge.
  - The dealer's listing opens with its cars: quick filters with counts (condition, automatic, registered, exchange), sorting (newest, price, year, mileage) and cards with the papers at a glance. Cards on Explore and the contact card read "12 cars from GH₵ 148,000", and the cheapest car counts as the listing's From price in price filters.
  - **Each car has its own page**: swipeable photos, price, key facts, the seller's description, the dealer, more from the dealer and "Before you pay" advice. Requests and contact start from that car. Car pages are in the sitemap with schema.org Car data.

## [0.28.0] - 2026-12-04

### Added
- **Search filters** (#178), from the approved mockups (canvas boards M and P), on Explore and service pages:
  - **Who's selling**: "Verified by The Plug" (registration, ID and address checked) or Everyone, each with its count. Replaces the "Verified only" switch.
  - **Price**: the range in large type, a chart of how prices spread under a two-handle slider, and round quick ranges with counts, built from the prices businesses list.
  - The **category's own questions** marked as filters (e.g. rentals: type, bedrooms 1+ to 4+, furnished, shortest stay; cleaning: notice, insured, staff checks), each option with how many it would show. Options with no matches are hidden.
  - Filters in use as removable chips with **Clear all**; sort by **lowest or highest price**.
  - Desktop: a sticky filter sidebar. Phones: a **Filters** button opening a full-screen Refine page with a live "Show N results" button.

## [0.27.0] - 2026-12-04

### Added
- **Price lists, details and practical info on listings** (#175), from the approved mockups (canvas boards K, L, O):
  - Businesses (Dashboard › Your listing › **Prices & details**) and the team (the business's admin page) edit: a **price list** in sections, each price fixed, "from", per hour, day or month, or "on request", with duration, a short note and one "Most asked for" per section; the **category's own questions** (cleaning: team, notice, supplies, insurance, staff checks; rentals: type, bedrooms, furnished, shortest stay; and so on); **opening hours**, payment methods, areas served and the year they started.
  - The listing shows the key facts under the photos, the price list in tabs with **Choose** (the contact card then shows the chosen item and "Request this", and the request starts from it), and opening hours with **Open now**, payment and areas.
  - Cards and the contact card show **From GH₵ X** from the price list.
  - New kit controls: a segmented control for 2 to 4 choices, chips for several, a settings-row switch. Longer lists use the shared dropdown.

## [0.26.0] - 2026-12-04

### Added
- **Listing views** (#171) on the business dashboard: people who opened the listing in the last 30 days, and the change against the 30 days before. Each person counts once a day; bots, link previews, the owner and The Plug's team don't count. Counted by a small signal from the browser (only a salted hash of the visitor is used, as a counter key).
- **Settings** for businesses (#171): availability (shown on the listing and to the concierge), where customer requests are emailed, and where The Plug's emails about quotes, deals to confirm and fees go. A business with no public email now gets requests at its owner's address instead of not at all.

### Changed
- The account and business dashboards have a **full-height sidebar** (#171), flush left and sticky under the header, so the content gets the rest of the screen. The business menu is grouped (Business, Money, Your listing, You). Phones keep the swipeable row of tabs.

## [0.25.0] - 2026-12-04

### Added
- **Pay through The Plug** (#167), **switched off** until a lawyer confirms the Bank of Ghana position and the payment terms (site-wide `SPLIT_PAYMENTS=on`, plus the team's switch per business on its admin page):
  - The business gives a payout account (bank or mobile money) and accepts the payment terms (a draft for legal review). Paystack holds it as a subaccount; The Plug keeps only the provider and the last four digits.
  - On a direct deal, the customer can pay the agreed price from their deal summary, by card or mobile money. Paystack settles the business's share straight to the business and keeps The Plug's fee back, so that fee is marked paid automatically. Paystack's charges come out of the business's share.
  - Concierge deals keep their separate fee links.

## [0.24.0] - 2026-12-03

### Added
- **Quotes** (#162): from a lead, a business sends a quote (what, details, price, valid 7, 14 or 30 days). The customer gets an email link to **accept or decline** on The Plug, no account needed. **Accepting records the deal automatically** (only the business pays The Plug's fee; the customer has already agreed the price). Declining, with an optional reason, tells the business. A new quote replaces an open one; quotes can be withdrawn and expire on their date.
- **Follow-ups** (#163), by a daily job at 08:00 (Accra):
  - **"Did you go ahead?"** to customers who contacted a business directly: 3 days after, and again at 10 days if there's no answer yet or they were still talking. Answering **yes with the price** records the deal; the business **confirms it (then its fee is due) or disputes it** (the team is told). The team can answer for a business without an account (Admin › Fees).
  - The **deal reminder**: a few days after the thank-you email, if the customer hasn't confirmed or reported yet.
  - Quotes past their date are marked expired.
  - Each email is claimed in the database before it's sent, so it's never sent twice. Contacts older than 30 days aren't followed up.
- Dashboard: leads show **Quote sent**, Deals & sales shows deals **to confirm**, and how each deal was recorded (by you, by The Plug, your quote accepted, told us by the customer).

## [0.23.0] - 2026-12-03

### Added
- **Business dashboard** (#156, design G), for businesses on the site (In review or Verified):
  - **Overview**: leads, deals, sales from The Plug and rating for the last 30 days; sales by month; "Needs your attention" (new leads, fees due, the listing fee, verification); latest reviews.
  - **Leads & requests**: everyone who contacted the business through The Plug, by name and reference. **Customers' phone numbers and email addresses are never shown.** Mark a lead replied or no deal.
  - **Record a deal** on a lead: what it's for and the agreed price. Only the business pays The Plug's 10%; the customer is emailed the summary to confirm or report an issue, and the business is emailed its pay link.
  - **Deals & sales**, **Fees & payments** and **Reviews** pages.
  - The **monthly listing fee** starts once a business is Verified: paid by card or mobile money through Paystack, renewed monthly, priced from the Paystack plan (`PAYSTACK_LISTING_PLAN_CODE`; GHS 100 to begin with), cancel any time.
  - Admin: **View the dashboard as this business** (read-only, logged in the activity log), and the listing fee's state on the business page.

## [0.22.0] - 2026-12-02

### Added
- **Business onboarding** (#154): businesses now get themselves listed.
  - The **waitlist email** sets out the three steps, the documents to email to hello@theplugafrica.org with their reference, links to the business agreement and our Terms, and a **Start getting listed** button. An email address is now required on the waitlist (it's how the owner signs in).
  - The owner signs in (Google or a code) with that email and gets **Your business**: Getting listed, Your listing & photos, and Agreement & checks.
  - **Documents are emailed, never stored**: the owner says they've sent them; the team checks them and ticks each check in the admin.
  - The **business agreement** (/business/agreement, with Download PDF) is signed on the site with a typed name and a tick; we record the date and time, IP, browser, version and a fingerprint of the exact text. A draft for the lawyer.
  - Once the documents are sent and the agreement signed, a **summary email** links to creating the listing. The owner writes it and uploads their own photos, then **submits it: it shows as In review**.
  - When the team marks it **Verified**, the owner is emailed (once).
  - Admin: the business page shows the owner and their onboarding; the team is alerted at each step.

### Changed
- Privacy policy: businesses email their documents (the site doesn't store them), and what we record when an owner signs the agreement.

## [0.21.0] - 2026-12-02

### Changed
- **Emergency by category** (#150): Health, Security, Fire & rescue, Roadside, Disaster, Utilities and Embassies, each with its services (for example Health: Ambulance, Hospitals & clinics, Pharmacies). Pick a category and a city.
  - Each service shows the government numbers we verified and **private providers** (private ambulances, security companies, towing), listed as businesses in the Emergency category.
  - Providers can be called straight away or sent a **request that goes directly to them**: no reference code, no commission.
  - The DOVVSU helpline now sits under Security › Violence & abuse, and NADMO under Disasters & floods.
- **Legal services lists the lawyers** (#148): verified lawyers and law firms are shown on the Legal services page ("See the lawyers"), all reached through the concierge. The separate Lawyers card is gone from Business and the home tabs; its old address goes to the Legal page.

## [0.20.0] - 2026-12-02

### Added
- **Deals for everyone, direct or through the concierge** (#144). The team records a direct deal from its enquiry (PLG reference): only the business pays its 10%; the customer pays The Plug nothing.
- **The customer's thank-you email** when a deal is recorded (#144): thanks for using The Plug Africa, the summary (business, what for, the agreed price paid directly to the business, The Plug's fee to them if any, the total), a pay link when a fee is due, and links to confirm the deal or report an issue.
- **/deal/<link>** (#144): the customer confirms the deal and leaves a review (no code to type), or reports an issue (price not as agreed, not delivered, quality, conduct, fee, other).
- **Admin › Inbox › Issues** (#144): reported issues, private to the team, with status and notes; the team is emailed for each.

### Changed
- Admin › Money › **Deals & fees** shows how each deal was arranged, whether the customer confirmed it or reported an issue, and whether the summary was emailed.
- Terms: a direct deal costs the customer nothing; businesses record and pay their fee on deals from The Plug.

## [0.19.0] - 2026-11-30

### Added
- **Sign in with Google** (#136), next to the email code. Same account when the email matches. Hidden until GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set (DEPLOY.md, "Google sign-in").
- **Terms and conditions** at /terms (#140) and **Privacy policy** at /privacy (#138), written to match what the site actually does. Fee figures come from the site's settings. Drafts until the lawyer has reviewed them (the pages say so). Linked in the footer and on the sign-in page.

### Changed
- **Sign-in page** (#136): Google first, then the email with an inline "Send code", and what an account gives you alongside (layout C, chosen by the owner).
- **Your account** (#136): a side menu with Overview, Requests, Saved businesses, Payments, Concierge membership, and Profile & sign-in (layout E). The overview leads with any fee to pay. Profile shows how you sign in.

### Fixed
- A test that could fail by chance (two random visitor addresses could be the same).

## [0.18.0] - 2026-11-27

### Added
- **Lawyers & law firms** in Business (#132): independent lawyers and law firms listed with their credentials and availability. Business stays concierge-led; Lawyers is its one listings service, and Legal services links to it.
- **Contact through the concierge only** (#132): a switch on each business (on for lawyers). Its phone, WhatsApp and email are never shown and the site refuses to give them out; the only action is "Request through The Plug", which alerts the concierge with the business's name and availability.
- **Availability** on each business: available, limited, or not taking new work, shown on its listing.

## [0.17.0] - 2026-11-27

### Added
- **Legal services** in Business: a licensed lawyer, found and coordinated by The Plug, for contracts, leases and property, company matters and disputes (#126). Created on existing databases by the `legal_service` migration.
- Emergency: Ghana's national numbers, each checked on the service's own website on 27 Nov 2026: 112 (national emergency and ambulance), Police 191 and toll-free 18555, Fire 192, and the DOVVSU helpline 055 100 0900. NADMO's disaster lines are added but hidden until the team confirms them (#128). Added by the `ghana_emergency_numbers` migration, which skips any number already listed.

### Changed
- The "New Business" category is now called **Business** (its web address, /explore/new-business, is unchanged) (#126).
- Admin › Services: the Visible/Hidden switch moves the moment you click it, and goes back with a message if the change doesn't save (#124).

### Fixed
- Staging and live: Hyperdrive's query caching is turned off, so the admin shows a change straight away (a visibility toggle no longer flips back) (#122). A dashboard setting; documented in DEPLOY.md Part C.

## [0.16.1] - 2026-11-20

### Fixed
- Toggles: the white knob is centred in its track instead of sitting against the top edge, on every toggle (fee form, Explore, Services, Emergency) (#118).
- Admin pages refresh their data when you come back to the tab, so a fee paid or a request sent in the meantime shows without reloading (#118).
- Admin › Concierge: "Record a deal" is a button instead of bold text that read like a label (#118).
- Account: after cancelling the concierge membership, the card says "Cancelled. Your benefits last until …" straight away instead of "Active" until the page is reloaded (#116).

## [0.16.0] - 2026-11-19

### Added
- Site photos (#112): **Admin › Directory › Site photos** changes the photos on the site without a developer:
  - the four home hero slides (with their captions);
  - the header photo of each category page;
  - the page headers (About, For businesses, Concierge, Emergency);
  - the concierge band and the "Run a business?" panel on the home page;
  - the four Emergency tiles on the home page.
  Each photo can be uploaded or picked from the library, given a description, and reset to the original. Changes show on the site straight away.

### Changed
- Admin › Services: the photo picker can upload a new photo, not only pick from the library (#112).
- "Delete unused uploaded photos" keeps photos used as site photos (#112).

## [0.15.1] - 2026-11-12

### Changed
- Sign-in code (#108):
  - **The email** shows the code large and on its own, and selects in one tap. It's worded as a "verification code", so Gmail offers its "Copy code" button and phones can suggest it.
  - **Notifications:** the subject still starts with the code, so it shows in the phone notification.
  - **The sign-in page** takes whatever is pasted (even the whole sentence from the email) and keeps just the 6-digit code. A Paste button reads the clipboard, and the page signs in on its own as soon as 6 digits are in.

## [0.15.0] - 2026-11-12

### Changed
- Admin menu (#104): 15 sidebar links become 6 sections, with each section's pages as tabs along the top:
  - Dashboard;
  - Directory: Businesses, Services, Emergency;
  - Inbox: Enquiries, Concierge, Waitlist, Messages, Reviews;
  - Money: Fees, Members;
  - People: Users, Team, Activity;
  - My account.

  Unread counts show on the section and its tabs. Page addresses are unchanged, so bookmarks and email links still work.

## [0.14.0] - 2026-11-11

### Fixed
- The rest of the debug session's follow-ups (#94):
  - **Team:**
    - Owners changing or removing each other at the same moment take turns, so the team always keeps an owner.
    - An invite link is only used up once the account exists. An email that already has an account gets a clear message.
  - **Businesses:**
    - A business and its credentials save together or not at all.
    - A status change waits for a save in progress.
    - A renamed business's old web address permanently redirects to the new one.
  - **Photos:**
    - A partly failed upload removes what it uploaded.
    - Owners can delete uploaded photos that nothing uses (more than a day old) from Admin › Businesses.
    - An oversized photo is named before uploading, and large selections upload in batches.
  - **Admin:**
    - An inbox page past the end goes to the last page.
    - Changing a filter right after searching no longer undoes it.
  - **Public site:**
    - Scroll-in sections are visible without JavaScript and appear after 3 seconds even if it never loads.
    - The Popular rail's arrows know when everything fits.
    - The category tabs are real tabs, with arrow keys and a linked panel.
    - Request forms use the visitor's own date for today.
  - **Reviews:** asking again for the same business's contact details within a day gives the same reference, so review codes can't be collected in bulk.
  - Migration `20261111112104_slug_aliases_and_reveal_reuse`.

## [0.13.2] - 2026-11-11

### Security
- Admin sign-in limit (#94):
  - **Counted first:** every attempt is counted in one database step before the password is checked, so parallel requests can't get extra guesses.
  - **Per connection:** 5 attempts per email from one connection every 15 minutes, as before.
  - **Per email:** a new limit of 20 wrong attempts per email per hour from anywhere, so changing IP address doesn't give unlimited guesses. The team gets an email the first time it trips.
  - **Normal use:** correct sign-ins never count, so normal use is unaffected.
  - **Forms too:** public form limits use the same one-step counter.

## [0.13.1] - 2026-11-11

### Fixed
- Debug session (#94): five review agents went through the code, and every finding was checked before fixing.
  - **Security:**
    - Business and service names in structured data could run as script on public pages (the `<` escaping did nothing).
    - A sign-in return link with a tab or newline could send people to another site.
    - Two admin pages didn't check the session themselves.
    - `/\host` was accepted as a local photo path.
  - **Money:**
    - An editor could cancel a fee by sending an unknown action.
    - Admin fee changes no longer overwrite a payment that lands at the same moment.
    - Reopening an old checkout link can't switch a cancelled membership back on.
    - An active membership lapses if renewals stop arriving.
    - A failed renewal with no recorded end date keeps the 3 days' grace.
    - Deleting an account is refused until Paystack has confirmed the subscription.
    - The team is alerted to a double subscription.
    - A payment for a fee that's no longer due is flagged "refund needed" and emailed to the team.
  - **Data:**
    - A business can't be Verified with no credentials.
    - Email fields on the concierge, business request and waitlist forms must be real addresses (junk bounced the team's alert).
    - Request actions respect the live site's hidden examples.
    - "Ask a concierge" from a real listing now links the request to that business.
  - **Forms:**
    - The time check uses the browser's own clock, so a phone with a fast clock is no longer refused.
    - It no longer causes a hydration mismatch.
    - Turnstile resets after each submit.
    - "Send a new code" works with Turnstile on.
  - **Admin:** inbox and status changes on a deleted entry or a bad value now say so, instead of "couldn't reach the server". Fractional page numbers no longer cause an error.
  - **Hearts:** the hearts reset when someone else signs in, and a failed load is retried.
  - **Buttons:** buttons that open Paystack work again after pressing Back. Cancelling a membership refreshes the page. Copying a link says when the browser refuses.
  - **Follow-ups:** the remaining findings are listed in #94.

## [0.13.0] - 2026-11-10

### Added
- Concierge fees (#84):
  - **The rate:** when the concierge closes a deal, The Plug's fee is 10% of the agreed price from the customer and 10% from the business. The member rate is a setting, also 10% for now.
  - **Recording a deal:** "Record deal" on a concierge request takes the business, what the deal is for and the agreed price (GHS), and shows both fees as you type. It can email each side its pay link.
  - **Paying:** each link opens `/pay/<link>`, which needs no account and shows what the fee is for. Paying goes through Paystack, by card or mobile money, in cedis. The payment is checked with Paystack on return and by the signed webhook: the right fee, the full amount, counted once. The team is emailed when a fee is paid.
  - **Admin › Fees** shows what's due, overdue (after 14 days) and paid. Editors copy or resend links and mark fees paid outside Paystack (for example mobile money). Owners waive or cancel fees and download a spreadsheet.
  - **Keeping the record:** a concierge request with a recorded deal can't be deleted.
  - **Customers see their fees:** visitors with an account see their own fees, with a Pay button.
  - **Wording:** the concierge page and the request confirmation now state the 10% fee.
  - Migration `20261110100409_concierge_fees`.

## [0.12.0] - 2026-11-09

### Added
- Concierge membership (#83):
  - **Price:** `/membership` offers it at $8 a month, charged in cedis through Paystack (the cedi price comes from the Paystack plan). It's optional and can be cancelled any time.
  - **Benefits** (proposed; one list, easy to edit): priority with the concierge, a check before you pay, two quick tasks a month, a direct line and members' offers.
  - **Joining:** Join opens Paystack's checkout, and the payment is checked with Paystack on the way back. A signed webhook keeps the status in step: renewals, failed payments (3 days' grace), and cancellations.
  - **The account page** shows the membership, with "Change card" (Paystack's page) and "Cancel". Cancelling keeps the benefits until the paid month ends.
  - **Deleting an account** cancels its subscription first.
  - **Members get priority:** their concierge requests are marked "Member" in the admin, listed first under New, and flagged in the team email.
  - **Admin › Members** lists members and their renewal dates.
  - **Links:** the concierge page and the footer link to the membership.
  - **Until Paystack is connected**, the page says "Membership opens soon" and nobody can be charged. Setup is in `docs/DEPLOY.md`.
  - Migration `20261109200552_concierge_membership`.

### Changed
- The footer and the contact sheet now say The Plug never handles payments *between you and a business*, rather than that it takes no payments at all: members pay The Plug's own fee.

## [0.11.0] - 2026-11-09

### Added
- Visitor accounts (#82):
  - **Sign in** in the header opens `/account/sign-in`. Visitors sign in with a 6-digit code sent to their email; there's no password, and the account is created on first sign-in.
  - **Code safety:** codes are stored only as hashes and work once, for 10 minutes, with 5 tries. Only the newest code works. At most 5 codes an hour go to one address, and 10 an hour to one visitor.
  - **`/account`** shows the visitor's requests with reference and progress (including earlier ones sent with the same email), their saved businesses and their details. They can sign out or delete the account; requests they already sent stay with the team.
  - **The heart** on listing cards now saves the business (it used to do nothing), and asks the visitor to sign in first.
  - **Linked requests:** concierge requests and requests to businesses sent while signed in are linked to the account.
  - **Admin › Users** lists accounts, read-only.
  - **Separate sessions:** visitor sessions use their own cookie and signing key, so they can never open the admin.
  - Migration `20261109183309_user_accounts`.

### Changed
- Domain (#5): the site now runs on **theplugafrica.org**, with HTTPS and DNSSEC.
  - `www` redirects to it, and staging is on `staging.theplugafrica.org`.
  - The workers.dev and preview addresses are switched off in `wrangler.jsonc`.
  - Email: Resend sends the site's emails from `hello@theplugafrica.org`, and mail to that address is forwarded to the team.
  - The setup is recorded in `docs/DEPLOY.md` Part G.
  - Workers Paid is now active.

## [0.10.0] - 2026-11-09

### Changed
- Faster on phones (#76). On a phone-speed CPU, the browser work on the home page fell from about 27 s to 9 s, and on Explore from 13 s to 6 s.
  - The home page is now built on the server. Only the slideshow, search, category tabs, popular rail, menu and floating button run in the browser. It used to be one big browser component that redrew the whole page every time the slideshow changed.
  - The slideshow pauses when it is off screen or the tab is hidden.
  - The header and slideshow captions no longer use a background blur, which was costly to redraw.
  - Explore's results grid fades in with CSS instead of a layout animation that measured every card.
  - Listing cards are sent only the fields they show and one photo, not every photo and detail.
- No visible change to the design.

### Fixed
- Explore and the admin inbox pages no longer show a hydration error on some loads (React #418). Unneeded loading placeholders were removed; they could arrive after the page and confuse React.
- The "Popular in Accra" row on phones lines up with the page margin instead of the screen edge.

## [0.9.0] - 2026-11-08

### Added
- Error alerts (#8): server errors email the team (`ALERT_EMAIL`, or `NOTIFY_EMAIL`) with the page, the first line of the error and an error ID to find it in Cloudflare's logs; never what visitors typed or query strings. The same error is emailed once an hour, at most 10 alerts an hour. Works on Cloudflare Workers (the alert is kept alive after the response with `waitUntil`, without which Cloudflare cancels it). Off until email is set up.

### Fixed
- Accessibility (#30): secondary text, small gold labels, and ember and amber text now meet WCAG AA contrast (faded navy raised to 65%; a deeper `gold-ink` for small gold text, with the brand gold kept for icons and the logo; ember and amber slightly deeper). "How it works" lists are valid lists for screen readers. With reduced motion, content shows straight away instead of staying invisible until scrolled into view. The first listing photos on Explore load straight away. Unused code removed.

## [0.8.0] - 2026-11-08

### Added
- Reviews (#14): "Write a review" on business pages now works (it did nothing before). A review needs the reference code from contacting that business through The Plug (or a concierge request about it), one review per code, and stays hidden until approved in Admin › Reviews, which shows how many are waiting. Ratings and counts are calculated from approved reviews only, and appear in search results data. The team can post a public reply; editors approve, reject and reply, owners delete; businesses can't change reviews. New reviews email the team. Example listings keep their example reviews. Migration `20261108191536_reviews`.
- Emergency numbers (#11): Admin › Emergency lists numbers for the whole of Ghana or a city, by service. A number appears on the public Emergency page only once someone marks it verified, which needs a note of where it was confirmed; the page shows that source and the date, with a Call button. Changing a number resets its verified date, and numbers verified more than 6 months ago are flagged to check again. National numbers show in every city. Editors add and check numbers; owners delete them. Migration `20261108185753_emergency_contacts`.
- Admin essentials (#67):
  - My account: everyone can change their own name and password (the current password is checked, and other sessions are signed out).
  - Inboxes can be filtered by status and month, searched by name, phone, email or reference, and are paged 50 at a time instead of showing the latest 200.
  - Owners can delete inbox entries (spam, tests) after confirming.
  - Concierge requests can be assigned to a team member, with an "Assigned to me" filter.
  - Waitlist entries have "Create business from this", which pre-fills the business form and marks the entry Listed once the business is created.
  - Owners can download any inbox as a spreadsheet with the current filters, for reconciling introductions and commission.
  - All of this is recorded in the activity log. Migration `20261107215723_concierge_assignment` adds the assignment.

### Fixed
- Enquiries: phone links work when the number has spaces (#67).
- When a request fails (for example when Cloudflare's free plan cuts it off with error 1102), the sign-in and invitation forms, inbox status and notes, business saves, services and team actions now say "We couldn't reach the server" instead of showing the "This page didn't load" page (#65). Failed sign-ins with an unknown email no longer hash a dummy password at runtime.
- Explore filters (category, city, Clear filters) update instantly in the browser instead of asking the server to render the page again, which took about a second on staging and cost Worker CPU (#63). The URL still changes, so filtered views can be shared.
- An end-to-end test could fail at random depending on which business the database returned first; it now picks one in a fixed order.

## [0.7.0] - 2026-11-07

### Added
- Team accounts (#18): owners invite people at Admin › Team as Owner, Editor or Viewer, change roles, send password links and remove accounts. Invitation and password links work once and expire after 7 days; they're emailed when email is on and can always be copied. Editors can't delete or manage the team; viewers can look but not change anything. The server checks the role on every action. Removing someone or changing their password signs them out at once.
- Activity log (#18): Admin › Activity shows who changed what, filterable by person: sign-ins, business edits (with the fields that changed), status changes, deletions, photo uploads, inbox updates, services and team changes.
- Automated tests (#9), run on every pull request: 42 unit tests of the rules (form validation, Verified needs every credential checked, search, roles, emails) with `npm test`, and 42 end-to-end tests that drive the production build against a real database with `npm run test:e2e`: pages, search, the contact sheet reference code, every form and its emails, spam protection, admin sign-in, adding and publishing a business, and team roles. Guide in `docs/TESTING.md`.
- Migration `20261106161552_team_accounts` adds roles to accounts (the existing account becomes an owner) and the `Invite` and `AuditLog` tables.

### Changed
- Form validation and search moved into shared modules (`src/lib/validation.ts`, `src/lib/search.ts`) so the app and the tests use one copy; the Verified rule is `canBeVerified` in `src/lib/status.ts`.

### Fixed
- `npm run lint` no longer scans the Cloudflare build output (`.open-next`, `.wrangler`), which made it run out of memory locally.

## [0.6.0] - 2026-11-06

### Added
- Nightly encrypted database backups (#8): a GitHub Actions workflow dumps the app tables from Supabase at 02:30 UTC, encrypts them with a passphrase and keeps them for 30 days. Off until `BACKUPS_ENABLED` and two secrets are set. Restore steps, tested, in `docs/BACKUPS.md`.
- Spam protection on every public form (#7): a hidden honeypot, a "too fast" check, and a limit of 6 submissions per visitor per form per hour. Visitors are identified by a salted one-way hash of their IP; the IP is never stored. Cloudflare Turnstile switches on when its two keys are set (`docs/DEPLOY.md`). Migration `20261106150859_rate_limits` adds the `RateLimit` table.
- Email notifications (#6): the team is emailed about every new concierge request, business request, waitlist sign-up and contact message; visitors who gave an email get a confirmation with their reference; business requests are forwarded to the business when it has an email address. Off until `RESEND_API_KEY` and `NOTIFY_EMAIL` are set; a failed email never breaks a form.

### Fixed
- The admin sign-in limit (5 failed tries per 15 minutes) now holds across all Cloudflare instances; it was kept in memory before, which Workers don't share.

## [0.5.0] - 2026-11-06

### Added
- Better requests (#50): concierge requests and a new "Send a request" on every listing ask where the service happens (at my place, at their location, somewhere else, online or by phone; choices depend on the category), the city and area (neighbourhood lists for Accra, Kumasi, Takoradi and Tamale, with "Other"), a landmark or Ghana Post GPS address, and a preferred date and time of day. Requests to a business are stored as enquiries with a reference code; the admin shows the details in Enquiries and Concierge.

### Fixed
- Filter chips inside a form no longer submit the form.

## [0.4.1] - 2026-11-06

### Added
- Photo uploads in Supabase Storage (#3): admin uploads go to the public `business-photos` bucket and appear in the photo library; each file is checked for type, the 6 MB limit and real image content before anything is saved. Uploaded photos are optimised like the site's own. Upload requests may now be up to 25 MB (several photos at once); Next.js previously capped them at 1 MB.

### Fixed
- On phones the menu showed "List your business" twice; the header copy now hides below tablet width, and the menu copy hides from tablet width up (#46).

## [0.4.0] - 2026-11-06

### Added
- Production setup (#4): the live Worker uses the same Supabase database and Hyperdrive config as staging for now; the live site hides the example businesses (staging keeps them). Supabase CLI added as a dev dependency (`npx supabase`).
- Cloudflare hosting setup (#4): OpenNext build for Cloudflare Workers, staging and production Workers in `wrangler.jsonc`, deploys by Cloudflare Workers Builds from `develop` and `main` (no tokens in GitHub), setup guide in `docs/DEPLOY.md`. The staging site shows a banner and blocks search engines.
- New Business category (#36), delivered fully by The Plug's concierge: Set up a new business, Licence acquisition and Compliance services. Each service page explains the steps and has a request form pre-set to that service; requests arrive in Admin › Concierge labelled with the service. New Business is in the header, homepage tabs, footer and sitemap, and is kept out of business listings.
- Richer category and service pages (#38): every category opens with a welcome and an introduction, then its services, what we check before a business is listed, what to do before you commit, common questions and a concierge band. New Business service pages explain what's included, what you'll need, who it's for and why to trust The Plug, with the other services shown as cards further down. New accordion component for questions.

### Changed
- The homepage hides the "Popular in Accra" strip when there are no businesses to show.
- The database client connects through the `pg` driver adapter, with a fresh connection per request on Workers.
- The admin photo library is listed at build time; photo uploads show a "not available yet" message on the hosted site until Supabase Storage (#3).
- The share card is a fixed image (`public/images/share-card.png`) instead of being drawn on request.

## [0.3.0] - 2026-11-05

### Added
- Services inside categories (#26): each category page (`/explore/rentals`) lists its services, and each service page (`/explore/rentals/cars`) lists the businesses offering it. 36 starting services, breadcrumbs on category, service and listing pages, and homepage category tabs built from the services.
- Admin Services page: add, edit, hide, reorder and delete services per category. The business form now asks which services (one or more) a business offers.
- Example businesses for car rental and event rentals.
- About and Contact pages (#29). The Contact form saves to a new admin **Messages** inbox (status and notes like the others) and gives the sender a reference code. Footer links to both.
- Search engines (#13): sitemap.xml, robots.txt (admin and design options excluded), canonical links, a branded share card and per-page share previews, service-by-city pages (`/explore/rentals/cars/accra`), and structured data for breadcrumbs and real businesses. Example listings, and service pages without a real business, are kept out of search results. Set `NEXT_PUBLIC_SITE_URL` in each environment.
- Home care in Special Services (#24): housekeepers and maids, cleaning services, nannies and childcare, laundry and ironing, with two example home-care businesses.
- Collaboration setup: contributing guide, issue and pull request templates, code owners, CI checks on every pull request, consistent line endings.

### Fixed
- The header and mobile menu no longer show a Sign in button that went nowhere; "List your business" takes its place until customer accounts arrive (#28).
- Unknown addresses and missing listings show a branded "page not found" page with search and categories; failed pages show a branded error page whose "Try again" reloads from the server (#28).

### Changed
- Car hire moved from Special Services to Rentals → Cars.
- Explore search matches word roots, so "cleaner" finds cleaning services and "nanny" finds nannies.
- Database moved from SQLite to PostgreSQL with versioned migrations (#2). Local development uses Docker on port 5433. CI applies migrations to a fresh Postgres, checks they match the schema, and runs the seed.

## [0.2.1] - 2026-11-04

### Fixed
- Admin pages felt unresponsive in development mode. Added `npm run serve` for daily use (0.2–1.3 s per page) and switched development to Turbopack.
- The login timing-protection hash is now created on first use instead of at import.

## [0.2.0] - 2026-11-04

### Added
- Admin panel at `/admin`: sign-in, dashboard, businesses (add/edit, photos, credentials checklist, status workflow), and inboxes for enquiries, concierge requests and the business waitlist.
- Database (Prisma + SQLite locally) with seed data. The public site reads published businesses from it, and the forms save real records with reference codes.

## [0.1.0] - 2026-11-04

### Added
- Marketplace site (design direction D): homepage, Explore directory, listing pages with contact sheet, concierge, for-businesses and emergency pages.
- Shared design system: tokens, Button, Select, Switch, ChipGroup and Sheet components.
