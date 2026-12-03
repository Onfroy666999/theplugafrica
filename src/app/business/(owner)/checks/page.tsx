import Link from "next/link";
import { AccountPanel } from "@/components/account/AccountShell";
import { AGREEMENT, AGREEMENT_VERSION, DOCUMENTS_EMAIL, DOCUMENTS_TO_SEND } from "@/lib/agreement";
import { businessRef, requireOwner } from "@/lib/business-owner";
import { DocumentsSentButton, SignForm } from "../OwnerForms";

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });

/** What to email, what the team has checked, and the agreement: read, sign, keep a copy (issue #154). */
export default async function Checks() {
  const { business: b, viewer } = await requireOwner("/business/checks");
  const ref = businessRef(b);
  return (
    <div className="space-y-5">
      <h1 className="font-heading text-[30px] font-extrabold tracking-[-0.02em]">Agreement &amp; checks</h1>

      <AccountPanel title="Your documents">
        <p className="text-[15px] leading-relaxed text-navy/70">
          Email these to{" "}
          <a href={`mailto:${DOCUMENTS_EMAIL}?subject=${encodeURIComponent(`Documents for ${b.name} (${ref})`)}`} className="font-semibold text-navy underline-offset-4 hover:underline">{DOCUMENTS_EMAIL}</a>{" "}
          with your reference <span className="font-mono font-semibold text-navy">{ref}</span>. Our team checks them by hand; the website doesn&apos;t store your documents.
        </p>
        <ul className="mt-4 list-disc space-y-1.5 pl-5 text-[15px] text-navy/80">
          {DOCUMENTS_TO_SEND.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
        {!b.documentsSentAt && !viewer && <DocumentsSentButton />}
        <h3 className="mt-6 font-semibold">What our team has checked</h3>
        <ul className="mt-3 divide-y divide-line rounded-card border border-line">
          {b.credentials.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[14.5px]">
              <span>{c.label}</span>
              <span className={`rounded-full px-2.5 py-0.5 text-[12.5px] font-semibold ${c.state === "verified" ? "bg-ok-soft text-ok" : c.state === "in_review" ? "bg-gold/15 text-gold-ink" : "bg-navy/[0.06] text-navy/65"}`}>
                {c.state === "verified" ? "Checked" : c.state === "in_review" ? "Being checked" : "Waiting"}
              </span>
            </li>
          ))}
        </ul>
      </AccountPanel>

      <section id="sign" className="scroll-mt-24">
        <AccountPanel title="The business agreement">
          {b.agreementSignedAt ? (
            <div className="space-y-3 text-[15px] text-navy/75">
              <p>
                Signed by <strong className="text-navy">{b.agreementSignedName}</strong> on {dateFmt.format(b.agreementSignedAt)}, version {b.agreementVersion}.
              </p>
              <Link href="/business/agreement" className="press inline-flex h-11 items-center rounded-full border border-navy/20 px-5 text-[14.5px] font-semibold text-navy hover:border-navy/40">
                Read or download the agreement
              </Link>
            </div>
          ) : (
            <>
              <p className="text-[14.5px] text-navy/65">
                Version {AGREEMENT_VERSION}. You can also <Link href="/business/agreement" className="font-semibold text-navy underline-offset-4 hover:underline">open it on its own page</Link> to download a PDF.
              </p>
              <div className="mt-4 max-h-[420px] space-y-6 overflow-y-auto rounded-card border border-line bg-cream/50 p-5 text-[14.5px] leading-relaxed text-navy/80" tabIndex={0} aria-label="The business agreement">
                {AGREEMENT.map((s) => (
                  <section key={s.title}>
                    <h3 className="font-semibold text-navy">{s.title}</h3>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5">
                      {s.points.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
              <div className="mt-6">
                {viewer ? <p className="text-[14.5px] text-navy/65">Not signed yet.</p> : <SignForm business={b.name} />}
              </div>
            </>
          )}
        </AccountPanel>
      </section>
    </div>
  );
}
