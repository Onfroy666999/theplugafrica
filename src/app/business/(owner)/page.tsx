import Link from "next/link";
import { AccountPanel } from "@/components/account/AccountShell";
import { LinkButton } from "@/components/ui/Button";
import { DOCUMENTS_EMAIL } from "@/lib/agreement";
import { businessRef, onboarding, requireOwner } from "@/lib/business-owner";
import { DocumentsSentButton } from "./OwnerForms";

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Accra" });

/**
 * Getting listed (issue #154, mockup I): four steps, then verification. Once Verified this becomes the overview; the
 * full dashboard (leads, deals, fees: mockup G) comes next.
 */
export default async function BusinessHome() {
  const { business: b } = await requireOwner("/business");
  const s = onboarding(b);
  const ref = businessRef(b);

  if (s.steps.verified)
    return (
      <div className="space-y-5">
        <h1 className="font-heading text-[30px] font-extrabold tracking-[-0.02em]">{b.name} is Verified</h1>
        <AccountPanel>
          <p className="text-[15.5px] leading-relaxed text-navy/70">
            Your listing is live and shows as Verified. Your full dashboard, with leads, deals, sales and fees, is coming soon. Until then, record deals by replying to the summary emails we send, or tell us at {DOCUMENTS_EMAIL}.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <LinkButton href={`/listing/${b.slug}`}>View your listing</LinkButton>
            <LinkButton href="/business/listing" variant="secondary">Edit your listing</LinkButton>
          </div>
        </AccountPanel>
      </div>
    );

  const Step = ({ n, done, title, children }: { n: number; done: boolean; title: string; children: React.ReactNode }) => (
    <li className="flex gap-4 border-b border-line py-5 last:border-0">
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[14px] font-bold ${done ? "bg-ok-soft text-ok" : "border-2 border-navy/20 text-navy/70"}`} aria-hidden="true">
        {done ? "✓" : n}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {title} {done && <span className="sr-only">(done)</span>}
        </p>
        <div className="mt-1 text-[14.5px] leading-relaxed text-navy/70">{children}</div>
      </div>
    </li>
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-heading text-[30px] font-extrabold tracking-[-0.02em]">Getting listed</h1>
        <p className="mt-1.5 text-[15px] text-navy/65">Four steps. Your reference is <span className="font-mono font-semibold text-navy">{ref}</span>.</p>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={s.done} aria-valuemin={0} aria-valuemax={s.total} aria-label="Steps done">
          <div className="h-full rounded-full bg-navy" style={{ width: `${(s.done / s.total) * 100}%` }} />
        </div>
      </div>

      <AccountPanel>
        <ol>
          <Step n={1} done={s.steps.documents} title="Email us your documents">
            {s.steps.documents ? (
              <>Sent on {dateFmt.format(b.documentsSentAt!)}. Our team has checked {s.checks} of {s.checksTotal}. <Link href="/business/checks" className="font-semibold text-navy underline-offset-4 hover:underline">See the checks</Link></>
            ) : (
              <>
                Email them to <a href={`mailto:${DOCUMENTS_EMAIL}?subject=${encodeURIComponent(`Documents for ${b.name} (${ref})`)}`} className="font-semibold text-navy underline-offset-4 hover:underline">{DOCUMENTS_EMAIL}</a> with your reference {ref}. The list is under <Link href="/business/checks" className="font-semibold text-navy underline-offset-4 hover:underline">Agreement &amp; checks</Link>. The website doesn&apos;t keep copies.
                <DocumentsSentButton />
              </>
            )}
          </Step>
          <Step n={2} done={s.steps.agreement} title="Sign the business agreement">
            {s.steps.agreement ? (
              <>Signed by {b.agreementSignedName} on {dateFmt.format(b.agreementSignedAt!)} (version {b.agreementVersion}). <Link href="/business/agreement" className="font-semibold text-navy underline-offset-4 hover:underline">Download a copy</Link></>
            ) : (
              <>
                The monthly listing fee (it starts only once you&apos;re Verified), commission on deals we bring you, and how we work together.
                <div className="mt-3"><LinkButton href="/business/checks#sign" size="sm">Read and sign</LinkButton></div>
              </>
            )}
          </Step>
          <Step n={3} done={s.steps.listing} title="Create your listing and add photos">
            {s.steps.listing ? (
              <>Submitted. It shows on the site as &ldquo;In review&rdquo;. <Link href={`/listing/${b.slug}`} className="font-semibold text-navy underline-offset-4 hover:underline">See it</Link> or <Link href="/business/listing" className="font-semibold text-navy underline-offset-4 hover:underline">edit it</Link>.</>
            ) : s.canBuildListing ? (
              <>
                Describe what you offer, your area and prices, and add photos of your own business or work.
                <div className="mt-3"><LinkButton href="/business/listing" size="sm">Create your listing</LinkButton></div>
              </>
            ) : (
              <>Opens once you&apos;ve emailed your documents and signed the agreement. You can start writing it now: <Link href="/business/listing" className="font-semibold text-navy underline-offset-4 hover:underline">start your listing</Link>.</>
            )}
          </Step>
          <Step n={4} done={s.steps.verified} title="Verification by The Plug">
            Our team checks your documents and may visit your address. We&apos;ll email you when you&apos;re Verified, and your monthly listing fee starts then.
          </Step>
        </ol>
      </AccountPanel>
    </div>
  );
}
