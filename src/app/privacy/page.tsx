import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Header } from "@/components/market/Sections";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "Privacy policy — The Plug Africa",
  description: "What The Plug Africa collects, why, who it's shared with, and your rights under Ghana's Data Protection Act.",
  path: "/privacy",
});

const UPDATED = "29 November 2026";

/**
 * Privacy policy (issue #138). Written to match what the site actually does; a draft until the lawyer has reviewed it,
 * which the page says. Keep it in step with the code: a new kind of data or a new provider means a change here.
 */
export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-white text-navy">
      <Header />
      <article className="mx-auto max-w-[760px] px-5 pt-10 pb-24 md:pt-16">
        <p className="text-[13px] font-semibold tracking-[0.14em] text-gold-ink uppercase">Legal</p>
        <h1 className="mt-3 font-heading text-[34px] leading-[1.08] font-extrabold tracking-[-0.03em] md:text-[44px]">Privacy policy</h1>
        <p className="mt-3 text-[15px] text-navy/65">Last updated {UPDATED}.</p>
        <p className="mt-5 rounded-field bg-cream px-4 py-3 text-[14px] leading-relaxed text-navy/80">
          This policy is being reviewed by our lawyer and may be updated. It already describes exactly what the site collects and how we use it.
        </p>

        <div className="mt-10 space-y-10 text-[16px] leading-relaxed text-navy/80 [&_h2]:font-heading [&_h2]:text-[22px] [&_h2]:font-bold [&_h2]:text-navy [&_li]:mt-2 [&_strong]:text-navy [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
          <section>
            <h2>Who we are</h2>
            <p className="mt-3">
              The Plug Africa (&ldquo;The Plug&rdquo;, &ldquo;we&rdquo;) runs theplugafrica.org, a directory of verified businesses in Ghana with a paid concierge service. We decide how
              the personal data described here is used, and we handle it under Ghana&apos;s Data Protection Act, 2012 (Act 843). Questions about your data:{" "}
              <a href="mailto:hello@theplugafrica.org" className="font-semibold text-navy underline-offset-4 hover:underline">hello@theplugafrica.org</a>.
            </p>
          </section>

          <section>
            <h2>What we collect</h2>
            <ul>
              <li><strong>When you contact a business or send it a request:</strong> your name, phone or WhatsApp number, email if you give it, what you need, and where and when. Each contact gets a reference code that we keep.</li>
              <li><strong>When you ask the concierge for help:</strong> the same details, the service you need, and anything you tell us while we work on it.</li>
              <li><strong>When you create an account:</strong> your email address, and your name and phone number if you add them. We record your saved businesses and when and how you last signed in.</li>
              <li><strong>If you sign in with Google:</strong> your name, your email address (which Google has verified) and a Google account number. We don&apos;t receive your Google password or anything else from your Google account.</li>
              <li><strong>When you pay a fee or join the membership:</strong> the amount, the reference and whether it was paid. Payments are taken by Paystack: we never see or store your card or mobile money details.</li>
              <li><strong>When a business joins The Plug:</strong> the business&apos;s details and its listing. Businesses email their documents to our team, who check them; the website doesn&apos;t store them. When the owner signs our business agreement online, we record their name, the date and time, their device&apos;s address and browser, and the version they signed.</li>
              <li><strong>Every visit:</strong> to stop spam and abuse, we keep a scrambled code made from your IP address (not the address itself) for a short time, and our security provider may check your browser.</li>
            </ul>
          </section>

          <section>
            <h2>Why we use it</h2>
            <ul>
              <li>To pass your request to the business you chose, or for the concierge to find help for you and follow up.</li>
              <li>To show you your requests, saved businesses and payments in your account, and to sign you in.</li>
              <li>To take The Plug&apos;s own fees and membership payments, and keep the records the law requires.</li>
              <li>To let a business know that you came through The Plug, using the reference code.</li>
              <li>To keep the site safe: stopping spam, fake listings and misuse.</li>
            </ul>
            <p className="mt-3">We don&apos;t sell your data, and we don&apos;t use it for advertising.</p>
          </section>

          <section>
            <h2>Who we share it with</h2>
            <ul>
              <li><strong>The business you contact</strong> gets the details you send it. If the concierge arranges something for you, the business or professional involved (for example a lawyer) gets what they need to help you.</li>
              <li><strong>Companies that run parts of the site for us</strong>, only for that purpose: Cloudflare (hosting and spam protection), Supabase (our database and files, stored in London), Resend (sending emails), Paystack (payments) and, if you choose it, Google (sign-in).</li>
              <li><strong>Authorities</strong>, when the law requires it.</li>
            </ul>
            <p className="mt-3">Some of these companies store data outside Ghana, mainly in the United Kingdom, the European Union and the United States. We use companies that protect personal data to a standard that meets Ghana&apos;s law.</p>
          </section>

          <section>
            <h2>How long we keep it</h2>
            <p className="mt-3">
              We keep your account until you delete it. Requests, reference codes and payment records are kept for as long as we need them to provide the service, settle any
              disagreement and meet our legal and accounting duties. Sign-in codes stop working after 10 minutes and are cleared out soon after.
            </p>
          </section>

          <section>
            <h2>Cookies</h2>
            <p className="mt-3">
              We use only the cookies the site needs: one that keeps you signed in, one that remembers that you&apos;re signed in, and a short-lived one while you sign in with
              Google. We don&apos;t use advertising or tracking cookies.
            </p>
          </section>

          <section>
            <h2>Your rights</h2>
            <ul>
              <li>Ask what personal data we hold about you, and for a copy.</li>
              <li>Ask us to correct it. You can change your name and phone number yourself in your account.</li>
              <li>Delete your account at any time, in <Link href="/account/profile" className="font-semibold text-navy underline-offset-4 hover:underline">Profile &amp; sign-in</Link>. Requests you&apos;ve sent stay on record for the reasons above; ask us if you want them removed too.</li>
              <li>Object to how we use your data, or withdraw consent you&apos;ve given.</li>
              <li>Complain to Ghana&apos;s Data Protection Commission if you&apos;re not happy with how we&apos;ve handled your data.</li>
            </ul>
            <p className="mt-3">
              To use any of these rights, email <a href="mailto:hello@theplugafrica.org" className="font-semibold text-navy underline-offset-4 hover:underline">hello@theplugafrica.org</a>. We reply within 30 days.
            </p>
          </section>

          <section>
            <h2>Children</h2>
            <p className="mt-3">The Plug is for adults. If you&apos;re under 18, please ask a parent or guardian to use it for you.</p>
          </section>

          <section>
            <h2>Changes</h2>
            <p className="mt-3">When we change this policy, we update the date at the top. If a change matters to how we use your data, we&apos;ll tell account holders by email.</p>
          </section>
        </div>
      </article>
      <Footer />
    </main>
  );
}
