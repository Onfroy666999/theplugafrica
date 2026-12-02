import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Header } from "@/components/market/Sections";
import { CONCIERGE_FEE_PERCENT, MEMBER_FEE_PERCENT, OVERDUE_DAYS } from "@/lib/fees";
import { MEMBERSHIP_USD } from "@/lib/membership-plan";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "Terms and conditions — The Plug Africa",
  description: "The terms for using The Plug Africa: the directory, the concierge and its fees, the membership, accounts, reviews and listings.",
  path: "/terms",
});

const UPDATED = "29 November 2026";

/**
 * Terms and conditions (issue #140). A draft until the lawyer has reviewed it, which the page says. Fee figures come
 * from the site's own settings (src/lib/fees.ts, src/lib/membership-plan.ts), so the terms and the site always agree.
 * The business contract and listing terms are a separate document (business onboarding).
 */
export default function TermsPage() {
  const memberRate = MEMBER_FEE_PERCENT === CONCIERGE_FEE_PERCENT ? null : MEMBER_FEE_PERCENT;
  return (
    <main className="min-h-screen bg-white text-navy">
      <Header />
      <article className="mx-auto max-w-[760px] px-5 pt-10 pb-24 md:pt-16">
        <p className="text-[13px] font-semibold tracking-[0.14em] text-gold-ink uppercase">Legal</p>
        <h1 className="mt-3 font-heading text-[34px] leading-[1.08] font-extrabold tracking-[-0.03em] md:text-[44px]">Terms and conditions</h1>
        <p className="mt-3 text-[15px] text-navy/65">Last updated {UPDATED}.</p>
        <p className="mt-5 rounded-field bg-cream px-4 py-3 text-[14px] leading-relaxed text-navy/80">
          These terms are being reviewed by our lawyer and may be updated. If they change in a way that affects you, we&apos;ll update the date above and tell account holders by email.
        </p>

        <div className="mt-10 space-y-10 text-[16px] leading-relaxed text-navy/80 [&_h2]:font-heading [&_h2]:text-[22px] [&_h2]:font-bold [&_h2]:text-navy [&_li]:mt-2 [&_strong]:text-navy [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
          <section>
            <h2>1. About these terms</h2>
            <p className="mt-3">
              These terms apply when you use theplugafrica.org, run by The Plug Africa (&ldquo;The Plug&rdquo;, &ldquo;we&rdquo;). By using the site, contacting a business through it,
              sending a request or creating an account, you agree to them. If you don&apos;t agree, please don&apos;t use the site. How we handle personal data is explained in our{" "}
              <Link href="/privacy" className="font-semibold text-navy underline-offset-4 hover:underline">Privacy policy</Link>.
            </p>
          </section>

          <section>
            <h2>2. What The Plug is, and isn&apos;t</h2>
            <ul>
              <li>The Plug is a <strong>directory</strong> of businesses and services, starting in Ghana, and a paid <strong>concierge</strong> service.</li>
              <li><strong>We never handle your money for a business.</strong> You pay businesses directly, on terms you agree with them. The Plug only collects its own fees, described below, through Paystack.</li>
              <li>The business, not The Plug, is responsible for the goods or services it provides, and for its prices, quality and conduct.</li>
              <li>&ldquo;Verified&rdquo; means our team checked the documents and details listed on that business&apos;s page when we reviewed it. It isn&apos;t a guarantee of the work or of the outcome. Always check what matters to you before you commit or pay.</li>
            </ul>
          </section>

          <section>
            <h2>3. Contacting businesses</h2>
            <ul>
              <li>When you get a business&apos;s contact details or send it a request, we give you a <strong>reference code</strong>. It tells the business that you came through The Plug.</li>
              <li>Some businesses, such as lawyers, are reached <strong>only through our concierge</strong>. For them, you send a request through The Plug and the concierge arranges the rest.</li>
              <li>Please give accurate details, and contact businesses only about genuine needs.</li>
              <li>If you agree a deal with a business you contacted yourself, <strong>you pay The Plug nothing</strong>: the business pays The Plug its own fee.</li>
              <li>When a deal is recorded, we email you a summary of it. Please tell us if anything isn&apos;t what you agreed; only The Plug&apos;s team sees what you report.</li>
            </ul>
          </section>

          <section>
            <h2>4. The concierge and its fees</h2>
            <ul>
              <li>When you ask the concierge for help, we find suitable businesses or professionals, make introductions, help agree terms, mediate if something goes wrong, and follow up.</li>
              <li>
                The concierge&apos;s fee is <strong>{CONCIERGE_FEE_PERCENT}% of the agreed price</strong> of a deal it arranges for you
                {memberRate !== null && <> ({memberRate}% for concierge members)</>}. The business pays The Plug its own fee separately. We confirm the fee with you before any work starts.
              </li>
              <li>The fee becomes due when the deal is agreed. We send you a link to pay it by card or mobile money through Paystack. A fee unpaid after {OVERDUE_DAYS} days is overdue.</li>
              <li>If the concierge introduces you to a business or professional and you then agree a deal with them directly, for that same need, the fee still applies.</li>
              <li>The price of the goods or services themselves is paid by you directly to the business, never to The Plug.</li>
            </ul>
          </section>

          <section>
            <h2>5. Concierge membership</h2>
            <ul>
              <li>The membership costs <strong>${MEMBERSHIP_USD} a month</strong>, charged in Ghana cedis at the amount shown when you join. Paystack charges it automatically each month until you cancel.</li>
              <li>You can cancel at any time from your account. You keep the benefits until the end of the month you&apos;ve paid for, and you won&apos;t be charged again.</li>
              <li>The benefits are listed on the <Link href="/membership" className="font-semibold text-navy underline-offset-4 hover:underline">membership page</Link>. We may change them, and we&apos;ll tell members before a change takes effect.</li>
            </ul>
          </section>

          <section>
            <h2>6. Your account</h2>
            <ul>
              <li>You sign in with a code sent to your email, or with Google. Keep access to your email and Google account secure: anyone who can open them can sign in as you.</li>
              <li>You can delete your account at any time in <Link href="/account/profile" className="font-semibold text-navy underline-offset-4 hover:underline">Profile &amp; sign-in</Link>.</li>
              <li>We may suspend or close an account that breaks these terms.</li>
            </ul>
          </section>

          <section>
            <h2>7. Reviews</h2>
            <ul>
              <li>You can review a business only with a reference code from your contact with it, once per code.</li>
              <li>Reviews must be honest and about your own experience. No offensive content, personal information about others, or reviews of your own business or a competitor&apos;s.</li>
              <li>We check reviews before they appear, and may decline or remove those that break these rules.</li>
            </ul>
          </section>

          <section>
            <h2>8. For businesses</h2>
            <p className="mt-3">
              Businesses listed on The Plug agree to a separate listing agreement, which covers verification, the monthly listing fee, the concierge fee and how leads are handled.
              Businesses must keep their details, documents and availability accurate and up to date, record the deals they agree with customers who came through The Plug,
              and pay The Plug&apos;s fee on those deals, whether the customer contacted them directly or the concierge arranged it.
            </p>
          </section>

          <section>
            <h2>9. Using the site properly</h2>
            <ul>
              <li>Don&apos;t misuse the site: no false information, spam, scraping, attempts to break in, or anything unlawful.</li>
              <li>Don&apos;t use The Plug to find a business and then cut The Plug out of a deal the concierge arranged.</li>
              <li>The site&apos;s design, text and logo belong to The Plug. Businesses keep the rights to their own photos and descriptions.</li>
            </ul>
          </section>

          <section>
            <h2>10. Responsibility</h2>
            <ul>
              <li>We work hard to list trustworthy businesses and keep the site accurate and available, but we can&apos;t promise it will always be error-free or uninterrupted.</li>
              <li>As far as the law allows, The Plug isn&apos;t responsible for the goods or services businesses provide, for disagreements between you and a business, or for losses that come from them. Where we are responsible, our liability is limited to the fees you paid The Plug for the service concerned.</li>
              <li>Nothing in these terms takes away rights you have under Ghanaian consumer law.</li>
            </ul>
          </section>

          <section>
            <h2>11. The law that applies</h2>
            <p className="mt-3">
              These terms are governed by the laws of Ghana. If there&apos;s a disagreement, please contact us first and we&apos;ll try to resolve it. If we can&apos;t, the courts of Ghana will decide it.
            </p>
          </section>

          <section>
            <h2>12. Contact</h2>
            <p className="mt-3">
              Questions about these terms: <a href="mailto:hello@theplugafrica.org" className="font-semibold text-navy underline-offset-4 hover:underline">hello@theplugafrica.org</a>, or the{" "}
              <Link href="/contact" className="font-semibold text-navy underline-offset-4 hover:underline">contact page</Link>.
            </p>
          </section>
        </div>
      </article>
      <Footer />
    </main>
  );
}
