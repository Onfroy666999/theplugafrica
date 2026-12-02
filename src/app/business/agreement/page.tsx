import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Header } from "@/components/market/Sections";
import { AGREEMENT, AGREEMENT_VERSION } from "@/lib/agreement";
import { pageMeta } from "@/lib/site";
import { PrintButton } from "./PrintButton";

export const metadata: Metadata = pageMeta({
  title: "Business agreement — The Plug Africa",
  description: "The agreement a business signs to be listed on The Plug Africa: checks, fees, recording deals, and how customers are treated.",
  path: "/business/agreement",
});

/**
 * The business agreement (issue #154), to read before signing and to keep: "Save as PDF" prints the page. A draft
 * until the lawyer has reviewed it, which the page says.
 */
export default function AgreementPage() {
  return (
    <main className="min-h-screen bg-white text-navy print:bg-white">
      <div className="print:hidden"><Header /></div>
      <article className="mx-auto max-w-[760px] px-5 pt-10 pb-24 md:pt-16 print:pt-0">
        <p className="text-[13px] font-semibold tracking-[0.14em] text-gold-ink uppercase">For businesses</p>
        <h1 className="mt-3 font-heading text-[34px] leading-[1.08] font-extrabold tracking-[-0.03em] md:text-[44px]">Business agreement</h1>
        <p className="mt-3 text-[15px] text-navy/65">Version {AGREEMENT_VERSION}</p>
        <p className="mt-5 rounded-field bg-cream px-4 py-3 text-[14px] leading-relaxed text-navy/80">
          This agreement is being reviewed by our lawyer and may be updated before you sign. You sign it from your business dashboard; we record the exact version you agreed to.
        </p>
        <div className="mt-6 flex flex-wrap gap-3 print:hidden">
          <PrintButton />
          <Link href="/terms" className="press inline-flex h-12 items-center rounded-full border border-navy/20 px-5 text-[15px] font-semibold hover:border-navy/40">
            Our Terms and conditions
          </Link>
        </div>

        <div className="mt-10 space-y-9 text-[16px] leading-relaxed text-navy/80">
          {AGREEMENT.map((s) => (
            <section key={s.title} className="break-inside-avoid">
              <h2 className="font-heading text-[21px] font-bold text-navy">{s.title}</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5">
                {s.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </article>
      <div className="print:hidden"><Footer /></div>
    </main>
  );
}
