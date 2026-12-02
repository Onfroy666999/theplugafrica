import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Footer, Header } from "@/components/market/Sections";
import { LinkButton } from "@/components/ui/Button";
import { ownedBusiness } from "@/lib/business-owner";
import { db } from "@/lib/db";
import { getUser } from "@/lib/users";
import { StartButton } from "./StartButton";

export const metadata: Metadata = { title: "Get listed — The Plug Africa", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** The link in the waitlist email (issue #154): sign in with the same email, then start getting listed. */
export default async function StartPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{32}$/.test(token)) notFound();
  const entry = await db.waitlistEntry.findUnique({ where: { onboardToken: token }, select: { businessName: true, email: true, ref: true, businessId: true } });
  if (!entry) notFound();
  const user = await getUser();
  if (user) {
    const mine = await ownedBusiness(user);
    if (mine && mine.id === entry.businessId) redirect("/business");
  }
  const here = `/business/start/${token}`;
  const sameEmail = user && entry.email && user.email.toLowerCase() === entry.email.toLowerCase();

  return (
    <main className="min-h-screen bg-cream text-navy">
      <Header />
      <section className="mx-auto max-w-[620px] px-5 pt-10 pb-24 md:pt-16">
        <div className="rounded-hero border border-line bg-white p-7 shadow-card md:p-9">
          <p className="text-[13px] font-semibold tracking-[0.14em] text-gold-ink uppercase">For businesses · {entry.ref}</p>
          <h1 className="mt-3 font-heading text-[28px] leading-tight font-extrabold tracking-[-0.02em] md:text-[34px]">Get {entry.businessName} listed</h1>
          <ol className="mt-5 list-decimal space-y-2 pl-5 text-[15.5px] leading-relaxed text-navy/75">
            <li>Email us your documents (the list is in your dashboard). We check them; the website doesn&apos;t keep copies.</li>
            <li>Read and sign The Plug&apos;s business agreement.</li>
            <li>Create your listing and add your own photos. It shows as &ldquo;In review&rdquo; until our checks are done.</li>
          </ol>
          <div className="mt-7">
            {!user ? (
              <>
                <LinkButton href={`/account/sign-in?next=${encodeURIComponent(here)}`} size="lg">Sign in to start</LinkButton>
                <p className="mt-3 text-[14px] text-navy/65">Sign in with {entry.email ?? "the email on your application"}: with Google or a code by email.</p>
              </>
            ) : sameEmail ? (
              <StartButton token={token} />
            ) : (
              <p role="alert" className="rounded-field bg-ember-soft px-4 py-3 text-[14.5px] font-medium text-ember">
                You&apos;re signed in as {user.email}. This link was sent to {entry.email}: sign out, then sign in with that email to continue.
              </p>
            )}
          </div>
        </div>
      </section>
      <Footer />
    </main>
  );
}
