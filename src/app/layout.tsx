import type { Metadata } from "next";
import { Fraunces, Inter, Plus_Jakarta_Sans } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";
import { NONCE_HEADER } from "@/lib/content-policy";
import { isStaging } from "@/lib/runtime";
import { SITE_URL, pageMeta } from "@/lib/site";

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["SOFT", "opsz"],
  style: ["normal", "italic"],
});

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(SITE_URL),
    ...pageMeta({
      title: "The Plug Africa — Verified businesses and services across Africa",
      description: "Find verified businesses, homes, schools, events and trusted help across Africa. Contact them directly, or let a Plug concierge handle it.",
    }),
    // The staging copy is for review only: keep every page out of search results (issue #4).
    ...(isStaging() && { robots: { index: false, follow: false } }),
  };
}

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // The script policy's nonce for this request, set by the middleware (issue #201). Reading it makes every page render
  // per request, which a nonce needs: a page built ahead of time would carry a stale one and its scripts wouldn't run.
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;
  return (
    // suppressHydrationWarning: browser extensions (e.g. Grammarly) inject attributes on <html>/<body>.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Lets CSS hide scroll-reveal content only when scripts can run (issue #94); without scripts it stays visible. */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      </head>
      <body className={`${fraunces.variable} ${inter.variable} ${jakarta.variable} antialiased`} suppressHydrationWarning>
        {isStaging() && (
          <div className="bg-gold px-4 py-1.5 text-center text-[12.5px] font-semibold text-navy">
            Staging site for review. Changes here are not live.
          </div>
        )}
        {children}
      </body>
    </html>
  );
}
